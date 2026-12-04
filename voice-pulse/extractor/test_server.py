from types import SimpleNamespace
from unittest import TestCase, mock

import httpx
from openai import OpenAI

from server import data, extract, verify_extractions


class ExtractorTests(TestCase):
    def test_exact_offsets_include_unicode_code_points(self):
        text = "🚌 Public meeting."
        extraction = SimpleNamespace(
            extraction_class="civic_event",
            extraction_text="Public meeting",
            char_interval=data.CharInterval(start_pos=2, end_pos=16),
            alignment_status=data.AlignmentStatus.MATCH_EXACT,
        )
        self.assertEqual(verify_extractions(text, [extraction])[0]["start"], 2)
        extraction.char_interval.start_pos = 3
        with self.assertRaises(ValueError):
            verify_extractions(text, [extraction])

    def test_cloudflare_contract_uses_one_request_and_returns_grounded_extraction(self):
        received = []

        def provider(request):
            received.append(request)
            self.assertEqual(request.url.host, "api.cloudflare.com")
            self.assertEqual(request.headers["Authorization"], "Bearer dummy-test-token")
            return httpx.Response(200, json={
                "id": "fixture",
                "object": "chat.completion",
                "created": 0,
                "model": "@cf/openai/gpt-oss-120b",
                "choices": [{
                    "index": 0,
                    "finish_reason": "stop",
                    "message": {
                        "role": "assistant",
                        "content": '{"extractions":[{"governing_body":"Example City Council"}]}',
                    },
                }],
            })

        def client(**kwargs):
            kwargs["http_client"].close()
            kwargs["http_client"] = httpx.Client(transport=httpx.MockTransport(provider))
            return OpenAI(**kwargs)

        with mock.patch.dict("os.environ", {
            "CF_ACCOUNT_ID": "a" * 32,
            "WORKERS_AI_API_TOKEN": "dummy-test-token",
            "EXTRACTION_PROMPT_JSON": "true",
        }), mock.patch("server.OpenAI", side_effect=client):
            result = extract("The Example City Council will hold a public meeting.")
        self.assertEqual(len(received), 1)
        self.assertEqual(result, [{"kind": "governing_body", "text": "Example City Council", "start": 4, "end": 24}])
        self.assertNotIn(b"response_format", received[0].content)
