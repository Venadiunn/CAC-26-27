"""Check the same immutable input manifest used by the Node benchmark CLI."""

from hashlib import sha256
import json
from pathlib import Path
import re

CORPUS_FILES = ("sources.json", "cases.json", "document-holdout.json")


def load_frozen_benchmark(root=None):
    root = Path(root) if root else Path(__file__).parent
    manifest = json.loads((root / "p0-manifest.json").read_text(encoding="utf-8"))
    if manifest.get("schemaVersion") != 1:
        raise ValueError("Unknown benchmark manifest schema")
    snapshot = manifest["snapshot"]
    if not re.fullmatch(r"p0-\d{4}-\d{2}-\d{2}(?:-v[1-9]\d*)?", snapshot):
        raise ValueError("Invalid snapshot name")
    files = {}
    for name in CORPUS_FILES:
        files[name] = (root / name).read_bytes()
        archived = (root / "archive" / snapshot / name).read_bytes()
        expected = manifest["files"][name]
        if sha256(files[name]).hexdigest() != expected or sha256(archived).hexdigest() != expected:
            raise ValueError(f"Benchmark drift: {name}. Freeze a new version; do not relabel old runs.")
    core = sha256(files["sources.json"] + files["cases.json"]).hexdigest()
    documents = sha256(b"".join(files[name] for name in CORPUS_FILES)).hexdigest()
    if core != manifest["coreDigest"] or documents != manifest["withDocumentsDigest"]:
        raise ValueError("Benchmark manifest digest mismatch")
    return {"files": files, "coreDigest": core, "withDocumentsDigest": documents}
