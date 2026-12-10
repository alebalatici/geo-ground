import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from google.genai import types

from app.integrations.llm.client import MAX_OUTPUT_TOKENS, GeminiClient
from app.integrations.llm.prompts import (
    build_assistant_system_instruction,
    build_executive_system_instruction,
)
from app.schemas.intelligence import ChatTurn, TelemetryContextPayload


class TestGeminiIntegration(unittest.TestCase):
    """
    Tests covering prompt grounding, Gemini invocation, and deterministic fallback.
    """
    def setUp(self) -> None:
        self.sample_telemetry = TelemetryContextPayload(
            site_id="11111111-1111-1111-1111-111111111111",
            site_name="Cluj Innovation Logistics Hub",
            city="Cluj-Napoca",
            area_hectares=14.5,
            signal_type="CONVERSION_ACTIVE",
            severity="AMBER",
            confidence_score=0.92,
            ndvi_baseline=0.68,
            ndvi_current=0.24,
            ndvi_delta=-0.44,
            sar_vv_delta_db=3.4,
            sar_vh_delta_db=2.1,
            lst_current_c=31.2,
            lst_delta_c=2.8,
            observation_window="2026-08-01 to 2026-10-15",
        )

    def test_system_instructions_include_exact_telemetry_metrics(self) -> None:
        """
        The site data lives in the system instruction, not in a chat turn.
        """
        exec_prompt = build_executive_system_instruction(self.sample_telemetry)
        self.assertIn("Cluj Innovation Logistics Hub", exec_prompt)
        self.assertIn("CONVERSION_ACTIVE", exec_prompt)
        self.assertIn("-0.44", exec_prompt)
        self.assertIn("+3.40 dB", exec_prompt)

        chat_prompt = build_assistant_system_instruction(
            self.sample_telemetry, active_year=2025, language="ro"
        )
        self.assertIn("Timeline Slider Active Year Focus: 2025", chat_prompt)
        self.assertIn("RESPONSE LANGUAGE: Romanian", chat_prompt)

    @patch("app.integrations.llm.client.genai.Client")
    def test_gemini_executive_summary_success(self, mock_genai_cls: MagicMock) -> None:
        """
        Test that the Gemini client returns a successful response.
        """
        mock_gemini_instance = MagicMock()
        mock_gemini_instance.models.generate_content.return_value = MagicMock(
            text="Active land clearing and early vertical construction detected."
        )
        mock_genai_cls.return_value = mock_gemini_instance

        client = GeminiClient(api_key="fake-gemini-key", model="gemini-2.5-flash")
        result = client.generate_executive_summary(self.sample_telemetry)

        self.assertEqual(
            result.text, "Active land clearing and early vertical construction detected."
        )
        self.assertEqual(result.provider, "gemini:gemini-2.5-flash")

    @patch("app.integrations.llm.client.genai.Client")
    def test_gemini_chat_with_history_success(self, mock_genai_cls: MagicMock) -> None:
        """
        Test that the Gemini client returns a successful response with history.
        """
        mock_gemini_instance = MagicMock()
        mock_gemini_instance.models.generate_content.return_value = MagicMock(
            text="SAR VV spiked by +3.40 dB, confirming structural foundations."
        )
        mock_genai_cls.return_value = mock_gemini_instance

        client = GeminiClient(api_key="fake-gemini-key", model="gemini-2.5-flash")
        result = client.generate_chat_reply(
            telemetry=self.sample_telemetry,
            user_message="What does the radar spike mean?",
            history=[
                ChatTurn(role="user", content="Hi"),
                ChatTurn(role="assistant", content="Hello, ask me about this parcel."),
            ],
            active_year=2026,
        )

        self.assertEqual(result.provider, "gemini:gemini-2.5-flash")
        self.assertIn("+3.40 dB", result.text)
        call_kwargs = mock_gemini_instance.models.generate_content.call_args.kwargs
        self.assertEqual(len(call_kwargs["contents"]), 3)

        # The user turn is the question exactly as typed: no rules, language or data.
        last_turn = call_kwargs["contents"][-1].parts[0].text
        self.assertEqual(last_turn, "What does the radar spike mean?")
        config = call_kwargs["config"]
        self.assertIn("RESPONSE LANGUAGE: English", config.system_instruction)
        self.assertIn("SITE TELEMETRY CONTEXT", config.system_instruction)
        self.assertEqual(config.max_output_tokens, MAX_OUTPUT_TOKENS)
        self.assertGreaterEqual(MAX_OUTPUT_TOKENS, 1024)
        for turn in call_kwargs["contents"]:
            self.assertNotIn("RESPONSE LANGUAGE", turn.parts[0].text)

    @patch("app.integrations.llm.client.genai.Client")
    def test_gemini_reply_cut_by_token_limit_is_flagged(self, mock_genai_cls: MagicMock) -> None:
        mock_gemini_instance = MagicMock()
        mock_gemini_instance.models.generate_content.return_value = MagicMock(
            text="Terenul este stabil (SAR +3.40 dB). Vegetația",
            candidates=[SimpleNamespace(finish_reason=types.FinishReason.MAX_TOKENS)],
        )
        mock_genai_cls.return_value = mock_gemini_instance

        client = GeminiClient(api_key="fake-gemini-key", model="gemini-2.5-flash")
        result = client.generate_chat_reply(
            telemetry=self.sample_telemetry, user_message="Ce este NDVI?", language="ro"
        )
        self.assertTrue(result.truncated)

    def test_groq_gets_rules_as_system_message_only(self) -> None:
        client = GeminiClient(api_key=None, groq_api_key=None)
        fake_groq = MagicMock()
        fake_groq.chat.completions.create.return_value = MagicMock(
            choices=[MagicMock(message=MagicMock(content="NDVI măsoară vegetația."), finish_reason="stop")]
        )
        client._groq_client = fake_groq

        result = client.generate_chat_reply(
            telemetry=self.sample_telemetry, user_message="Ce este NDVI?", language="ro"
        )

        self.assertEqual(result.text, "NDVI măsoară vegetația.")
        self.assertFalse(result.truncated)
        kwargs = fake_groq.chat.completions.create.call_args.kwargs
        self.assertEqual(kwargs["max_tokens"], MAX_OUTPUT_TOKENS)
        messages = kwargs["messages"]
        self.assertEqual(messages[0]["role"], "system")
        self.assertIn("RESPONSE LANGUAGE: Romanian", messages[0]["content"])
        self.assertEqual(messages[-1], {"role": "user", "content": "Ce este NDVI?"})

    @patch("app.integrations.llm.client.genai.Client")
    def test_fallback_when_gemini_raises_exception(self, mock_genai_cls: MagicMock) -> None:
        """
        Test that the Gemini client returns a fallback response when an exception is raised.
        """
        mock_gemini_instance = MagicMock()
        mock_gemini_instance.models.generate_content.side_effect = RuntimeError(
            "429 Quota Exceeded"
        )
        mock_genai_cls.return_value = mock_gemini_instance

        client = GeminiClient(api_key="fake-gemini-key")
        result = client.generate_executive_summary(self.sample_telemetry)

        self.assertEqual(result.provider, "deterministic_fallback")
        self.assertIn("Cluj Innovation Logistics Hub", result.text)
        self.assertIn("CONVERSION_ACTIVE", result.text)

    def test_fallback_when_api_key_missing(self) -> None:
        """
        Test that the deterministic fallback is used when the API key is missing.
        """
        client = GeminiClient(api_key=None)
        result = client.generate_chat_reply(
            telemetry=self.sample_telemetry,
            user_message="Give me a status check.",
        )

        self.assertEqual(result.provider, "deterministic_fallback")
        self.assertIn("-0.44", result.text)


if __name__ == "__main__":
    unittest.main()