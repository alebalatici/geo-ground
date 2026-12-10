"""
Multi-provider LLM Gateway (Groq primary + Google Gemini backup) with a deterministic
offline safety net.
"""

from dataclasses import dataclass
from functools import lru_cache
import logging
from typing import Sequence

from google import genai
from google.genai import types
from groq import Groq

from app.core.config import get_settings
from app.integrations.llm.prompts import (
    build_assistant_system_instruction,
    build_executive_prompt,
    build_executive_system_instruction,
)
from app.schemas.intelligence import ChatTurn, TelemetryContextPayload

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class LLMGenerationResult:
    """Represents the immutable result of a language model generation."""

    text: str
    provider: str
    # True when the provider stopped because it hit the output-token limit, so the
    # last sentence may be unfinished (the service trims it to a full sentence).
    truncated: bool = False


@dataclass(frozen=True)
class _ProviderReply:
    text: str
    model: str
    truncated: bool = False


# Room for a full answer (~140 words) plus any internal "thinking" tokens that newer
# Gemini models count against the same limit. 500 was too small: thinking used most
# of it and replies stopped after 10–20 words.
MAX_OUTPUT_TOKENS = 1024


class GeminiClient:
    """
    Gateway orchestrating Groq (primary low-latency inference) and Google Gemini
    (secondary fallback) with deterministic offline protection.
    """

    GEMINI_FALLBACK_MODELS: tuple[str, ...] = ("gemini-3.5-flash-lite", "gemini-3.8-flash")

    def __init__(
        self,
        api_key: str | None = None,
        model: str = "gemini-3.8-flash",
        timeout_seconds: float = 15.0,
        groq_api_key: str | None = None,
        groq_model: str = "llama-3.3-70b-versatile",
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds

        self.groq_api_key = groq_api_key
        self.groq_model = groq_model

        # A broken provider configuration must not take the whole gateway down:
        # the other provider (or the deterministic fallback) still answers.
        self._groq_client = None
        if self.groq_api_key:
            try:
                self._groq_client = Groq(
                    api_key=self.groq_api_key,
                    timeout=min(self.timeout_seconds, 8.0),
                    max_retries=1,
                )
            except Exception as exc:
                logger.warning("Groq client could not be initialised: %s", exc)

        self._client = None
        if self.api_key:
            try:
                self._client = genai.Client(
                    api_key=self.api_key,
                    http_options=types.HttpOptions(timeout=int(self.timeout_seconds * 1000)),
                )
            except Exception as exc:
                logger.warning("Gemini client could not be initialised: %s", exc)

    @staticmethod
    def _clean_history(history: Sequence[ChatTurn] | None) -> list[ChatTurn]:
        """Drop empty / whitespace-only turns, which both providers reject."""
        return [turn for turn in (history or []) if (turn.content or "").strip()]

    def generate_executive_summary(
        self, telemetry: TelemetryContextPayload, language: str = "en"
    ) -> LLMGenerationResult:
        """Generate an executive intelligence brief from site telemetry, in "en" or "ro"."""
        result = self._generate(
            system_prompt=build_executive_system_instruction(telemetry, language=language),
            user_prompt=build_executive_prompt(language),
            history=None,
        )
        if result is not None:
            return result

        return LLMGenerationResult(
            text=self._deterministic_executive_fallback(telemetry, language),
            provider="deterministic_fallback",
        )

    def generate_chat_reply(
        self,
        telemetry: TelemetryContextPayload,
        user_message: str,
        history: Sequence[ChatTurn] | None = None,
        active_year: int | None = None,
        language: str = "en",
    ) -> LLMGenerationResult:
        """
        Answer a contextual question about the active site.
        `language` is the already-resolved reply language ("en" or "ro").
        """
        # Rules, language and site data go only into the system instruction; the
        # user turn is the user's own question, exactly as typed.
        system_prompt = build_assistant_system_instruction(
            telemetry, active_year=active_year, language=language
        )
        result = self._generate(
            system_prompt=system_prompt,
            user_prompt=user_message.strip(),
            history=history,
        )
        if result is not None:
            return result

        return LLMGenerationResult(
            text=self._deterministic_chat_fallback(telemetry, language),
            provider="deterministic_fallback",
        )

    def _generate(
        self,
        system_prompt: str,
        user_prompt: str,
        history: Sequence[ChatTurn] | None = None,
    ) -> LLMGenerationResult | None:
        """Try Groq first for instant responses, then fall back to Gemini."""
        groq_reply = self._call_groq(system_prompt, user_prompt, history)
        if groq_reply is not None:
            return LLMGenerationResult(
                text=groq_reply.text,
                provider=f"groq:{groq_reply.model}",
                truncated=groq_reply.truncated,
            )

        gemini_reply = self._call_gemini(system_prompt, user_prompt, history)
        if gemini_reply is not None:
            return LLMGenerationResult(
                text=gemini_reply.text,
                provider=f"gemini:{gemini_reply.model}",
                truncated=gemini_reply.truncated,
            )

        return None

    def _call_groq(
        self,
        system_prompt: str,
        user_prompt: str,
        history: Sequence[ChatTurn] | None = None,
    ) -> _ProviderReply | None:
        """Invoke Groq API (OpenAI-compatible messages format)."""
        if self._groq_client is None:
            return None

        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for turn in self._clean_history(history):
            role = "user" if turn.role == "user" else "assistant"
            messages.append({"role": role, "content": turn.content})
        messages.append({"role": "user", "content": user_prompt})

        try:
            completion = self._groq_client.chat.completions.create(
                model=self.groq_model,
                messages=messages,
                temperature=0.25,
                max_tokens=MAX_OUTPUT_TOKENS,
            )
            choices = getattr(completion, "choices", None) or []
            message = getattr(choices[0], "message", None) if choices else None
            content = (getattr(message, "content", None) or "").strip()
            if not isinstance(content, str) or not content:
                return None
            finish_reason = getattr(choices[0], "finish_reason", None)
            return _ProviderReply(
                text=content,
                model=self.groq_model,
                truncated=finish_reason == "length",
            )
        except Exception as exc:
            logger.warning("Groq API call failed on %s: %s", self.groq_model, exc)
            return None

    def _call_gemini(
        self,
        system_prompt: str,
        user_prompt: str,
        history: Sequence[ChatTurn] | None = None,
    ) -> _ProviderReply | None:
        """Invoke Google Gemini as backup provider."""
        if self._client is None:
            return None

        contents: list[types.Content] = []
        for turn in self._clean_history(history):
            gemini_role = "user" if turn.role == "user" else "model"
            contents.append(
                types.Content(
                    role=gemini_role,
                    parts=[types.Part.from_text(text=turn.content)],
                )
            )

        contents.append(
            types.Content(
                role="user",
                parts=[types.Part.from_text(text=user_prompt)],
            )
        )

        candidate_models = list(dict.fromkeys([self.model, *self.GEMINI_FALLBACK_MODELS]))

        for model_name in candidate_models:
            thinking = self._thinking_config(model_name)
            # If a model rejects the thinking setting, ask it once more without it;
            # any other error moves on to the next model.
            attempts = [thinking, None] if thinking is not None else [None]
            for thinking_config in attempts:
                try:
                    response = self._client.models.generate_content(
                        model=model_name,
                        contents=contents,
                        config=self._gemini_config(system_prompt, thinking_config),
                    )
                except Exception as exc:
                    logger.warning("Gemini API call failed on %s: %s", model_name, exc)
                    if thinking_config is not None and "thinking" in str(exc).lower():
                        continue
                    break
                # response.text can be None (safety block / empty candidates) or raise.
                try:
                    text = (getattr(response, "text", None) or "").strip()
                except Exception:
                    text = ""
                if isinstance(text, str) and text:
                    return _ProviderReply(
                        text=text,
                        model=model_name,
                        truncated=self._gemini_hit_token_limit(response),
                    )
                break

        return None

    @staticmethod
    def _gemini_config(
        system_prompt: str, thinking_config: types.ThinkingConfig | None
    ) -> types.GenerateContentConfig:
        """
        Rules, language and site data travel only in `system_instruction`, never in
        the `contents` the model may echo back.
        """
        options: dict = {
            "system_instruction": system_prompt,
            "temperature": 0.25,
            "max_output_tokens": MAX_OUTPUT_TOKENS,
        }
        if thinking_config is not None:
            options["thinking_config"] = thinking_config
        return types.GenerateContentConfig(**options)

    @staticmethod
    def _thinking_config(model_name: str) -> types.ThinkingConfig | None:
        """
        Keep "thinking" small for chat: thinking tokens count against
        max_output_tokens. Gemini 3+ uses thinking_level; 2.5 Flash / Flash-Lite
        can switch it off with a zero budget. Other models keep their default.
        """
        name = model_name.lower()
        if name.startswith("gemini-2.5-flash"):
            return types.ThinkingConfig(thinking_budget=0)
        if name.startswith("gemini-") and not name.startswith(("gemini-1", "gemini-2")):
            return types.ThinkingConfig(thinking_level="low")
        return None

    @staticmethod
    def _gemini_hit_token_limit(response: object) -> bool:
        candidates = getattr(response, "candidates", None)
        if not isinstance(candidates, (list, tuple)) or not candidates:
            return False
        reason = getattr(candidates[0], "finish_reason", None)
        return "MAX_TOKENS" in str(getattr(reason, "name", reason) or "")

    @staticmethod
    def _deterministic_executive_fallback(
        telemetry: TelemetryContextPayload, language: str = "en"
    ) -> str:
        ndvi_str = telemetry.ndvi_change_text()
        vv_str = (
            f"{telemetry.sar_vv_delta_db:+.2f} dB"
            if telemetry.sar_vv_delta_db is not None
            else "N/A"
        )
        conf_pct = f"{telemetry.confidence_score * 100:.0f}%"

        if language == "ro":
            return (
                f"Terenul {telemetry.site_name} ({telemetry.city}) are în prezent statusul "
                f"{telemetry.signal_type} (severitate {telemetry.severity}, încredere {conf_pct}). "
                f"Datele din satelit arată o variație a vegetației NDVI de {ndvi_str} și o "
                f"variație radar Sentinel-1 SAR VV de {vv_str}.\n\n"
                "Pasul recomandat: continuați monitorizarea automată și verificați schimbările "
                "observate pe teren cu Certificatul de Urbanism de la primăria locală."
            )
        return (
            f"Site {telemetry.site_name} ({telemetry.city}) currently registers a "
            f"{telemetry.signal_type} status ({telemetry.severity} severity, {conf_pct} confidence). "
            f"Multi-sensor telemetry shows an optical NDVI shift of {ndvi_str} alongside a "
            f"Sentinel-1 SAR VV backscatter delta of {vv_str}.\n\n"
            f"Recommended action: Continue automated 10m multi-spectral monitoring and cross-check "
            f"observed physical ground changes against local municipal urbanism certificates."
        )

    @staticmethod
    def _deterministic_chat_fallback(
        telemetry: TelemetryContextPayload, language: str = "en"
    ) -> str:
        ndvi_str = telemetry.ndvi_change_text()
        vv_str = (
            f"{telemetry.sar_vv_delta_db:+.2f} dB"
            if telemetry.sar_vv_delta_db is not None
            else "N/A"
        )
        if language == "ro":
            return (
                f"Conform datelor din satelit pentru {telemetry.site_name} ({telemetry.city}): "
                f"clasificarea curentă este {telemetry.signal_type} ({telemetry.severity}), "
                f"cu variație NDVI {ndvi_str} și variație SAR VV {vv_str} "
                f"(încredere {telemetry.confidence_score * 100:.0f}%). "
                "Asistentul AI este momentan indisponibil, așa că afișăm valorile măsurate."
            )
        return (
            f"Based on recorded satellite telemetry for {telemetry.site_name} ({telemetry.city}): "
            f"current classification is {telemetry.signal_type} ({telemetry.severity}), "
            f"with NDVI delta {ndvi_str} and SAR VV delta {vv_str} "
            f"(confidence {telemetry.confidence_score * 100:.0f}%). "
            f"AI synthesis is temporarily unavailable, so verified sensor metrics are displayed."
        )


@lru_cache(maxsize=1)
def get_llm_client() -> GeminiClient:
    """Create and cache the configured multi-provider LLM client."""
    settings = get_settings()
    return GeminiClient(
        api_key=settings.GEMINI_API_KEY,
        model=settings.LLM_MODEL_GEMINI,
        timeout_seconds=settings.LLM_TIMEOUT_SECONDS,
        groq_api_key=settings.GROQ_API_KEY,
        groq_model=settings.LLM_MODEL_GROQ,
    )