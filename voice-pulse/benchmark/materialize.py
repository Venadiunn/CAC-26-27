"""Materialize VOICE Pulse's synthetic inputs in a clean output directory."""

import argparse
import html
import json
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from provenance import load_frozen_benchmark
from fixture_inputs import html_document


def make_pdf(path, text, scanned):
    document = canvas.Canvas(str(path), invariant=True)
    if scanned:
        image = Image.new("RGB", (1000, 440), "white")
        draw = ImageDraw.Draw(image)
        draw.multiline_text((50, 60), text, font=ImageFont.load_default(size=32), fill="black", spacing=16)
        document.drawImage(ImageReader(image), 35, 490, width=520, height=229)
    else:
        page_text = document.beginText(55, 750)
        page_text.setFont("Helvetica", 15)
        page_text.textLines(text)
        document.drawText(page_text)
    document.save()


def materialize(folder, cases, corpus_digest):
    folder.mkdir(parents=True, exist_ok=True)
    if any(folder.iterdir()):
        raise ValueError("Use an empty fixture directory; preserve previous runs")
    manifest = []
    for case in cases:
        kind = case["format"]
        text = case["input"]
        suffix = {"feed": ".rss", "pdf-text": ".pdf", "pdf-scan": ".pdf"}.get(kind, ".html")
        output = folder / (case["id"] + suffix)
        if kind.startswith("pdf-"):
            make_pdf(output, text, scanned=kind == "pdf-scan")
        elif kind == "feed":
            item = f"<item><title>{html.escape(text.splitlines()[0])}</title><description>{html.escape(text)}</description></item>"
            output.write_text('<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>' + item + "</channel></rss>", encoding="utf-8")
        else:
            output.write_text(html_document(text, javascript=kind == "javascript"), encoding="utf-8")
        manifest.append({"id": case["id"], "path": output.name, "scenario": case["scenario"],
                         "corpusDigest": corpus_digest, "sourceHash": sha256(output.read_bytes()).hexdigest()})
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return len(manifest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    frozen = load_frozen_benchmark()
    catalog = json.loads(frozen["files"]["cases.json"])
    cases = [case for case in catalog["cases"] if case["kind"] == "synthetic"]
    count = materialize(args.output, cases, frozen["coreDigest"])
    print(f"Materialized {count} synthetic benchmark fixtures.")


if __name__ == "__main__":
    main()
