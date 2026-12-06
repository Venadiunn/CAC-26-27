"""Compare direct HTML with Crawl4AI on the ten synthetic JavaScript pages."""

import argparse
import asyncio
import json
from pathlib import Path
from time import perf_counter

from bs4 import BeautifulSoup
from crawl4ai import AsyncWebCrawler, BrowserConfig, CacheMode, CrawlerRunConfig
from provenance import load_frozen_benchmark
from fixture_inputs import verified_javascript_inputs

ROOT = Path(__file__).parent


def assess(record_id, page_html, elapsed):
    section = BeautifulSoup(page_html, "html.parser").find("main")
    lines = section.get_text("\n", strip=True).splitlines() if section else []
    fields = dict(zip(("title", "body", "eventOn"), lines)) if len(lines) == 3 else {}
    return {
        "id": record_id,
        "outcome": "review" if fields else "follow-up",
        "fields": fields,
        "elapsedMs": round(elapsed * 1_000, 1),
        "traceVerified": bool(fields),
    }


async def check(fixture_dir, chrome_channel):
    inputs = verified_javascript_inputs(fixture_dir, load_frozen_benchmark(ROOT))
    direct, rendered = [], []
    browser_config = BrowserConfig(headless=True, chrome_channel=chrome_channel, verbose=False)
    crawl_config = CrawlerRunConfig(cache_mode=CacheMode.BYPASS, process_in_browser=True, page_timeout=8_000, verbose=False)
    async with AsyncWebCrawler(config=browser_config, base_directory=str(fixture_dir.parent)) as crawler:
        for record_id, html, source_hash in inputs:
            start = perf_counter()
            row = {**assess(record_id, html, 0), "sourceHash": source_hash}
            row["elapsedMs"] = round((perf_counter() - start) * 1_000, 1)
            direct.append(row)
            start = perf_counter()
            result = await crawler.arun(url="raw:" + html, config=crawl_config)
            if result.success:
                row = {**assess(record_id, result.html, 0), "sourceHash": source_hash}
                row["elapsedMs"] = round((perf_counter() - start) * 1_000, 1)
                rendered.append(row)
            else:
                rendered.append({
                    "id": record_id, "sourceHash": source_hash, "outcome": "error", "fields": {},
                    "elapsedMs": round((perf_counter() - start) * 1_000, 1), "traceVerified": False,
                    "diagnostic": str(result.error_message)[:250],
                })
    return {"plain-html": direct, "crawl4ai-local": rendered}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixtures", type=Path)
    parser.add_argument("--channel", default="chromium")
    args = parser.parse_args()
    digest = load_frozen_benchmark(ROOT)["coreDigest"]
    for adapter, results in asyncio.run(check(args.fixtures, args.channel)).items():
        path = args.fixtures.parent / f"{adapter}-civic-results.json"
        with path.open("x", encoding="utf-8") as handle:
            handle.write(json.dumps({"digest": digest, "adapter": adapter, "results": results}, indent=2) + "\n")
        print(f"{adapter}: recovered {sum(row['traceVerified'] for row in results)}/{len(results)} synthetic JavaScript notices.")


if __name__ == "__main__":
    main()
