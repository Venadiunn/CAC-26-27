"""Prevent changed or relabeled fixtures from being executed by the browser trial."""

from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest

from fixture_inputs import html_document, verified_javascript_inputs


class FixtureInputTests(unittest.TestCase):
    def test_frozen_input_and_manifest_must_both_match(self):
        case = {"id": "fixture-javascript-1", "kind": "synthetic", "format": "javascript", "input": "A hearing\nCouncil\n2026-12-06"}
        frozen = {"files": {"cases.json": json.dumps({"cases": [case]}).encode()}, "coreDigest": "a" * 64}
        source = html_document(case["input"], javascript=True).encode()
        entry = {"id": case["id"], "path": case["id"] + ".html", "sourceHash": sha256(source).hexdigest(), "corpusDigest": frozen["coreDigest"]}
        with tempfile.TemporaryDirectory(prefix="voice-pulse-p0-fixture-") as directory:
            folder = Path(directory)
            path = folder / entry["path"]
            path.write_bytes(source)
            def manifest(rows):
                (folder / "manifest.json").write_text(json.dumps(rows), encoding="utf-8")
            manifest([entry])
            self.assertEqual(verified_javascript_inputs(folder, frozen)[0][2], entry["sourceHash"])
            for rows in ([], [entry, entry], [{**entry, "path": "../outside.html"}], [{**entry, "corpusDigest": "b" * 64}]):
                manifest(rows)
                with self.assertRaises(ValueError):
                    verified_javascript_inputs(folder, frozen)
            changed = source + b"<script>untrusted()</script>"
            path.write_bytes(changed)
            for rows in ([entry], [{**entry, "sourceHash": sha256(changed).hexdigest()}]):
                manifest(rows)
                with self.assertRaisesRegex(ValueError, "frozen case"):
                    verified_javascript_inputs(folder, frozen)


if __name__ == "__main__":
    unittest.main()
