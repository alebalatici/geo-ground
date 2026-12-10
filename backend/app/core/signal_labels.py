"""
Human-readable labels for the alert enums (signal_type, severity).

The raw codes (BASELINE_STABLE, GREEN, ...) are internal: every text shown to a user goes
through these labels, and AI replies are scrubbed with humanize_codes in case a model
echoes a code from its context.
"""

import re

SIGNAL_LABELS = {
    "BASELINE_STABLE": {"en": "stable baseline", "ro": "teren stabil"},
    "CHANGE_PENDING": {"en": "change under observation", "ro": "schimbare în observație"},
    "LAND_CLEARING": {"en": "land clearing", "ro": "defrișare / curățare teren"},
    "CONVERSION_ACTIVE": {"en": "active conversion", "ro": "conversie activă"},
    "STRUCTURAL_EXPANSION": {"en": "structural expansion", "ro": "extindere construită"},
}

SEVERITY_LABELS = {
    "GREEN": {"en": "stable", "ro": "stabil"},
    "AMBER": {"en": "change detected", "ro": "schimbare detectată"},
    "RED": {"en": "critical change", "ro": "schimbare critică"},
}


def _lang(language: str | None) -> str:
    return "ro" if language == "ro" else "en"


def signal_label(code: str | None, language: str | None = "en") -> str:
    entry = SIGNAL_LABELS.get(str(code or "").strip().upper())
    if entry is None:
        return "semnal neclasificat" if _lang(language) == "ro" else "unclassified signal"
    return entry[_lang(language)]


def severity_label(code: str | None, language: str | None = "en") -> str:
    entry = SEVERITY_LABELS.get(str(code or "").strip().upper())
    if entry is None:
        return ""
    return entry[_lang(language)]


_SIGNAL_CODE = re.compile(r"\b(" + "|".join(SIGNAL_LABELS) + r")\b")
# Only the "GREEN severity" / "severity AMBER" / "(GREEN)" debug shapes, not ordinary words.
_SEVERITY_CODE = re.compile(
    r"\(\s*(GREEN|AMBER|RED)\s*\)"
    r"|\b(GREEN|AMBER|RED)\s+(?:severity|severitate)\b"
    r"|\b(?:severity|severitate|severitatea)\s*:?\s*(GREEN|AMBER|RED)\b",
    re.IGNORECASE,
)


def humanize_codes(text: str, language: str | None = "en") -> str:
    """Replace raw enum codes a reply may contain with their readable labels."""
    if not text:
        return text

    def _signal(match: re.Match) -> str:
        return signal_label(match.group(1), language)

    def _severity(match: re.Match) -> str:
        code = next(group for group in match.groups() if group)
        label = severity_label(code.upper(), language)
        return f"({label})" if match.group(0).lstrip().startswith("(") else label

    text = _SIGNAL_CODE.sub(_signal, text)
    return _SEVERITY_CODE.sub(_severity, text)
