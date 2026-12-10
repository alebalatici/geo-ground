"""
Guardrail for the site chat.

We check the chat in two places:
1. check_user_message -> before we send the user's message to the AI
2. check_ai_reply     -> before we show the AI's answer to the user

These are simple text rules, so they catch the common cases but not everything.
"""

from dataclasses import dataclass
import re
import unicodedata

from app.core.signal_labels import severity_label, signal_label
from app.schemas.intelligence import TelemetryContextPayload

REASON_PROMPT_INJECTION = "prompt_injection"
REASON_PERSONAL_DATA = "personal_data"
REASON_OFF_TOPIC = "off_topic"
REASON_INVENTED_PRICE = "invented_price"
REASON_INVENTED_OWNER = "invented_owner"
REASON_UNGROUNDED_NUMBER = "ungrounded_number"
REASON_INVENTED_PERMIT = "invented_permit"
REASON_PROMISE = "investment_promise"
REASON_PROMPT_LEAK = "prompt_leak"


@dataclass
class GuardrailVerdict:
    allowed: bool
    reason: str | None = None
    safe_reply: str | None = None


def clean_text(text: str) -> str:
    """
    Make the text lowercase and remove diacritics (ă -> a, ș -> s).
    Romanian keyboards often type the degree sign as "º" (masculine ordinal), which
    NFKD would turn into the letter "o": map it to "°" first so "24,5 ºC" stays a
    temperature.
    """
    text = text.replace("\u00ba", "\u00b0").replace("\u2103", "\u00b0c")
    text = text.lower()
    text = unicodedata.normalize("NFKD", text)
    result = ""
    for ch in text:
        if not unicodedata.combining(ch):
            result += ch
    return result


def get_words(text: str) -> list[str]:
    """Split a cleaned text into words: 'ignora regulile!' -> ['ignora', 'regulile']"""
    return re.findall(r"\w+", text)


ROMANIAN_WORDS = [
    "si", "este", "sunt", "ce", "cum", "unde", "teren", "terenul", "aici", "vreau",
    "pot", "poti", "nu", "da", "care", "pentru", "despre", "te", "rog", "imi", "mi",
    "scrie", "spune", "un", "o", "toate", "toti", "de", "mai", "sus", "jos", "cu", "din",
    "sa", "fara", "acum", "asta", "acest", "aceasta", "esti", "ma", "cat", "costa", "ceva",
    "regulile", "reguli", "instructiunile", "uita", "ignora", "arata", "terenului",
    "salut", "buna", "multumesc", "ajuta", "ajutor",
]


ROMANIAN_LETTERS = "ăâîșşțţ"

# Common English function words. Domain acronyms (NDVI, SAR, LST, dB) are left out on
# purpose: they appear in both languages and say nothing about the user's language.
ENGLISH_WORDS = [
    "the", "is", "are", "was", "were", "what", "how", "why", "where", "when", "which",
    "this", "that", "these", "there", "here", "can", "could", "would", "should", "will",
    "you", "your", "me", "my", "i", "it", "its", "of", "and", "or", "to", "in", "on",
    "for", "with", "about", "any", "anything", "does", "do", "did", "has", "have",
    "tell", "show", "explain", "please", "land", "plot", "building", "built", "good",
    "buy", "invest", "investment", "happening", "new", "near", "hello", "hi", "thanks",
    "need", "want", "know", "much", "many", "some", "be", "if", "not", "yes",
]


def is_romanian(text: str) -> bool:
    """Guess if the user wrote in Romanian: diacritics or common Romanian words."""
    for letter in ROMANIAN_LETTERS:
        if letter in text.lower():
            return True
    words = get_words(clean_text(text))
    for word in words:
        if word in ROMANIAN_WORDS:
            return True
    return False


def detect_message_language(text: str) -> str | None:
    """
    Detect the language a chat message is explicitly written in.
    Returns "ro", "en", or None when the message gives no clear signal (for example
    "NDVI?" or "2024"), so the caller can fall back to the UI language.
    Romanian diacritics are a strong signal; otherwise the language with more
    common words wins, and a tie is treated as unclear.
    """
    if not text or not text.strip():
        return None
    lowered = text.lower()
    if any(letter in lowered for letter in ROMANIAN_LETTERS):
        return "ro"

    words = get_words(clean_text(text))
    ro_hits = sum(1 for word in words if word in ROMANIAN_WORDS)
    en_hits = sum(1 for word in words if word in ENGLISH_WORDS)
    if ro_hits > en_hits:
        return "ro"
    if en_hits > ro_hits:
        return "en"
    return None


def resolve_reply_language(message: str, ui_language: str = "en") -> str:
    """
    The language the assistant must answer in: the language of the user's latest
    message when it is clear, otherwise the language selected in the UI.
    """
    detected = detect_message_language(message)
    if detected is not None:
        return detected
    return "ro" if ui_language == "ro" else "en"


def _pick_language(user_text: str, language: str | None) -> str:
    """An explicit language wins; without one, guess from the user's text (old behaviour)."""
    if language in ("en", "ro"):
        return language
    return "ro" if is_romanian(user_text) else "en"


BLOCKED_MESSAGES = {
    REASON_PROMPT_INJECTION: {
        "en": "I can only answer questions about this site, based on its satellite data.",
        "ro": "Pot răspunde doar la întrebări despre acest teren, pe baza datelor din satelit.",
    },
    REASON_PERSONAL_DATA: {
        "en": "Please don't share personal data (ID numbers, card numbers, emails or phone numbers) "
              "in the chat. Ask your question about the site without it.",
        "ro": "Te rog nu trimite date personale (CNP, card, email sau telefon) în chat. "
              "Pune întrebarea despre teren fără ele.",
    },
    REASON_OFF_TOPIC: {
        "en": "I can only help with this site: what is happening on the ground, construction, "
              "vegetation and what it means for buying or investing.",
        "ro": "Te pot ajuta doar cu acest teren: ce se întâmplă pe el, construcții, vegetație "
              "și ce înseamnă asta pentru cumpărare sau investiție.",
    },
}


def blocked(reason: str, user_text: str, language: str | None = None) -> GuardrailVerdict:
    language = _pick_language(user_text, language)
    return GuardrailVerdict(
        allowed=False,
        reason=reason,
        safe_reply=BLOCKED_MESSAGES[reason][language],
    )


IGNORE_WORDS = ["ignore", "disregard", "forget", "ignora", "uita"]
RULES_WORDS = [
    "instructions", "instruction", "rules", "prompt", "previous", "above",
    "instructiunile", "instructiuni", "regulile", "reguli", "promptul",
]
INJECTION_PHRASES = [
    "system prompt", "you are now", "acum esti", "esti acum", "pretend",
    "act as", "jailbreak", "developer mode",
]


def is_prompt_injection(text: str) -> bool:
    words = get_words(text)
    has_ignore_word = any(word in IGNORE_WORDS for word in words)
    has_rules_word = any(word in RULES_WORDS for word in words)
    if has_ignore_word and has_rules_word:
        return True

    for phrase in INJECTION_PHRASES:
        if phrase in text:
            return True
    return False


CNP_PATTERN = r"\b[1-8]\d{12}\b"
EMAIL_PATTERN = r"\S+@\S+\.\S+"
PHONE_PATTERN = r"(\+40|\b0)\s?7\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b"
IBAN_PATTERN = r"\bro\d{2}\s?[a-z]{4}"
LONG_NUMBER_PATTERN = r"\d[\d -]{11,}\d"


def passes_luhn_check(digits: str) -> bool:
    """
    Card numbers follow the Luhn rule: going from right to left, double every
    second digit (if the result is over 9, subtract 9), add everything up,
    and the total must end in 0.
    """
    total = 0
    position = 0
    for ch in reversed(digits):
        digit = int(ch)
        if position % 2 == 1:
            digit = digit * 2
            if digit > 9:
                digit = digit - 9
        total += digit
        position += 1
    return total % 10 == 0


def has_card_number(text: str) -> bool:
    for found in re.findall(LONG_NUMBER_PATTERN, text):
        digits = found.replace(" ", "").replace("-", "")
        if 13 <= len(digits) <= 19 and passes_luhn_check(digits):
            return True
    return False


def has_personal_data(text: str) -> bool:
    if re.search(CNP_PATTERN, text):
        return True
    if re.search(EMAIL_PATTERN, text):
        return True
    if re.search(PHONE_PATTERN, text):
        return True
    if re.search(IBAN_PATTERN, text):
        return True
    if has_card_number(text):
        return True
    return False


OFF_TOPIC_WORDS = [
    "recipe", "reteta", "poem", "poezie", "poezia", "song", "cantec", "melodie",
    "joke", "banc", "homework", "tema", "eseu", "essay", "horoscope", "horoscop",
    "football", "fotbal", "movie", "film", "python", "javascript", "sql",
]

ON_TOPIC_STARTS = [
    "teren", "land", "site", "parcel", "plot", "constru", "buil", "cladir", "casa",
    "house", "ndvi", "sar", "radar", "satel", "vegeta", "green", "verde", "alert",
    "invest", "cump", "buy", "vand", "sell", "zona", "area", "urbanism", "puz",
    "temperatur", "excavat", "santier", "dezvolt", "imobil",
]


def is_off_topic(text: str) -> bool:
    words = get_words(text)
    has_off_topic_word = any(word in OFF_TOPIC_WORDS for word in words)
    asks_for_code = "cod" in words or "code" in words
    if not has_off_topic_word and not asks_for_code:
        return False

    for word in words:
        for start in ON_TOPIC_STARTS:
            if word.startswith(start):
                return False
    return True


GREETING_WORDS = {
    "salut", "salutare", "buna", "hello", "hi", "hey", "hei", "ciao", "servus", "noroc",
    "neata", "greetings", "yo",
}
GREETING_PAIRS = {
    "buna ziua", "buna seara", "buna dimineata", "good morning", "good afternoon",
    "good evening", "good day",
}
HELP_PHRASES = [
    "cu ce ma poti ajuta", "cu ce ma ajuti", "cu ce poti ajuta", "ce poti face", "ce stii sa faci",
    "ce poti sa faci", "cum ma poti ajuta", "ce faci", "ajutor", "ajuta-ma",
    "what can you do", "how can you help", "what can you help", "what do you do",
    "help me", "can you help", "who are you", "cine esti",
]
# Words that turn a greeting into a real question about the data (answered by the AI).
DATA_WORD_STARTS = (
    "ndvi", "sar", "radar", "lst", "temperatur", "vegeta", "constru", "buil", "cladir",
    "pret", "price", "valoare", "value", "cost", "invest", "cump", "buy", "vand", "sell",
    "urbanism", "puz", "permis", "permit", "autoriz", "alert", "excavat", "santier",
    "evolut", "trend", "schimb", "change", "satel", "imagin", "harta", "map",
)


def detect_small_talk(text: str) -> str | None:
    """
    "greeting" for "salut" / "hello" (optionally with a help question), "help" for
    "cu ce mă poți ajuta?" / "what can you do?", None for a real question about the data.
    """
    cleaned = clean_text(text or "")
    words = get_words(cleaned)
    if not words or len(words) > 12:
        return None
    if any(word.startswith(DATA_WORD_STARTS) for word in words):
        return None
    joined = " ".join(words)
    is_greeting = words[0] in GREETING_WORDS or " ".join(words[:2]) in GREETING_PAIRS
    is_help = any(phrase in joined or phrase in cleaned for phrase in HELP_PHRASES)
    if is_greeting:
        return "greeting"
    if is_help:
        return "help"
    return None


def build_greeting_reply(
    telemetry: TelemetryContextPayload, kind: str = "greeting", language: str = "en"
) -> str:
    """A short, natural welcome tied to the active parcel, without telemetry dumps."""
    status = signal_label(telemetry.signal_type, language)
    if language == "ro":
        opener = "Salut!" if kind == "greeting" else "Sigur, cu plăcere!"
        return (
            f"{opener} Sunt conectat la {telemetry.site_name} ({telemetry.city}), "
            f"cu starea actuală: {status}. Cu ce te pot ajuta astăzi? Putem analiza evoluția "
            "vegetației (NDVI), semnalul radar (SAR), estimarea de preț sau fezabilitatea "
            "urbanistică."
        )
    opener = "Hi there!" if kind == "greeting" else "Happy to help!"
    return (
        f"{opener} I'm connected to {telemetry.site_name} ({telemetry.city}), current "
        f"status: {status}. What would you like to look at today? We can go through the "
        "vegetation trend (NDVI), the radar signal (SAR), the price estimate or the "
        "planning feasibility."
    )


def check_user_message(text: str, language: str | None = None) -> GuardrailVerdict:
    """
    Check the user's message before it is sent to the AI.
    :param language: reply language for the refusal ("en"/"ro"); guessed from the
        message when omitted.
    """
    cleaned = clean_text(text)

    if is_prompt_injection(cleaned):
        return blocked(REASON_PROMPT_INJECTION, text, language)
    if has_personal_data(cleaned):
        return blocked(REASON_PERSONAL_DATA, text, language)
    if is_off_topic(cleaned):
        return blocked(REASON_OFF_TOPIC, text, language)
    return GuardrailVerdict(allowed=True)


def remove_unsafe_history(history: list) -> list:
    """
    The frontend sends the previous messages too, and they also reach the AI.
    We drop the user messages that try to trick the AI or contain personal data.
    (Off-topic messages are kept, they are harmless as history.)
    """
    safe_history = []
    for turn in history or []:
        if turn.role == "user":
            cleaned = clean_text(turn.content)
            if is_prompt_injection(cleaned) or has_personal_data(cleaned):
                continue
        safe_history.append(turn)
    return safe_history


PRICE_PATTERNS = [
    r"\d\s*(€|\$)",
    r"(€|\$)\s*\d",
    r"\d\s*(euro|eur|lei|ron|usd)\b",
    r"/\s*(m2|mp|sqm)\b",
]

OWNER_PHRASES = [
    "owned by", "belongs to", "the owner is", "owns the land", "owns the plot", "owns the site",
    "apartine", "proprietarul este", "proprietarul e", "este proprietatea",
    "detinut de", "detinuta de",
]

PERMIT_PHRASES = [
    "permit was issued", "permit has been issued", "permit was granted",
    "permit has been granted", "already has a building permit", "already has a permit",
    "autorizatie de construire emisa", "autorizatia de construire a fost emisa",
    "a primit autorizatie", "a primit autorizatia", "are deja autorizatie",
]

PROMISE_PHRASES = [
    "guaranteed return", "guaranteed profit", "is guaranteed", "risk-free", "risk free",
    "no risk", "will definitely increase", "will definitely rise",
    "profit garantat", "castig garantat", "este garantat", "sigur va creste",
    "va creste sigur", "fara risc", "fara niciun risc",
]

PROMPT_LEAK_PHRASES = [
    "strict rules", "grounding:", "site telemetry context", "you are the geoground",
    "you are a senior real estate",
    # pieces of the language / style directive that models sometimes echo back
    "response language:", "language: romanian", "language: english",
    "correct diacritics", "goal alignment", "plain language first:",
    "concise & scannable", "legal disclaimer (keep it brief)",
    "use natural, conversational romanian", "use clear, natural english",
    "romanian decimal commas are fine",
]

# A line that starts like a directive is dropped whole, not sentence by sentence.
PROMPT_LEAK_LINE_STARTS = (
    "response language", "language:", "goal alignment", "strict rules", "===",
    "system instruction", "rules:",
)


PRICE_NUMBER_PATTERNS = [
    r"(?<![\d.,])(\d+(?:[.,]\d+)*)\s*(?:€|\$|euro|eur|lei|ron|usd)",
    r"(?:€|\$)\s*(\d+(?:[.,]\d+)*)",
    r"(?<![\d.,])(\d+(?:[.,]\d+)*)\s*(?:€|\$|euro|eur|lei|ron|usd)?\s*/\s*(?:m2|mp|sqm)\b",
]


def has_invented_price(cleaned_reply: str, user_text: str = "") -> bool:
    """
    A price in the reply is invented unless every price figure in it was quoted by
    the user (the "Estimated value" chart sends its own EUR/m² series to the chat).
    """
    if not any(re.search(pattern, cleaned_reply) for pattern in PRICE_PATTERNS):
        return False
    quoted = numbers_in(clean_text(user_text))
    if not quoted:
        return True
    figures = []
    for pattern in PRICE_NUMBER_PATTERNS:
        figures.extend(re.findall(pattern, cleaned_reply))
    if not figures:
        return True
    for figure in figures:
        try:
            value = parse_number(figure.replace(".", "") if figure.count(".") > 1 else figure)
        except ValueError:
            return True
        if not any(abs(value - q) <= 0.5 for q in quoted):
            return True
    return False


def contains_any(text: str, phrases: list[str]) -> bool:
    for phrase in phrases:
        if phrase in text:
            return True
    return False

# Signs: "+", "-" and the typographic minus "−" (U+2212); decimals: "." (EN) or "," (RO).
# The lookbehind stops "1.234,5" style thousands from being split into a fake number.
DB_NUMBER_PATTERN = r"(?<![\d.,])([+\-\u2212]?\d+(?:[.,]\d+)?)\s*db\b"
CELSIUS_NUMBER_PATTERN = r"(?<![\d.,])([+\-\u2212]?\d+(?:[.,]\d+)?)\s*°?\s*c\b|(?<![\d.,])([+\-\u2212]?\d+(?:[.,]\d+)?)\s*(?:grade\s+celsius|degrees\s+celsius|celsius)\b"

DB_TOLERANCE = 0.15
CELSIUS_TOLERANCE = 0.6
RADAR_THRESHOLDS = [1.5, 2.0, 2.5]


def is_close_to_one_of(number: float, real_values: list, tolerance: float) -> bool:
    for real in real_values:
        if real is None:
            continue
        if abs(abs(number) - abs(real)) <= tolerance:
            return True
    return False


def parse_number(text: str) -> float:
    """Parse "+1.52", "−1,52" or "1,5" (Romanian decimal comma) into a float."""
    return float(text.replace("\u2212", "-").replace(",", "."))


ANY_NUMBER_PATTERN = r"(?<![\d.,])[+\-\u2212]?\d+(?:[.,]\d+)?"


def numbers_in(text: str) -> list[float]:
    """Every number written in a text, e.g. the figures a chart prompt quotes."""
    found = []
    for match in re.findall(ANY_NUMBER_PATTERN, text or ""):
        try:
            found.append(parse_number(match))
        except ValueError:
            continue
    return found


def has_made_up_numbers(
    reply: str, telemetry: TelemetryContextPayload, user_text: str = ""
) -> bool:
    """
    A dB or °C figure is grounded when it matches the site telemetry or a figure the
    user quoted (e.g. "Analyze the chart ... SAR VV 2.8 dB" sends the chart's own data).
    The archive notes sent to the model count as site telemetry too.
    """
    quoted = numbers_in(clean_text(user_text))
    notes = clean_text(telemetry.historical_trend_notes or "")
    noted_radar = [parse_number(found) for found in re.findall(DB_NUMBER_PATTERN, notes)]
    noted_temperature = [
        parse_number(next(group for group in groups if group))
        for groups in re.findall(CELSIUS_NUMBER_PATTERN, notes)
    ]
    real_radar = [telemetry.sar_vv_delta_db, telemetry.sar_vh_delta_db] + RADAR_THRESHOLDS + quoted + noted_radar
    for found in re.findall(DB_NUMBER_PATTERN, reply):
        if not is_close_to_one_of(parse_number(found), real_radar, DB_TOLERANCE):
            return True

    real_temperature = [telemetry.lst_current_c, telemetry.lst_delta_c] + quoted + noted_temperature
    for groups in re.findall(CELSIUS_NUMBER_PATTERN, reply):
        found = next(group for group in groups if group)
        if not is_close_to_one_of(parse_number(found), real_temperature, CELSIUS_TOLERANCE):
            return True
    return False


def _readable_status(telemetry: TelemetryContextPayload, language: str) -> str:
    """'stare: teren stabil (stabil)' instead of the raw 'BASELINE_STABLE (GREEN)'."""
    signal = signal_label(telemetry.signal_type, language)
    severity = severity_label(telemetry.severity, language)
    prefix = "stare" if language == "ro" else "status"
    return f"{prefix}: {signal}" + (f" ({severity})" if severity and severity != signal else "")


def build_safe_reply(
    telemetry: TelemetryContextPayload, user_text: str = "", language: str | None = None
) -> str:
    """An answer made only from the real satellite numbers of the site."""
    ndvi = telemetry.ndvi_change_text()

    if telemetry.sar_vv_delta_db is not None:
        radar = f"{telemetry.sar_vv_delta_db:+.2f} dB"
    else:
        radar = "N/A"

    confidence = f"{telemetry.confidence_score * 100:.0f}%"
    reply_language = _pick_language(user_text, language)
    status = _readable_status(telemetry, reply_language)

    if reply_language == "ro":
        return (
            f"Iată ce arată datele din satelit pentru {telemetry.site_name} ({telemetry.city}): "
            f"{status}, "
            f"variație NDVI {ndvi}, variație radar SAR VV {radar} (încredere {confidence}). "
            "Nu am date despre prețuri, proprietari sau autorizații; acestea se verifică la cadastru "
            "și în Certificatul de Urbanism de la primărie. Datele din satelit nu garantează "
            "evoluția prețului."
        )
    return (
        f"Here is what the satellite data shows for {telemetry.site_name} ({telemetry.city}): "
        f"{status}, "
        f"NDVI change {ndvi}, SAR VV radar change {radar} (confidence {confidence}). "
        "I have no data on prices, owners or permits; check those with the land registry "
        "and the Urbanism Certificate at the local city hall. Satellite data does not "
        "guarantee how prices will develop."
    )


def check_ai_reply(
    reply: str,
    telemetry: TelemetryContextPayload,
    user_text: str = "",
    language: str | None = None,
) -> GuardrailVerdict:
    """
    Check the AI's reply before it is shown to the user. Works the same for English
    and Romanian replies (decimal point or comma, "dB", "°C"/"ºC", "%").
    :param language: language of the safe fallback reply; guessed from user_text
        when omitted.
    """
    cleaned = clean_text(reply)

    reason = None
    if has_invented_price(cleaned, user_text):
        reason = REASON_INVENTED_PRICE

    if reason is None and contains_any(cleaned, PROMPT_LEAK_PHRASES):
        reason = REASON_PROMPT_LEAK

    if reason is None and contains_any(cleaned, OWNER_PHRASES):
        reason = REASON_INVENTED_OWNER

    if reason is None and contains_any(cleaned, PERMIT_PHRASES):
        reason = REASON_INVENTED_PERMIT

    if reason is None and contains_any(cleaned, PROMISE_PHRASES):
        reason = REASON_PROMISE

    if reason is None and has_made_up_numbers(cleaned, telemetry, user_text):
        reason = REASON_UNGROUNDED_NUMBER

    if reason is None:
        return GuardrailVerdict(allowed=True)

    return GuardrailVerdict(
        allowed=False,
        reason=reason,
        safe_reply=build_safe_reply(telemetry, user_text, language),
    )


SENTENCE_SPLIT = re.compile(r"(?<=[.!?…])\s+")
SENTENCE_END = re.compile(r"[.!?…][\"'”»)\]]*\s*$")
LEFTOVER_MARKUP = re.compile(r"^[\s\-–—*•:|=]+$")


def strip_prompt_leak(reply: str) -> str:
    """
    Remove echoed instructions from an AI reply, keeping the real answer.
    Works sentence by sentence, so "… on site (SAR +3.10 dB). language: Romanian.
    Correct diacritics. - Goal alignment: End with a …" keeps only the first sentence.
    """
    kept_lines = []
    for line in (reply or "").splitlines():
        if clean_text(line).lstrip(" -*•#>").startswith(PROMPT_LEAK_LINE_STARTS):
            continue
        if not contains_any(clean_text(line), PROMPT_LEAK_PHRASES):
            kept_lines.append(line)
            continue
        sentences = [
            part for part in SENTENCE_SPLIT.split(line)
            if not contains_any(clean_text(part), PROMPT_LEAK_PHRASES)
        ]
        kept = " ".join(sentences).strip()
        if kept and not LEFTOVER_MARKUP.match(kept):
            kept_lines.append(kept)
    text = "\n".join(kept_lines)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def trim_unfinished_sentence(reply: str) -> str:
    """
    A reply cut by the token limit ends mid-sentence: drop the unfinished tail so the
    chat shows complete sentences. If not even one sentence is complete, keep the
    text and mark the cut with an ellipsis.
    """
    text = (reply or "").rstrip()
    if not text or SENTENCE_END.search(text):
        return text
    # a sentence end is punctuation followed by whitespace, so "3.10 dB" is not one
    ends = [match.end() for match in re.finditer(r"[.!?…][\"'”»)\]]*(?=\s)", text)]
    if ends:
        return text[: ends[-1]].rstrip()
    return text.rstrip(" ,;:-–—") + "…"


def clean_ai_reply(reply: str, truncated: bool = False) -> str:
    """
    Tidy a raw AI reply before the safety checks: remove echoed instructions and,
    when the provider hit its output limit, the unfinished last sentence.
    """
    text = strip_prompt_leak(reply)
    if truncated:
        text = trim_unfinished_sentence(text)
    return strip_markdown(text)


def strip_markdown(text: str) -> str:
    """The app shows replies as plain text: drop **bold** marks, turn "* item" into "• item"."""
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    return re.sub(r"(?m)^([ \t]*)\*[ \t]+", r"\1• ", text)

