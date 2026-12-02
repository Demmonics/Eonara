"""Pinned, incremental local illustration preparation. No npm packages or full clones.

Run from repository root. --offline reproduces output from the ignored fetch cache.
Only passive SVG geometry/paint is accepted; active/external resources fail closed.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "artifacts/illustration-downloads"
OUT = ROOT / "public/illustrations"
META = ROOT / "src/illustrations"
PINS = json.loads((ROOT / "scripts/illustration_sources.json").read_text())
ALLOWED_TAGS = set("svg g path circle ellipse rect line polyline polygon defs linearGradient radialGradient stop clipPath mask title desc use".split())
ALLOWED_ATTRS = set("id viewBox width height x y x1 y1 x2 y2 cx cy r rx ry fx fy fr d points fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-dasharray opacity transform gradientUnits gradientTransform offset stop-color stop-opacity clip-path clip-rule mask color".split())


def fetch(url, offline=False):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / hashlib.sha256(url.encode()).hexdigest()
    if path.exists():
        return path.read_bytes()
    if offline:
        raise RuntimeError(f"Missing cached source: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "Eonara-local-artwork-preparation/1"})
    data = urllib.request.urlopen(req, timeout=60).read(30_000_001)
    if len(data) > 30_000_000:
        raise ValueError(f"Source exceeds 30 MB bound: {url}")
    path.write_bytes(data)
    return data


def raw(pin, path):
    return f"https://raw.githubusercontent.com/{pin['repo']}/{pin['revision']}/{urllib.parse.quote(path)}"


def sanitize_svg(source):
    if len(source) > 500_000 or re.search(r"<!DOCTYPE|<!ENTITY|<\?xml-stylesheet", source, re.I):
        raise ValueError("Active XML or oversized SVG")
    root = ET.fromstring(source)
    for elem in root.iter():
        tag = elem.tag.split("}")[-1]
        if tag not in ALLOWED_TAGS:
            raise ValueError(f"Disallowed SVG element: {tag}")
        elem.tag = tag
        for key, val in list(elem.attrib.items()):
            if key in ("href", "{http://www.w3.org/1999/xlink}href"):
                if not re.fullmatch(r"#[A-Za-z_][\w:.-]*", val):
                    raise ValueError("SVG href must be a local fragment")
                del elem.attrib[key]
                elem.set("href", val)
                continue
            if key not in ALLOWED_ATTRS:
                if key.startswith("xmlns"):
                    del elem.attrib[key]
                    continue
                raise ValueError(f"Disallowed SVG attribute: {key}")
            if re.search(r"javascript:|data:|https?:|//|expression|@import", val, re.I):
                raise ValueError("External or active SVG paint")
            for target in re.findall(r"url\((.*?)\)", val):
                if not re.fullmatch(r"#[A-Za-z_][\w:.-]*", target.strip("'\" ")):
                    raise ValueError("SVG URL must be a local fragment")
    root.set("xmlns", "http://www.w3.org/2000/svg")
    return ET.tostring(root, encoding="unicode")


def norm(text):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text).casefold()).strip()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--samples", action="store_true", help="Prepare a small artwork inspection sheet before full extraction")
    args = ap.parse_args()
    get = lambda url: fetch(url, args.offline)
    OUT.mkdir(parents=True, exist_ok=True)
    META.mkdir(parents=True, exist_ok=True)
    (OUT / "licenses").mkdir(exist_ok=True)
    sets = {}
    for name in ["noto", "ph"]:
        sets[name] = json.loads(get(raw(PINS["iconify"], f"json/{name}.json")))
    # Noto SVGs, unlike the Noto font files, are explicitly Apache-2.0.
    # New upstream moved SVG licensing to 2D; retain the actual artwork license.
    for name, pin in PINS["collections"].items():
        candidates = [pin["licensePath"]]
        if name == "noto":
            candidates += ["2D/svg/LICENSE", "2D/LICENSE"]
        for path in candidates:
            try:
                data = get(raw(pin, path))
                (OUT / "licenses" / f"{name}.txt").write_bytes(data)
                pin["verifiedLicensePath"] = path
                break
            except Exception:
                if path == candidates[-1]:
                    raise
    unicode_license = get(raw(PINS["cldr"], "LICENSE"))
    (OUT / "licenses/unicode.txt").write_bytes(unicode_license)

    concepts = {}
    assets = []
    annotations = {}
    chars = sets["noto"].get("chars", {})
    # Exclude flags, skin/hair/gender variants, arrows, alphanumerics and controls.
    # Facial emotions remain distinct concepts, not color/style variants.
    denied = re.compile(r"skin-tone|^flag-|^regional-|keycap|^button|^input-|^digit|^letter|^squared-|^circled-|^arrow|^clock-|^o-clock|^copyright|^registered|^trade-mark|^japanese-|^flag:|^person:|^woman:|^man:")
    for key, icon in sets["noto"]["icons"].items():
        if icon.get("hidden") or denied.search(key) or len(key) < 3:
            continue
        if any(word in key for word in ["light-skin", "medium-skin", "dark-skin"]):
            continue
        # Gender/relationship compositions are artwork variants, not quota filler.
        if key.startswith(("woman-", "man-", "person-", "women-", "men-", "couple-", "family-")):
            continue
        concepts[key] = {"id": "art_" + key.replace("-", "_"), "label": key.replace("-", " "),
                         "aliases": {"en": [key.replace("-", " ")]}, "assets": {}}
    # Prefer concrete expressive tools/animals/music etc over UI affordances.
    ui_words = re.compile(r"^arrow|^caret|^align|^text-|^list-|^selection|^sidebar|^layout|^bounding|^brackets|^cursor|^dots-|^checks?$|^check-|^sort-|^toggle|^resize|^navigation|^selection|^square-|^circle-|^rectangle|^triangle|^polygon|^parallelogram|^trapezoid|^terminal|^code-|^git-|^option|^command|^control|^shift|^key-return|^paragraph|^superscript|^subscript|^seal-|^number-|^plus|^minus|^equals|^not-|^less-|^greater-|^intersect|^union|^exclude|^subtract|^divide|^asterisk|^percent|^hash|^at$|^link-|^link$|^export|^import")
    ph_names = [k for k, v in sets["ph"]["icons"].items()
                if not v.get("hidden") and not re.search(r"-(fill|duotone|thin|light|bold)$", k) and not ui_words.search(k)]
    # Avoid counting simple/stylistic duplicates as distinct concepts.
    ph_names = [k for k in ph_names if not re.search(r"-(simple|line|offset|logo|slash)$", k)
                and "logo" not in k and not k.endswith(("-angular", "-horizontal", "-vertical"))]
    for key in ph_names:
        if key not in concepts:
            concepts[key] = {"id": "art_" + key.replace("-", "_"), "label": key.replace("-", " "),
                             "aliases": {"en": [key.replace("-", " ")]}, "assets": {}}
    if args.samples:
        keep = {"sun", "sun-with-face", "red-heart", "grinning-face", "church", "dragon",
                "sweat-droplets", "chalkboard", "chalkboard-teacher", "guitar", "boxing-glove", "cat", "bicycle"}
        concepts = {k: v for k, v in concepts.items() if k in keep}

    def add_svg(key, collection, variant, body, width, height, source, **extra):
        concept = concepts[key]
        svg = sanitize_svg(f'<svg viewBox="0 0 {width} {height}">{body}</svg>')
        asset_id = f"{collection}-{key}-{variant}"
        path = f"{collection}/{key}-{variant}.svg"
        dest = OUT / path
        dest.parent.mkdir(exist_ok=True)
        dest.write_text(svg, encoding="utf-8")
        pin = PINS["collections"][collection]
        item = dict(id=asset_id, conceptId=concept["id"], collection=collection, variant=variant,
                    source=source, revision=PINS["iconify"]["revision"], upstreamLicenseRevision=pin["revision"],
                    license=pin["license"], attribution=pin["author"], attributionRequired=True,
                    path=f"illustrations/{path}", viewBox=[0, 0, width, height],
                    sha256=hashlib.sha256(dest.read_bytes()).hexdigest(), **extra)
        assets.append(item)
        concept["assets"][variant] = asset_id

    for key in concepts:
        for collection, variants in [("noto", [("emoji", "")]), ("ph", [("outline", ""), ("filled", "-fill"), ("duotone", "-duotone")])]:
            data = sets[collection]
            for variant, suffix in variants:
                icon = data["icons"].get(key + suffix)
                if icon and not icon.get("hidden"):
                    add_svg(key, collection, variant, icon["body"], icon.get("width", data.get("width", 16)),
                            icon.get("height", data.get("height", 16)), raw(PINS["iconify"], f"json/{collection}.json") + "#" + key + suffix,
                            iconifyKey=key + suffix)
    # CLDR names and conservative unambiguous keywords, not every generic tag.
    for language in PINS["cldr"]["languages"]:
        data = get(raw(PINS["cldr"], f"common/annotations/{language}.xml")).decode()
        tree = ET.fromstring(data)
        per_char = {}
        for node in tree.findall(".//annotation"):
            cp, text = node.get("cp", "").strip("[]"), (node.text or "")
            per_char.setdefault(cp, []).append((node.get("type") == "tts", text))
        annotations[language] = per_char
    key_to_cp = {name: "".join(chr(int(x, 16)) for x in cp.split("-")) for cp, name in chars.items()}
    keyword_owners = {}
    for key, concept in concepts.items():
        cp = key_to_cp.get(key, "")
        concept["emoji"] = cp
        for language, per_char in annotations.items():
            for tts, text in per_char.get(cp, []):
                for alias in [text] if tts else text.split("|"):
                    alias = norm(alias)
                    if len(alias) < 3 or len(alias) > 64:
                        continue
                    if tts:
                        concept["aliases"].setdefault(language, []).append(alias)
                    else:
                        keyword_owners.setdefault((language, alias), set()).add(key)
    for (language, alias), owners in keyword_owners.items():
        if len(owners) == 1:
            concepts[next(iter(owners))]["aliases"].setdefault(language, []).append(alias)
    # Curated missing classroom/tool/body/phrase associations.
    curated = {
        "chalkboard": ["blackboard", "chalk board", "श्‍यामपट्ट", "ब्लैकबोर्ड", "pizarra", "tafel"],
        "pencil-line": ["chalk", "चॉक", "tiza", "kreide"],
        "plug": ["wire", "wires", "cable", "तार", "alambre"],
        "sweat-droplets": ["sweat", "sweating", "perspiration", "पसीना", "sudor"],
        "boxing-glove": ["fighter", "fight", "fighting", "लड़ाई", "lucha"],
        "church": ["chapel", "cathedral", "गिरजाघर", "iglesia", "église", "kirche"],
        "sun": ["sun", "sunshine", "सूरज", "सूर्य", "sol", "soleil", "sonne", "太陽", "태양", "شمس"],
    }
    for key, aliases in curated.items():
        if key in concepts:
            concepts[key]["aliases"].setdefault("en", []).extend(aliases)

    def tree(pin):
        return json.loads(get(f"https://api.github.com/repos/{pin['repo']}/git/trees/{pin['revision']}?recursive=1"))["tree"]

    # Versioned MIT hand-drawn assets, not animated scripts.
    pin = PINS["collections"]["doodle"]
    doodles = [e["path"] for e in tree(pin) if e["type"] == "blob" and re.fullmatch(r"icons/[^/]+\.svg", e["path"])]
    for path in doodles:
        key = Path(path).stem
        if key not in concepts:
            continue
        source = get(raw(pin, path)).decode()
        source = re.sub(r"<\?xml[^>]*\?>", "", source)
        # Strip non-rendering editor metadata only, never active elements.
        root = ET.fromstring(source)
        width = root.get("viewBox", "0 0 24 24").split()[-2:]
        clean = sanitize_svg(source)
        dest = OUT / "doodle" / f"{key}.svg"
        dest.parent.mkdir(exist_ok=True)
        dest.write_text(clean, encoding="utf-8")
        aid = f"doodle-{key}"
        assets.append(dict(id=aid, conceptId=concepts[key]["id"], collection="doodle", variant="doodle",
            source=raw(pin, path), revision=pin["revision"], license=pin["license"], attribution=pin["author"],
            attributionRequired=True, path=f"illustrations/doodle/{key}.svg", viewBox=[0, 0, *map(float, width)],
            sha256=hashlib.sha256(dest.read_bytes()).hexdigest()))
        concepts[key]["assets"]["doodle"] = aid

    # Bound optional 3D core to 180 relevant matches. Raster downsample strips metadata.
    pin = PINS["collections"]["fluent"]
    fluent = []
    for entry in tree(pin):
        path = entry["path"]
        if entry["type"] != "blob" or not re.search(r"/3D/[^/]+_3d\.png$", path):
            continue
        key = path.split("/")[1].lower().replace(" ", "-")
        if key in concepts:
            fluent.append((key, path))
    important = {"sun", "sun-with-face", "red-heart", "church", "sweat-droplets", "boxing-glove", "guitar", "cat", "dragon", "bicycle", "grinning-face"}
    fluent.sort(key=lambda e: (e[0] not in important, e[0]))
    fluent = fluent[:180] if not args.samples else fluent

    def convert(item):
        key, source_path = item
        data = get(raw(pin, source_path))
        img = Image.open(io.BytesIO(data)).convert("RGBA")
        img.thumbnail((192, 192), Image.Resampling.LANCZOS)
        target = OUT / "fluent" / f"{key}.webp"
        target.parent.mkdir(exist_ok=True)
        img.save(target, "WEBP", quality=88, method=6)
        aid = f"fluent-{key}"
        return key, dict(id=aid, conceptId=concepts[key]["id"], collection="fluent", variant="fluent-3d",
            source=raw(pin, source_path), revision=pin["revision"], license=pin["license"], attribution=pin["author"],
            attributionRequired=True, path=f"illustrations/fluent/{key}.webp", width=img.width, height=img.height,
            modification="Resized to <=192px; converted PNG to WebP; metadata removed",
            sha256=hashlib.sha256(target.read_bytes()).hexdigest())

    with ThreadPoolExecutor(max_workers=6) as pool:
        for key, item in pool.map(convert, fluent):
            assets.append(item)
            concepts[key]["assets"]["fluent-3d"] = item["id"]

    for concept in concepts.values():
        concept["aliases"] = {lang: sorted(set(names)) for lang, names in concept["aliases"].items()}
    concepts = {k: v for k, v in concepts.items() if v["assets"]}
    # Conservative quota: count only Noto non-symbol subjects, not any Phosphor
    # supplements, color/clock/moon/mailbox variants or the original 772 entries.
    categories = sets["noto"].get("categories", {})
    excluded = set(categories.get("Symbols", [])) | set(categories.get("Flags", []))
    groups = {}
    for key, concept in concepts.items():
        concept["categories"] = [name for name, keys in categories.items() if key in keys] or ["Supplementary"]
        if "emoji" not in concept["assets"] or key in excluded:
            continue
        group = key
        if re.search(r"(^|-)moon(-face|-with-face)?$", key):
            group = "moon"
        if re.fullmatch(r"(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)-(oclock|thirty)", key):
            group = "clock"
        group = re.sub(r"^(?:(?:light|dark)-)?(red|orange|yellow|green|blue|purple|brown|black|white|pink|grey)-(?=heart$|book$|apple$)", "", group)
        if group.startswith("kiss-"): group = "kiss"
        if group in ["deaf-man", "deaf-woman", "deaf-person"]: group = "deaf-person"
        if group in ["sun-with-face", "sun"]: group = "sun"
        if group in ["glowing-star", "star"]: group = "star"
        if "mailbox" in group: group = "mailbox"
        if group in ["books", "open-book", "closed-book"]: group = "book"
        if re.search(r"^(left|right)-facing", group): continue
        groups.setdefault(group, []).append(concept["id"])
    coverage = dict(policy="Conservative Noto-only non-symbol subject groups; color/book/clock/moon/mailbox/direction variants collapsed or excluded. Phosphor supplements and original procedural concepts not counted.", groups=groups)
    if not args.samples:
        assert len(groups) >= 1000, len(groups)
        (OUT / "coverage.json").write_text(json.dumps(coverage, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    manifest = dict(schema=1, sources=PINS, concepts=list(concepts.values()), assets=assets)
    sample_dir = ROOT / "artifacts/illustrations"
    sample_dir.mkdir(parents=True, exist_ok=True)
    target = sample_dir / "samples.json" if args.samples else OUT / "manifest.json"
    target.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if not args.samples:
        # Metadata only: no SVG bodies imported into the JS bundle.
        (META / "catalog.json").write_text(json.dumps(list(concepts.values()), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        runtime = [{k: a[k] for k in ["id", "conceptId", "collection", "variant", "path"]} for a in assets]
        (META / "assets.json").write_text(json.dumps(runtime, separators=(",", ":")), encoding="utf-8")
    total = sum((ROOT / "public" / a["path"]).stat().st_size for a in assets)
    compressed = sum(len(gzip.compress((ROOT / "public" / a["path"]).read_bytes(), mtime=0)) for a in assets)
    counts = {c: sum(a["collection"] == c for a in assets) for c in PINS["collections"]}
    summary = dict(catalogEntries=len(concepts), conservativeSubjects=len(groups), assets=counts, bytes=total, gzipBytes=compressed,
        aliases=sum(len(v) for c in concepts.values() for v in c["aliases"].values()),
        uniqueNormalizedAliases=len({norm(a) for c in concepts.values() for values in c["aliases"].values() for a in values}),
        sample=args.samples)
    (sample_dir / "summary.json" if args.samples else OUT / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
