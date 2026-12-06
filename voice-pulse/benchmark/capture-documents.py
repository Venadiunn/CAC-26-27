"""Capture the frozen official PDFs for private, local P0 research only."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from urllib.robotparser import RobotFileParser

from http_access import AGENT, NoRedirect
from provenance import load_frozen_benchmark

LIMIT = 32 * 1024 * 1024


def capture_publisher(items, output):
    opener = build_opener(NoRedirect())
    robots_url = "https://" + urlsplit(items[0]["url"]).netloc + "/robots.txt"
    parser = RobotFileParser(robots_url)
    started = monotonic()
    try:
        with opener.open(Request(robots_url, headers={"User-Agent": AGENT}), timeout=20) as response:
            rules = response.read(262_145)
            if len(rules) > 262_144:
                raise ValueError("oversized-robots")
            parser.parse(rules.decode("utf-8", errors="replace").splitlines())
        robots_hash = sha256(rules).hexdigest()
    except (HTTPError, URLError, TimeoutError, ValueError):
        return [{"id": item["id"], "url": item["url"], "outcome": "robots-unavailable"} for item in items]
    delay = max(10, parser.crawl_delay(AGENT) or parser.crawl_delay("*") or 0)
    rows = []
    for item in items:
        row = {"id": item["id"], "url": item["url"], "robotsHash": robots_hash,
               "crawlDelaySeconds": delay, "capturedAt": None, "remoteModelUse": False, "publicReuse": False}
        if not parser.can_fetch(AGENT, item["url"]):
            rows.append({**row, "outcome": "crawl-denied"})
            continue
        sleep(max(0, started + delay - monotonic()))
        started = monotonic()
        partial = output / (item["id"] + ".pdf.part")
        try:
            request = Request(item["url"], headers={"User-Agent": AGENT, "Accept": "application/pdf"})
            with opener.open(request, timeout=30) as response:
                row["status"] = response.status
                if response.status != 200 or "application/pdf" not in response.headers.get("Content-Type", "").lower():
                    raise ValueError("unexpected-response")
                total, digest = 0, sha256()
                with partial.open("xb") as handle:
                    while chunk := response.read(65536):
                        if total == 0 and b"%PDF-" not in chunk[:1024]:
                            raise ValueError("invalid-pdf-header")
                        total += len(chunk)
                        if total > LIMIT:
                            raise ValueError("document-too-large")
                        handle.write(chunk)
                        digest.update(chunk)
                if total == 0:
                    raise ValueError("empty-document")
                target = output / (item["id"] + ".pdf")
                partial.rename(target)
                row.update({"outcome": "captured", "path": target.name, "sourceHash": digest.hexdigest(),
                            "bytes": total, "capturedAt": datetime.now(timezone.utc).isoformat(),
                            "etag": response.headers.get("ETag"), "lastModified": response.headers.get("Last-Modified")})
        except HTTPError as error:
            row.update({"status": error.code, "outcome": "http-unavailable"})
            error.close()
        except (URLError, TimeoutError):
            row["outcome"] = "transport-unavailable"
        except ValueError as error:
            row["outcome"] = str(error)
        finally:
            # Only the explicitly named partial file in this newly created run is removed.
            partial.unlink(missing_ok=True)
        row["elapsedMs"] = round((monotonic() - started) * 1000, 1)
        rows.append(row)
    return rows


def main():
    frozen = load_frozen_benchmark()
    core = json.loads(frozen["files"]["cases.json"])["cases"]
    documents = [item for item in core if item["kind"] == "official" and item["format"] == "pdf-text"]
    documents += json.loads(frozen["files"]["document-holdout.json"])["cases"]
    groups = {}
    for item in documents:
        url = urlsplit(item["url"])
        if (not re.fullmatch(r"[a-z0-9-]{1,100}", item["id"]) or url.scheme != "https"
                or url.hostname not in {"dnr.mo.gov", "www.sos.mo.gov"} or url.username or url.port):
            raise ValueError("Unexpected frozen source")
        groups.setdefault(url.hostname, []).append(item)
    output = Path(".wrangler/p0-document-captures-2026-12-06")
    output.mkdir(exist_ok=False)
    with ThreadPoolExecutor(max_workers=2) as pool:
        rows = [row for result in pool.map(lambda items: capture_publisher(items, output), groups.values()) for row in result]
    manifest = {"checkedAt": datetime.now(timezone.utc).isoformat(), "milestone": "P0",
                "digest": frozen["withDocumentsDigest"], "scope": "private-local-benchmark-only",
                "basis": "User-authorized private P0 research; public download paths allowed by current crawl rules; no restrictive download terms identified in scoped assessment",
                "remoteModelUse": False, "publicReuse": False, "results": rows}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(output), "captured": sum(row["outcome"] == "captured" for row in rows),
                      "total": len(rows), "remoteModelUse": False, "publicReuse": False}))


if __name__ == "__main__":
    main()
