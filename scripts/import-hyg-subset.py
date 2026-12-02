"""Reproduce the separately licensed HYG v4.0 subset; no runtime network access."""
import csv
import gzip
import hashlib
import io
import json
from pathlib import Path
import urllib.request

REV = "c7f7f883fe678cc7680169a50ccd7dcc49b060ce"
URL = f"https://raw.githubusercontent.com/astronexus/HYG-Database/{REV}/hyg/CURRENT/hygdata_v40.csv.gz"
HIPS = {
    27989,25336,26727,26311,25930,24436,27366,26207,
    3179,746,4427,6686,8886,54061,53910,58001,59774,62956,65378,67301,
    78401,80763,82396,84143,86228,87073,86670,85927,85696,
    102098,100453,95947,97165,104732,49669,50583,50335,47908,54879,57632,54872,
    36850,37826,35550,31681,32246,30343,29655,34088,36962,
    21421,20889,20205,20455,20648,25428,26451,
    91262,91971,92420,93194,92791,97649,97278,98036,95501,93747,
    113963,113881,1067,677,60718,62434,61084,59747,
}
cache = Path("artifacts/catalog/hygdata_v40.csv.gz")
cache.parent.mkdir(parents=True, exist_ok=True)
if not cache.exists():
    urllib.request.urlretrieve(URL, cache)
raw = cache.read_bytes()
rows = []
for r in csv.DictReader(io.StringIO(gzip.decompress(raw).decode("utf-8"))):
    if r["hip"] and int(r["hip"]) in HIPS:
        rows.append([int(r["hip"]), round(float(r["ra"]) * 15, 6),
                     round(float(r["dec"]), 6), float(r["mag"]), r["proper"] or r["bf"].strip()])
assert {r[0] for r in rows} == HIPS, HIPS - {r[0] for r in rows}
out = Path("src/motion/data")
out.mkdir(exist_ok=True)
header = """// HYG v4.0 subset: David Nash / Astronexus, CC BY-SA 4.0.
// Data only; original graph definitions and engine code are separately licensed.
// Modified: selected 74 HIP stars, RA hours -> degrees, rounded to 6 decimals.
// See assets/data/HYG-NOTICE.md. Do not remove attribution.
export const hygStars: readonly (readonly [number, number, number, number, string])[] = """
text = header.replace("74 HIP", f"{len(rows)} HIP") + json.dumps(rows, ensure_ascii=False, indent=2) + "\n"
(out / "hygStars.ts").write_text(text, encoding="utf-8")
Path("assets/data").mkdir(exist_ok=True)
Path("assets/data/hyg-provenance.json").write_text(json.dumps({
    "name": "HYG v4.0 selected star data", "author": "David Nash / Astronexus",
    "source": URL, "revision": REV, "sourceSha256": hashlib.sha256(raw).hexdigest(),
    "license": "CC-BY-SA-4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "epoch": "J2000", "fields": ["HIP", "RA degrees", "Dec degrees", "visual magnitude", "catalog name"],
    "modifications": "Subset; RA hours converted to degrees; coordinates rounded to six decimal places.",
    "count": len(rows),
}, indent=2), encoding="utf-8")
print(f"Imported {len(rows)} stars; compressed catalog SHA-256 {hashlib.sha256(raw).hexdigest()}")
