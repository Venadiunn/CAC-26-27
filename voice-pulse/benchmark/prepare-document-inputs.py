"""Prepare one local, source-identified text input per official extraction case."""

from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

from pypdf import PdfReader
from provenance import load_frozen_benchmark

PAGES = {
    "register-2026-23": [1],
    "sos-51-01-educator-certification": [1, 7],
    "sos-51-18-clean-water-fees": [1, 14, 15, 16, 17, 18],
    "sos-51-19-extended-employment": [1, 9, 10],
    "sos-51-21-operating-permits": [1, 18],
    "sos-51-22-filing-calendar": [1, 3],
    "sos-rulemaking-manual-timeline-example": [112, 113],
    "dnr-sdwc-2026-01-13-packet": [1, 2],
    "dnr-cwc-2024-07-10-packet": [1, 2, 3],
    "dnr-cwc-2025-10-08-packet": [1, 2],
    "dnr-hwmc-2025-12-18-agenda": [1, 2],
}


def cleaned_page(text):
    text = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\x00", "")
    return "\n".join(line for raw in text.splitlines() if (line := re.sub(r"[ \t]+", " ", raw).strip()))


def main():
    frozen = load_frozen_benchmark()
    current_manifest = json.loads(Path("benchmark/p0-manifest.json").read_text(encoding="utf-8"))
    core = json.loads(frozen["files"]["cases.json"])["cases"]
    extra = json.loads(frozen["files"]["document-holdout.json"])["cases"]
    cases = {row["id"]: row for row in core + extra if row["format"] == "pdf-text" and row.get("kind") != "synthetic"}
    base = Path(".wrangler/p0-document-captures-2026-12-06")
    captured = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    allowed_digests = {frozen["withDocumentsDigest"], current_manifest.get("previousWithDocumentsDigest")}
    if captured["digest"] not in allowed_digests or set(cases) != set(PAGES):
        raise ValueError("Capture lineage or page selection does not match the frozen cases")
    if len(captured["results"]) != len(cases) or len({row["id"] for row in captured["results"]}) != len(cases):
        raise ValueError("Missing or duplicate source captures")
    output = Path(".wrangler/p0-document-inputs-v2-2026-12-06")
    output.mkdir(exist_ok=False)
    rows = []
    for row in captured["results"]:
        case = cases[row["id"]]
        if row["url"] != case["url"] or row["path"] != row["id"] + ".pdf":
            raise ValueError("Capture URL or path changed across corpus versions")
        path = base / row["path"]
        if sha256(path.read_bytes()).hexdigest() != row["sourceHash"]:
            raise ValueError("Captured bytes changed")
        reader = PdfReader(path)
        text, spans = "", []
        for number in PAGES[row["id"]]:
            page = reader.pages[number - 1]
            stream = page.get_contents()
            if stream and len(stream.get_data()) > 8 * 1024 * 1024:
                raise ValueError("Oversized page stream")
            content = cleaned_page(page.extract_text(extraction_mode="layout", layout_mode_space_vertically=False) or "")
            if not content:
                raise ValueError("Selected page requires manual/OCR follow-up")
            label = reader.page_labels[number - 1]
            header = f"[PDF page {number}; source page label {label}]\n"
            start = len(text) + len(header)
            text += header + content + "\n\n"
            spans.append({"pdfPage": number, "pageLabel": label, "start": start, "end": start + len(content)})
        encoded = text.encode("utf-8")
        target = output / (row["id"] + ".txt")
        target.write_bytes(encoded)
        rows.append({"id": row["id"], "sourceUrl": row["url"], "sourceHash": row["sourceHash"],
                     "inputHash": sha256(encoded).hexdigest(), "path": target.name,
                     "characters": len(text), "pageSpans": spans, "remoteModelUse": False})
    manifest = {"digest": frozen["withDocumentsDigest"], "sourceCaptureDigest": captured["digest"],
                "captureLineage": "Same case IDs, URLs and verified PDF bytes; v2 changes only source-verified labels/locators",
                "cleaning": "pypdf 7.3.0 layout; NFC; LF; remove NUL; collapse horizontal whitespace; omit blank lines; explicit page headers",
                "pagePlanHash": sha256(json.dumps(PAGES, sort_keys=True).encode()).hexdigest(),
                "expectedAnswersIncluded": False, "remoteModelUse": False, "publicReuse": False, "results": rows}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(output), "inputs": len(rows), "maxCharacters": max(row["characters"] for row in rows)}))


if __name__ == "__main__":
    main()
