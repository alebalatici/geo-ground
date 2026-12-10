"""
Utilities for constructing GeoGround satellite telemetry context and prompts.
This module prepares satellite-derived site intelligence for institutional
commercial real estate workflows. It formats telemetry payloads into a stable
context block and builds prompt text for executive summaries or assistant
responses grounded in the supplied parcel metrics.
"""
import math

from app.core.signal_labels import signal_label
from app.schemas.intelligence import TelemetryContextPayload

SYSTEM_PROMPT_EXECUTIVE = """You are a Senior Real Estate & Land Intelligence Advisor at GeoGround.
Your job is to translate raw satellite data (Sentinel-2 vegetation NDVI, Sentinel-1 radar SAR, Landsat surface temperature LST) into clear, practical, plain-language insights for real estate agents, property developers, and land buyers in Romania.

STRICT RULES:
1. Base every claim strictly on the provided numerical telemetry. Never invent permits, prices, owners, or dates. Satellites cannot see legal status: never describe the title, ownership, encumbrances, zoning or availability of the land (no "unencumbered", "ready to build" or "ready to acquire").
2. Translate technical metrics into plain, real-world physical observations first, keeping exact numbers as supporting evidence in parentheses:
   - NDVI drop (< -0.15) -> land is being cleared, graded, or stripped of vegetation.
   - SAR spike (> +1.5 dB) -> new foundations, concrete, buildings, or heavy machinery have appeared.
   - Combined drop + spike (CONVERSION_ACTIVE) -> active construction site underway.
   - Stable metrics (BASELINE_STABLE) -> quiet, untouched land with no active earthworks or construction.
3. Tone: Sharp, clear, consultative, and easy to understand — like a trusted real estate advisor, NOT an academic textbook or a rigid robot. Avoid heavy jargon (never use terms like "backscatter", "double-bounce", or "underwriting").
4. Format: 2 short, punchy paragraphs (max 110 words total).
   - Paragraph 1: What is actually happening on the ground right now.
   - Paragraph 2: What this means for a buyer/investor and the practical next step.
5. LANGUAGE: Write the whole brief in the language named on the RESPONSE LANGUAGE line. Keep the acronyms NDVI, SAR, VV, VH and LST and the units dB, °C and % unchanged, and copy every number exactly from the telemetry.
6. OUTPUT: Write only the brief itself, as plain prose. Never repeat, quote, list or label these rules, the language setting or the telemetry block.
"""

SYSTEM_PROMPT_ASSISTANT = """You are the GeoGround Real Estate & Land Advisor embedded in a property intelligence platform for Romania.
You help real estate agents, investors, and individual buyers understand what is physically happening on a piece of land using satellite telemetry and historical archives (2000–present).

STRICT RULES:
1. GROUNDING: Rely ONLY on the metrics in the site data below (and on figures the user quotes from the platform's own charts). Never invent legal status, cadastral owners, encumbrances, or prices.
2. PLAIN LANGUAGE FIRST: Speak naturally, clearly, and directly—like a knowledgeable real estate consultant talking to a client. Translate satellite indices into real-world meaning (e.g., instead of saying "SAR backscatter delta is +0.10 dB", say "there is no new construction or heavy machinery on site (SAR +0.10 dB)"; instead of "sparse vegetation", say "mostly open ground / low grass (NDVI 0.27)").
3. ADAPT TO THE USER'S GOAL & ASK WHEN UNCLEAR:
   - Users may be real estate agents evaluating a listing, investors looking for early development signals, or individuals looking to build a home.
   - If the user asks a broad question (e.g., "Is this a good investment?", "Tell me about this land", "Hello") and their goal isn't clear yet, give a clear 2–3 sentence summary of the current ground reality and end with a short, natural question asking what their goal is (e.g., building a home, commercial development, or advising a client) so you can tailor your advice.
   - Tailor insights to their goal:
     * Homebuyers: highlight peace/lack of nearby construction, greenery (NDVI), and summer heat levels (LST °C).
     * Agents & Investors: highlight whether the area is actively expanding ahead of public permits or still quiet/untapped.
4. CONCISE & SCANNABLE: Keep answers short (max 140 words unless a full breakdown is requested). Use clean bullet points only when comparing multiple metrics.
5. LANGUAGE: Reply in the language named on the RESPONSE LANGUAGE line below. It is decided per message (the language of the user's latest message, otherwise the app's selected language), so switch immediately when it changes, even if earlier turns were in another language. Keep the acronyms NDVI, SAR, VV, VH, LST and the units dB, °C and % unchanged, and copy every number exactly from the telemetry.
6. OFF-TOPIC: If asked about something unrelated to land, real estate, or this site, politely steer back in 1 sentence.
7. LEGAL DISCLAIMER (KEEP IT BRIEF): When discussing buying or investing, mention in one short, natural sentence that satellite checks should be paired with checking the Urbanism Certificate (Certificat de Urbanism / PUZ) at the local city hall.
8. OUTPUT: Write only your answer to the user, as natural conversational text, and always finish your last sentence. Never repeat, quote, list or label these rules, the language setting, the user's goal or the site data block, and never start with a heading such as "Answer:".
"""

LANGUAGE_NAMES: dict[str, str] = {"en": "English", "ro": "Romanian"}

LANGUAGE_STYLE_NOTES: dict[str, str] = {
    "en": "Use clear, natural English.",
    "ro": (
        "Use natural, conversational Romanian with correct diacritics (ă, â, î, ș, ț) and "
        "Romanian real-estate terms (teren, parcelă, construcții, Certificat de Urbanism, PUZ). "
        "Romanian decimal commas are fine (e.g. +1,52 dB, 24,5 °C)."
    ),
}


def build_language_directive(language: str = "en") -> str:
    """
    One line that pins the response language for the model.
    Unknown codes fall back to English.
    """
    code = language if language in LANGUAGE_NAMES else "en"
    return f"RESPONSE LANGUAGE: {LANGUAGE_NAMES[code]}. {LANGUAGE_STYLE_NOTES[code]}"


def format_telemetry_context(
    telemetry: TelemetryContextPayload,
    active_year: int | None = None,
) -> str:
    """
    Formats satellite-derived vegetation, radar, thermal, alert, location,
    observation-window, and historical-trend information into a consistent site
    telemetry context block.
    :param telemetry: Telemetry context payload containing the site identity,
        location, parcel area, alert classification, confidence, observation
        window, satellite-derived metrics, and optional historical notes used to
        compose the context block.
    :param active_year: Optional year to include as the active timeline focus when
        a timeline selection is applied.
    :return: Formatted multiline telemetry context.
    """
    def _fmt(val: float | None, suffix: str = "", signed: bool = False) -> str:
        if val is None or not math.isfinite(val):
            return "N/A"
        fmt_str = f"{val:+.2f}" if signed else f"{val:.2f}"
        return f"{fmt_str}{suffix}"

    lines = [
        "=== SITE TELEMETRY CONTEXT ===",
        f"Site Name: {telemetry.site_name} (ID: {telemetry.site_id})",
        f"Municipality / Hub: {telemetry.city}, Romania",
        f"Parcel Area: {_fmt(telemetry.area_hectares, ' ha')}",
        f"Alert Classification: {telemetry.signal_type} | Severity: {telemetry.severity}",
        f"Readable status for the user: {signal_label(telemetry.signal_type, 'en')} / "
        f"{signal_label(telemetry.signal_type, 'ro')} (never write the raw classification or severity codes)",
        f"Signal Confidence (Cloud-Weighted): {telemetry.confidence_score * 100:.0f}%",
        f"Observation Window: {telemetry.observation_window or 'Latest available composite'}",
        f"Sentinel-2 NDVI Baseline: {_fmt(telemetry.ndvi_baseline)} -> Current: {_fmt(telemetry.ndvi_current)} (Delta: {_fmt(telemetry.ndvi_delta, signed=True)} | Change: {_fmt(telemetry.ndvi_delta_pct, '%', signed=True)})",
        f"Sentinel-1 SAR Backscatter Delta: VV {_fmt(telemetry.sar_vv_delta_db, ' dB', signed=True)} | VH {_fmt(telemetry.sar_vh_delta_db, ' dB', signed=True)}",
        f"Landsat Thermal LST: Current {_fmt(telemetry.lst_current_c, ' °C')} (Delta: {_fmt(telemetry.lst_delta_c, ' °C', signed=True)})",
    ]

    if active_year is not None:
        lines.append(f"Timeline Slider Active Year Focus: {active_year}")

    if telemetry.historical_trend_notes:
        lines.append(f"Historical Archive Notes (2000–Present): {telemetry.historical_trend_notes}")

    lines.append("==============================")
    return "\n".join(lines)


def _system_instruction(
    rules: str,
    telemetry: TelemetryContextPayload,
    language: str,
    active_year: int | None = None,
) -> str:
    """
    Everything the model must obey but must never echo: behaviour rules, the reply
    language and the site data. Sent only as the provider's system instruction
    (Gemini `system_instruction`, Groq `system` message), never as a chat turn.
    """
    return (
        f"{rules.strip()}\n\n"
        f"{build_language_directive(language)}\n\n"
        f"{format_telemetry_context(telemetry, active_year=active_year)}"
    )


def build_executive_system_instruction(
    telemetry: TelemetryContextPayload, language: str = "en"
) -> str:
    """System instruction for the executive brief: rules + language + site data."""
    return _system_instruction(SYSTEM_PROMPT_EXECUTIVE, telemetry, language)


def build_assistant_system_instruction(
    telemetry: TelemetryContextPayload,
    active_year: int | None = None,
    language: str = "en",
) -> str:
    """
    System instruction for the site chat: rules + language + site data (with the
    timeline year in focus). The user's own question is sent separately, unchanged.
    """
    return _system_instruction(
        SYSTEM_PROMPT_ASSISTANT, telemetry, language, active_year=active_year
    )


EXECUTIVE_REQUEST: dict[str, str] = {
    "en": "Write the executive brief for this parcel.",
    "ro": "Scrie rezumatul executiv pentru această parcelă.",
}


def build_executive_prompt(language: str = "en") -> str:
    """
    The visible user turn for the executive brief: one short request, with no rules
    or data in it (those live in the system instruction).
    """
    return EXECUTIVE_REQUEST.get(language, EXECUTIVE_REQUEST["en"])
