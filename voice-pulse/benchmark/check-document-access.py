"""P0 metadata-only preflight. Never download document bodies or grant model permission."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from urllib.robotparser import RobotFileParser

from provenance import load_frozen_benchmark
from http_access import AGENT, NoRedirect


def check_publisher(items):
    opener = build_opener(NoRedirect())
    origin = "https://" + urlsplit(items[0]["url"]).netloc
    robots_url = origin + "/robots.txt"
    parser = RobotFileParser(robots_url)
    started = monotonic()
    try:
        with opener.open(Request(robots_url, headers={"User-Agent": AGENT}), timeout=20) as response:
            rules = response.read(262_145)
            if len(rules) > 262_144:
                raise ValueError("oversized-robots")
            parser.parse(rules.decode("utf-8", errors="replace").splitlines())
            robots_status = response.status
        robots_hash = sha256(rules).hexdigest()
    except (HTTPError, URLError, TimeoutError, ValueError):
        return [{"id": item["id"], "url": item["url"], "outcome": "robots-unavailable",
                 "bodyRetained": False, "modelUse": False} for item in items]
    delay = max(10, parser.crawl_delay(AGENT) or parser.crawl_delay("*") or 0)
    rows = []
    for item in items:
        allowed = parser.can_fetch(AGENT, item["url"])
        row = {"id": item["id"], "url": item["url"], "robotsStatus": robots_status,
               "robotsHash": robots_hash, "robotsAllowed": allowed, "crawlDelaySeconds": delay,
               "method": "HEAD", "bodyRetained": False, "modelUse": False}
        if not allowed:
            rows.append({**row, "outcome": "crawl-denied"})
            continue
        sleep(max(0, started + delay - monotonic()))
        started = monotonic()
        try:
            request = Request(item["url"], method="HEAD", headers={"User-Agent": AGENT})
            with opener.open(request, timeout=20) as response:
                row.update({"status": response.status, "contentType": response.headers.get("Content-Type"),
                            "contentLength": response.headers.get("Content-Length"),
                            "etag": response.headers.get("ETag"), "lastModified": response.headers.get("Last-Modified"),
                            "outcome": "available" if response.status == 200 else "manual-check"})
        except HTTPError as error:
            row.update({"status": error.code, "outcome": "manual-check"})
            error.close()
        except (URLError, TimeoutError):
            row["outcome"] = "transport-unavailable"
        row["elapsedMs"] = round((monotonic() - started) * 1000, 1)
        rows.append(row)
    return rows


def main():
    frozen = load_frozen_benchmark()
    core = json.loads(frozen["files"]["cases.json"])["cases"]
    extra = json.loads(frozen["files"]["document-holdout.json"])["cases"]
    documents = [item for item in core if item["kind"] == "official" and item["format"] == "pdf-text"] + extra
    groups = {}
    for item in documents:
        url = urlsplit(item["url"])
        if url.scheme != "https" or url.hostname not in {"dnr.mo.gov", "www.sos.mo.gov"} or url.username or url.port:
            raise ValueError("Unexpected benchmark source")
        groups.setdefault(url.hostname, []).append(item)
    with ThreadPoolExecutor(max_workers=2) as pool:
        rows = [row for result in pool.map(check_publisher, groups.values()) for row in result]
    report = {"checkedAt": datetime.now(timezone.utc).isoformat(), "milestone": "P0",
              "digest": frozen["withDocumentsDigest"], "documentBodiesFetched": False,
              "retentionPermissionEstablished": False, "modelPermissionEstablished": False,
              "results": rows}
    output = Path(".wrangler/p0-document-access-2026-12-06.json")
    with output.open("x", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)
        handle.write("\n")
    print(json.dumps({"output": str(output), "checked": len(rows),
                      "available": sum(row["outcome"] == "available" for row in rows),
                      "modelUse": False}))


if __name__ == "__main__":
    main()
