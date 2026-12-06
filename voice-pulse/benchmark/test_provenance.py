"""Independent Python checks for the frozen P0 inputs."""

import json
from pathlib import Path
import tempfile
import unittest

from provenance import CORPUS_FILES, load_frozen_benchmark


class ProvenanceTests(unittest.TestCase):
    def test_current_archive_and_node_digest_agree(self):
        frozen = load_frozen_benchmark()
        self.assertEqual(frozen["coreDigest"], "e7ed4f19e15431bc8ff0430dac44fdd4445d444f7e9384446313e4c972abdbd4")
        self.assertEqual(frozen["withDocumentsDigest"], "8b486f0e8b7536edf08bbfc1d689fdd3586e36441e02807ba908d6fa2d71f9d6")
        self.assertEqual(len(json.loads(frozen["files"]["cases.json"])["cases"]), 60)

    def test_current_and_archived_drift_are_both_rejected(self):
        source = Path(__file__).parent
        manifest = json.loads((source / "p0-manifest.json").read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory(prefix="voice-pulse-p0-provenance-") as directory:
            root = Path(directory)
            archive = root / "archive" / manifest["snapshot"]
            archive.mkdir(parents=True)
            (root / "p0-manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            for name in CORPUS_FILES:
                (root / name).write_bytes((source / name).read_bytes())
                (archive / name).write_bytes((source / "archive" / manifest["snapshot"] / name).read_bytes())
            self.assertEqual(load_frozen_benchmark(root)["coreDigest"], manifest["coreDigest"])
            for location in (root, archive):
                for name in CORPUS_FILES:
                    original = (location / name).read_bytes()
                    (location / name).write_bytes(original + b"\n")
                    with self.assertRaisesRegex(ValueError, "Benchmark drift"):
                        load_frozen_benchmark(root)
                    (location / name).write_bytes(original)


if __name__ == "__main__":
    unittest.main()
