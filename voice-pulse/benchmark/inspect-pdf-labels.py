"""Build a private page packet for source-label review; never use expected facts as model input."""

from hashlib import sha256
import json
from pathlib import Path

from pypdf import PdfReader
from provenance import load_frozen_benchmark

# Physical PDF pages selected from frozen locators. Manual candidates are separate discovery pages.
PAGES = {
    "register-2026-23": [1],
    "sos-51-01-educator-certification": [1, 7],
    "sos-51-18-clean-water-fees": [1, 14],
    "sos-51-19-extended-employment": [1, 9, 10],
    "sos-51-21-operating-permits": [1, 18],
    "sos-51-22-filing-calendar": [1, 3],
    "sos-rulemaking-manual-timeline-example": [110, 111, 112, 113],
    "dnr-sdwc-2026-01-13-packet": [1, 2],
    "dnr-cwc-2024-07-10-packet": [1, 2, 3],
    "dnr-cwc-2025-10-08-packet": [1, 2],
    "dnr-hwmc-2025-12-18-agenda": [1, 2],
}


def main():
    frozen = load_frozen_benchmark()
    base = Path(".wrangler/p0-document-captures-2026-12-06")
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    if manifest["digest"] != frozen["withDocumentsDigest"]:
        raise ValueError("Capture manifest is not bound to the frozen corpus")
    records = []
    for row in manifest["results"]:
        path = base / row["path"]
        if path.name != row["id"] + ".pdf" or sha256(path.read_bytes()).hexdigest() != row["sourceHash"]:
            raise ValueError("Captured source identity mismatch")
        reader = PdfReader(path)
        pages = []
        for number in PAGES[row["id"]]:
            page = reader.pages[number - 1]
            stream = page.get_contents()
            if stream and len(stream.get_data()) > 8 * 1024 * 1024:
                raise ValueError("Page content stream exceeds local review limit")
            pages.append({"pdfPage": number, "pageLabel": reader.page_labels[number - 1],
                          "text": page.extract_text(extraction_mode="layout", layout_mode_space_vertically=False) or ""})
        records.append({"id": row["id"], "sourceHash": row["sourceHash"], "pageCount": len(reader.pages), "pages": pages})
    output = Path(".wrangler/p0-pdf-label-review.json")
    with output.open("x", encoding="utf-8") as handle:
        json.dump({"digest": frozen["withDocumentsDigest"], "scope": "private-label-review-not-extractor-inputs",
                   "remoteModelUse": False, "records": records}, handle, indent=2)
    print(json.dumps({"documents": len(records), "pages": sum(len(r["pages"]) for r in records), "output": str(output)}))


if __name__ == "__main__":
    main()
