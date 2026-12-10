from datetime import datetime, timezone
import math
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.signal_labels import humanize_codes
from app.integrations.llm.client import GeminiClient, get_llm_client
from app.repositories.site_repository import SiteRepository
from app.services.chat_guardrail import (
    REASON_PROMPT_LEAK,
    GuardrailVerdict,
    build_greeting_reply,
    build_safe_reply,
    check_ai_reply,
    check_user_message,
    clean_ai_reply,
    detect_small_talk,
    remove_unsafe_history,
    resolve_reply_language,
)
from app.schemas.intelligence import (
    ExecutiveSummaryResponse,
    SiteChatRequest,
    SiteChatResponse,
    TelemetryContextPayload,
    normalize_language,
)

class SiteNotFoundError(Exception):
    """
    Raised when the requested monitored parcel does not exist in PostGIS.
    """

class IntelligenceService:
    """
    Coordinate intelligence generation for monitored site telemetry.
    Provides a service layer that gathers site, alert, and satellite snapshot data from
    the configured repository, prepares telemetry context, and delegates natural
    language generation to the configured language model client. The service returns
    structured response objects for executive summaries and contextual site chat
    answers.
    :ivar db: Database session used for repository operations.
    :type db: Session
    :ivar site_repo: Repository used to retrieve monitored site records, alerts, and
        snapshots.
    :type site_repo: SiteRepository
    :ivar llm_client: Client used to generate natural language intelligence from
        telemetry context.
    :type llm_client: GeminiClient
    """
    def __init__(
        self,
        db: Session,
        site_repository: SiteRepository | None = None,
        llm_client: GeminiClient | None = None,
    ) -> None:
        self.db = db
        self.site_repo = site_repository or SiteRepository(db=self.db)
        self.llm_client = llm_client or get_llm_client()

    def get_site_executive_summary(
        self, site_id: UUID | str, language: str = "en"
    ) -> ExecutiveSummaryResponse:
        """
        Generate an executive summary for the specified site.
        Loads the site's telemetry, creates a concise executive summary from the
        available signals, derives key signal badges, and packages the generated
        content with the relevant site and provider metadata.
        :param site_id: Identifier of the site for which the executive summary is
            generated.
        :param language: Language of the brief and its badges ("en" or "ro").
        :return: Generated executive summary details, including site identity,
            signal information, summary content, key signals, provider metadata, and
            the generation timestamp.
        """
        language = normalize_language(language)
        telemetry = self._load_site_telemetry(site_id)
        result = self.llm_client.generate_executive_summary(telemetry, language=language)
        summary = clean_ai_reply(result.text, truncated=getattr(result, "truncated", False))
        if not summary:
            summary = result.text
        summary = humanize_codes(summary, language)

        key_signals = self._derive_key_signal_badges(telemetry, language=language)

        return ExecutiveSummaryResponse(
            site_id=telemetry.site_id,
            site_name=telemetry.site_name,
            signal_type=telemetry.signal_type,
            severity=telemetry.severity,
            summary=summary,
            key_signals=key_signals,
            provider_used=result.provider,
            generated_at=datetime.now(timezone.utc),
            language=language,
        )

    def answer_site_chat(
        self, site_id: UUID | str, request: SiteChatRequest
    ) -> SiteChatResponse:
        """
        Build a chat response for a monitored site by combining telemetry context,
        conversation history, and language-model output. The response includes the
        generated reply, the metrics referenced for contextual grounding, and the
        provider selected for generation.
        :param site_id: Identifier of the site for which the chat reply is generated.
        :param request: Chat request containing the user message, conversation history,
            and active analysis year.
        :return: Chat response containing the generated reply, referenced telemetry
            metrics, site identifier, and provider information.
        """
        # Load the site first: an unknown site must give "not found", even for a blocked message.
        telemetry = self._load_site_telemetry(site_id, active_year=request.active_year)

        # UI language is the default; a message clearly written in the other language wins.
        language = resolve_reply_language(request.message, request.language)

        input_check = check_user_message(request.message, language=language)
        if not input_check.allowed:
            return SiteChatResponse(
                site_id=telemetry.site_id,
                reply=input_check.safe_reply,
                referenced_metrics={"guardrail": input_check.reason},
                provider_used="guardrail",
                language=language,
            )

        # "Salut" / "What can you do?": a warm welcome for this parcel, no telemetry dump.
        small_talk = detect_small_talk(request.message)
        if small_talk is not None:
            return SiteChatResponse(
                site_id=telemetry.site_id,
                reply=build_greeting_reply(telemetry, small_talk, language),
                referenced_metrics={},
                provider_used="greeting",
                language=language,
            )

        result = self.llm_client.generate_chat_reply(
            telemetry=telemetry,
            user_message=request.message,
            history=remove_unsafe_history(request.history),
            active_year=request.active_year,
            language=language,
        )

        # Drop echoed instructions and a sentence cut by the token limit before the
        # safety checks, so the user sees one clean, complete answer.
        reply = clean_ai_reply(result.text, truncated=getattr(result, "truncated", False))
        provider_used = result.provider
        if not reply:
            # The whole reply was echoed instructions: answer from the real numbers.
            output_check = GuardrailVerdict(
                allowed=False,
                reason=REASON_PROMPT_LEAK,
                safe_reply=build_safe_reply(telemetry, request.message, language),
            )
        else:
            output_check = check_ai_reply(
                reply, telemetry, user_text=request.message, language=language
            )
        if not output_check.allowed:
            reply = output_check.safe_reply
            provider_used = f"guardrail ({output_check.reason})"
        # A model may echo internal codes (BASELINE_STABLE, "GREEN severity"): show readable labels.
        reply = humanize_codes(reply, language)

        return SiteChatResponse(
            site_id=telemetry.site_id,
            reply=reply,
            referenced_metrics={
                "signal_type": telemetry.signal_type,
                "severity": telemetry.severity,
                "ndvi_delta": telemetry.ndvi_delta,
                "sar_vv_delta_db": telemetry.sar_vv_delta_db,
                "lst_current_c": telemetry.lst_current_c,
                "confidence_score": telemetry.confidence_score,
            },
            provider_used=provider_used,
            language=language,
        )

    def _load_site_telemetry(
        self, site_id: UUID | str, active_year: int | None = None
    ) -> TelemetryContextPayload:
        """
        Load monitored-site telemetry from persisted site, alert, and snapshot data.
        Assembles the current monitoring context by combining site metadata, the latest
        alert signal, normalized numeric measurements, and historical snapshot notes.
        When no alert is available, baseline-stable signal values are used.
        :param site_id: Identifier of the monitored site whose telemetry context should
            be loaded.
        :param active_year: Optional year used to focus historical snapshot
            summarization.
        :raises SiteNotFoundError: If no monitored site exists for the supplied
            identifier.
        :return: Telemetry context payload containing site metadata, alert-derived
            measurements, and historical trend notes.
        """
        try:
            site_uuid = UUID(str(site_id))
        except ValueError as exc:
            raise SiteNotFoundError(f"Monitored site '{site_id}' was not found.") from exc

        site = self.site_repo.get_site_by_id(site_uuid)
        if site is None:
            raise SiteNotFoundError(f"Monitored site '{site_id}' was not found.")

        latest_alert = self.site_repo.get_latest_alert(site_uuid)
        snapshots = self.site_repo.get_snapshots_for_site(site_uuid)

        historical_notes = self._summarize_historical_snapshots(
            snapshots=snapshots, active_year=active_year
        )

        return TelemetryContextPayload(
            site_id=str(getattr(site, "id", site_id)),
            site_name=getattr(site, "name", "Unnamed Parcel"),
            city=getattr(site, "city", "Romania"),
            area_hectares=self._safe_float(getattr(site, "area_hectares", None)),
            signal_type=getattr(latest_alert, "signal_type", "BASELINE_STABLE")
            if latest_alert
            else "BASELINE_STABLE",
            severity=getattr(latest_alert, "severity", "GREEN")
            if latest_alert
            else "GREEN",
            # The payload only accepts [0, 1]: clamp so a bad stored value cannot crash the endpoint.
            confidence_score=min(
                max(self._safe_float(getattr(latest_alert, "confidence_score", 0.0)) or 0.0, 0.0),
                1.0,
            ),
            ndvi_baseline=self._safe_float(getattr(latest_alert, "ndvi_baseline", None)),
            ndvi_current=self._safe_float(getattr(latest_alert, "ndvi_current", None)),
            ndvi_delta=self._safe_float(getattr(latest_alert, "ndvi_delta", None)),
            ndvi_delta_pct=self._safe_float(getattr(latest_alert, "ndvi_delta_pct", None)),
            sar_vv_delta_db=self._safe_float(
                self._first_present(latest_alert, "sar_vv_delta_db", "vv_delta_db")
            ),
            sar_vh_delta_db=self._safe_float(
                self._first_present(latest_alert, "sar_vh_delta_db", "vh_delta_db")
            ),
            lst_current_c=self._safe_float(getattr(latest_alert, "lst_current_c", None)),
            lst_delta_c=self._safe_float(getattr(latest_alert, "lst_delta_c", None)),
            observation_window=getattr(latest_alert, "observation_window", None),
            historical_trend_notes=historical_notes,
        )

    @staticmethod
    def _summarize_historical_snapshots(
        snapshots: list[Any], active_year: int | None = None
    ) -> str | None:
        """
        Builds a concise textual overview of archived satellite observation records.
        The summary aggregates the available observation history into a short
        human-readable narrative suitable for reports or diagnostics. It counts archived
        records, determines the observed calendar-year span when dates are available,
        and can include selected year-focused observation details. Missing optional
        measurement fields are preserved as absent values rather than normalized or
        estimated.
        :param snapshots: Collection of snapshot-like objects to inspect.
        :param active_year: Calendar year to highlight when matching records are
            present.
        :return: Human-readable archive summary, or ``None`` when no snapshots are
            provided.
        """
        if not snapshots:
            return None

        year_focus_records = []
        all_years: list[int] = []

        for snap in snapshots:
            obs_date = getattr(snap, "observation_date", None) or getattr(snap, "date", None)
            year = getattr(obs_date, "year", None)
            if isinstance(year, int):
                all_years.append(year)
                if active_year is not None and year == active_year:
                    sensor = getattr(snap, "sensor", "UNKNOWN")
                    ndvi = IntelligenceService._first_present(snap, "ndvi_mean", "ndvi")
                    vv = IntelligenceService._first_present(snap, "sar_vv_db", "vv_mean", "sar_vv")
                    lst = IntelligenceService._first_present(snap, "lst_celsius", "lst_c")
                    year_focus_records.append(
                        f"{obs_date} [{sensor}]: NDVI={ndvi}, VV={vv} dB, LST={lst} °C"
                    )

        parts: list[str] = [f"Total archived satellite observations: {len(snapshots)}."]
        if all_years:
            parts.append(f"Archive span: {min(all_years)}–{max(all_years)}.")
        if active_year is not None:
            if year_focus_records:
                sample = "; ".join(year_focus_records[:4])
                parts.append(f"Observations in {active_year}: {sample}")
            else:
                parts.append(f"No archived snapshots recorded specifically for {active_year}.")
        comparison = IntelligenceService._landsat_baseline_comparison(snapshots)
        if comparison:
            parts.append(comparison)

        return " ".join(parts)

    @staticmethod
    def _landsat_baseline_comparison(snapshots: list[Any]) -> str | None:
        """
        Compare the latest Landsat year with the 2000–2015 average, so the assistant can
        answer baseline questions from real figures. Only Landsat is used: it is the one
        sensor that covers both periods.
        """
        metrics = {"NDVI": (("ndvi_mean", "ndvi"), ""), "LST": (("lst_celsius", "lst_c"), " °C")}
        texts = []
        for label, (names, unit) in metrics.items():
            by_year: dict[int, list[float]] = {}
            for snap in snapshots:
                sensor = getattr(snap, "sensor", None)
                if "LANDSAT" not in str(getattr(sensor, "value", sensor)).upper():
                    continue
                year = getattr(getattr(snap, "observation_date", None), "year", None)
                value = IntelligenceService._safe_float(IntelligenceService._first_present(snap, *names))
                if isinstance(year, int) and value is not None:
                    by_year.setdefault(year, []).append(value)
            baseline = [value for year, values in by_year.items() if year <= 2015 for value in values]
            if not baseline or max(by_year) <= 2015:
                continue
            latest_year = max(by_year)
            before = sum(baseline) / len(baseline)
            now = sum(by_year[latest_year]) / len(by_year[latest_year])
            texts.append(
                f"{label} 2000–2015 average {before:.2f}{unit}, {latest_year} {now:.2f}{unit}, "
                f"change {now - before:+.2f}{unit}"
            )
        return f"Landsat summer comparison: {'; '.join(texts)}." if texts else None

    @staticmethod
    def _derive_key_signal_badges(
        telemetry: TelemetryContextPayload, language: str = "en"
    ) -> list[str]:
        """
        Extract concise metric pills for the Executive View UI.
        Acronyms and units stay the same in both languages; only the label words change.
        """
        confidence_label = "Încredere" if language == "ro" else "Confidence"
        badges: list[str] = []
        if telemetry.ndvi_delta is not None or telemetry.ndvi_delta_pct is not None:
            badges.append(f"NDVI {telemetry.ndvi_change_text()}")
        if telemetry.sar_vv_delta_db is not None:
            badges.append(f"SAR VV {telemetry.sar_vv_delta_db:+.2f} dB")
        if telemetry.lst_delta_c is not None:
            badges.append(f"LST {telemetry.lst_delta_c:+.1f} °C")
        badges.append(f"{confidence_label} {telemetry.confidence_score * 100:.0f}%")
        return badges

    @staticmethod
    def _first_present(obj: Any, *names: str) -> Any:
        """
        Returns the first attribute that exists and is not None.
        Unlike `a or b`, a real value of 0 is kept.
        :param obj: the object to read from (alert or snapshot)
        :param names: the attribute names to try, in order
        :return: the first value found, or None
        """
        for name in names:
            value = getattr(obj, name, None)
            if value is not None:
                return value
        return None

    @staticmethod
    def _safe_float(value: Any) -> float | None:
        if value is None:
            return None
        try:
            number = float(value)
        except (TypeError, ValueError):
            return None
        # NaN / Inf are not usable numbers (and break JSON serialisation).
        return number if math.isfinite(number) else None
