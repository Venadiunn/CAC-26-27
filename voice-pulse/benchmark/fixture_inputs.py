"""Generate and verify local HTML from frozen cases before browser execution."""

from hashlib import sha256
import html
import json


def html_document(text, javascript=False):
    if javascript:
        value = json.dumps(text, ensure_ascii=True).replace("<", "\\u003c")
        content = ('<main id="notice"></main><script>'
                   'document.getElementById("notice").textContent = ' + value + ";</script>")
    else:
        content = "<main>" + "".join(f"<p>{html.escape(line)}</p>" for line in text.splitlines()) + "</main>"
    return '<!doctype html><html lang="en"><meta charset="utf-8"><title>Civic fixture</title>' + content + "</html>"


def verified_javascript_inputs(folder, frozen):
    cases = {item["id"]: item for item in json.loads(frozen["files"]["cases.json"])["cases"]
             if item["kind"] == "synthetic" and item["format"] == "javascript"}
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    rows = [row for row in manifest if row["id"] in cases]
    if len(rows) != len(cases) or len({row["id"] for row in rows}) != len(cases):
        raise ValueError("Missing or duplicate JavaScript fixtures")
    inputs = []
    for row in rows:
        if row["path"] != row["id"] + ".html" or row.get("corpusDigest") != frozen["coreDigest"]:
            raise ValueError("Fixture path or corpus mismatch")
        path = folder / row["path"]
        if path.is_symlink():
            raise ValueError("Fixture symlink is not permitted")
        source = path.read_bytes()
        expected = html_document(cases[row["id"]]["input"], javascript=True).encode("utf-8")
        digest = sha256(source).hexdigest()
        if source != expected or row.get("sourceHash") != digest:
            raise ValueError("Fixture bytes do not match the frozen case")
        inputs.append((row["id"], source.decode("utf-8"), digest))
    return inputs
