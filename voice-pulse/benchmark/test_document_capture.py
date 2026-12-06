"""Verify the source identity and denial behavior of private P0 captures."""

from hashlib import sha256
import importlib.util
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("p0_capture", Path(__file__).with_name("capture-documents.py"))
capture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(capture)


class Response(BytesIO):
    def __init__(self, body, content_type="application/pdf"):
        super().__init__(body)
        self.status = 200
        self.headers = {"Content-Type": content_type}


class DocumentCaptureTests(unittest.TestCase):
    item = {"id": "controlled", "url": "https://dnr.mo.gov/sites/dnr/files/controlled.pdf"}

    def run_capture(self, output, response, rules=b"User-agent: *\nAllow: /\n"):
        calls = []
        class Opener:
            def open(inner, request, timeout):
                calls.append(request.full_url)
                if len(calls) == 1:
                    return Response(rules, "text/plain")
                if isinstance(response, Exception):
                    raise response
                return response
        with patch.object(capture, "build_opener", return_value=Opener()), patch.object(capture, "sleep"):
            rows = capture.capture_publisher([self.item], output)
        return rows[0], calls

    def test_capture_hash_matches_exact_saved_bytes_without_enabling_reuse(self):
        pdf = b"%PDF-1.7\ncontrolled local document\n"
        with tempfile.TemporaryDirectory(prefix="voice-pulse-p0-capture-") as directory:
            output = Path(directory)
            row, calls = self.run_capture(output, Response(pdf))
            self.assertEqual(row["outcome"], "captured")
            self.assertEqual((output / row["path"]).read_bytes(), pdf)
            self.assertEqual(row["sourceHash"], sha256(pdf).hexdigest())
            self.assertEqual(row["bytes"], len(pdf))
            self.assertFalse(row["remoteModelUse"])
            self.assertFalse(row["publicReuse"])
            self.assertEqual(len(calls), 2)

    def test_denials_invalid_documents_and_oversized_inputs_leave_no_capture(self):
        variants = [(Response(b"blocked", "text/html"), "unexpected-response"),
                    (Response(b"not a PDF"), "invalid-pdf-header"),
                    (Response(b""), "empty-document"),
                    (HTTPError(self.item["url"], 302, "redirect", {}, None), "http-unavailable")]
        for response, expected in variants:
            with self.subTest(expected=expected), tempfile.TemporaryDirectory(prefix="voice-pulse-p0-capture-") as directory:
                output = Path(directory)
                row, _ = self.run_capture(output, response)
                self.assertEqual(row["outcome"], expected)
                self.assertEqual(list(output.iterdir()), [])
                self.assertNotIn("sourceHash", row)
        with tempfile.TemporaryDirectory(prefix="voice-pulse-p0-capture-") as directory, patch.object(capture, "LIMIT", 8):
            row, _ = self.run_capture(Path(directory), Response(b"%PDF-1.7\nexceeds limit"))
            self.assertEqual(row["outcome"], "document-too-large")
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_robots_denial_prevents_the_document_request(self):
        with tempfile.TemporaryDirectory(prefix="voice-pulse-p0-capture-") as directory:
            row, calls = self.run_capture(Path(directory), Response(b"%PDF-1.7"), b"User-agent: *\nDisallow: /\n")
            self.assertEqual(row["outcome"], "crawl-denied")
            self.assertEqual(len(calls), 1)
        self.assertIsNone(capture.NoRedirect().redirect_request(None, None, 302, "redirect", {}, "https://other.example"))
