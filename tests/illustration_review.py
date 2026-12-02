"""Serial actual-WebGL illustration acceptance and matched motion (local original lyrics)."""
import argparse
import hashlib
import json
from pathlib import Path
import random
import subprocess
from PIL import Image
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet

STYLES = ["visual", "fisheye-visual", "ship-visual", "codestyle-visual"]
MODES = ["automatic", "fluent-3d", "color-emoji", "doodle", "filled", "outline", "duotone", "procedural"]
REQUIRED = ["Chalk", "Blackboard", "Sun", "Wire", "Sweat", "Fighter", "Church"]


def line(text, start=0, end=3500):
    words = text.split()
    return dict(text=text, startMs=start, endMs=end, words=[
        dict(text=w, startMs=start + (end - start) * i // len(words),
             endMs=start + (end - start) * (i + 1) // len(words)) for i, w in enumerate(words)])


def geometry(inspection):
    return {key: [{k: v for k, v in item.items() if k != "renderOrder"} for item in inspection[key]]
            for key in ["glyphs", "cards"]}


def render(page, t, patch=None):
    return page.evaluate("""async ([t,patch])=>{
      const api=window.__lyricFixture;
      let result=api.renderAt(t,patch);
      for(let attempt=0;attempt<6;attempt++){
        if(api.waitIllustrations) await api.waitIllustrations();
        result=api.renderAt(t);
        const cache=api.illustrationCache?.();
        if(!cache||(!cache.active&&!cache.queued))break;
      }
      return result;
    }""", [t, patch])


def snapshot(page, out, name):
    path = out / f"{name}.jpg"
    path.parent.mkdir(parents=True, exist_ok=True)
    page.locator(".stage").screenshot(path=path, type="jpeg", quality=90, animations="disabled")
    return path


def overlap(a, b):
    return max(0, min(a["nx"]+a["nw"], b["nx"]+b["nw"])-max(a["nx"], b["nx"])) * max(
        0, min(a["ny"]+a["nh"], b["ny"]+b["nh"])-max(a["ny"], b["ny"]))


def detail(path, inspection):
    """Readable contact tile cropped from actual lyric rendering, not an asset gallery."""
    items = inspection["glyphs"] + inspection["icons"]
    with Image.open(path) as im:
        w, h = im.size
        left = max(0, int(min(i["nx"] for i in items) * w) - 30)
        top = max(0, int(min(i["ny"] for i in items) * h) - 30)
        right = min(w, int(max(i["nx"] + i["nw"] for i in items) * w) + 30)
        bottom = min(h, int(max(i["ny"] + i["nh"] for i in items) * h) + 30)
        target = path.with_name("detail-" + path.name)
        im.crop((left, top, right, bottom)).save(target, quality=94)
        return target


def stills(page, args):
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    modes, placements, cases, misses = [], [], [], []
    base = dict(customLines=[line("Sun")], styleId="visual", illustrationMode="automatic",
        ambientIllustrationMode="filled", ambientSilhouettes=True, silhouetteOpacity=70,
        silhouetteSize=130, illustrationPlacement="auto", illustrationSize=100,
        illustrationOpacity=100, illustrationDensity=150, bgTimeMs=0,
        palette=dict(primary="#254873", secondary="#302039", accent="#e6ae78"))
    # Every mode is exercised in every illustrated style, using a subject with
    # actual Fluent/Noto/doodle/outline/fill/duotone variants.
    for style in STYLES:
        for mode in MODES:
            result = render(page, 1200, {**base, "styleId": style, "illustrationMode": mode})
            insp = result["inspection"]
            assert insp["icons"], (style, mode)
            if mode != "procedural":
                assert any("@" in i["id"] for i in insp["icons"]), (style, mode)
            modes.append((f"{style} / {mode}", detail(snapshot(page, out, f"modes/{style}-{mode}"), insp)))
        baseline = render(page, 1200, {**base, "styleId": style, "ambientSilhouettes": False})["inspection"]
        for placement in ["left", "right", "both"]:
            value = render(page, 1200, {"illustrationPlacement": placement})["inspection"]
            assert geometry(value) == geometry(baseline), (style, "text moved", placement)
            assert len(value["icons"]) == (2 if placement == "both" else 1), (style, placement, value["icons"])
            glyph = value["glyphs"][-1]
            for icon in value["icons"]:
                assert overlap(icon, glyph) < .0005, (style, placement, "glyph collision")
            if placement == "left": assert value["icons"][0]["cx"] < glyph["cx"]
            if placement == "right": assert value["icons"][0]["cx"] > glyph["cx"]
            placements.append((f"{style} / {placement}", snapshot(page, out, f"placement/{style}-{placement}")))
        zero = render(page, 1200, {"illustrationOpacity": 0})["inspection"]
        assert not zero["icons"] and geometry(zero) == geometry(baseline), style
        quiet = render(page, 1200, {**base, "styleId": style, "reducedMotion": True})["inspection"]
        quiet2 = render(page, 1250)["inspection"]
        assert quiet["rootRotation"] == [0, 0, 0]
        assert geometry(quiet) == geometry(quiet2), (style, "reduced-motion drift")

    # Independent foreground/ambient art and real opacity/size controls.
    result = render(page, 1200, base)["inspection"]
    assert any("@fluent-sun:" in i["id"] for i in result["icons"])
    assert any("@ph-sun-filled:" in i["id"] for i in result["icons"])
    fore = [i for i in result["icons"] if "@fluent-sun:" in i["id"]]
    ambient = [i for i in result["icons"] if "@ph-sun-filled:" in i["id"]]
    changed = render(page, 1200, {"ambientIllustrationMode": "doodle", "silhouetteOpacity": 120})["inspection"]
    assert [i["id"] for i in changed["icons"] if "@fluent-sun:" in i["id"]] == [i["id"] for i in fore]
    assert any("@doodle-sun:" in i["id"] for i in changed["icons"])
    hidden = render(page, 1200, {"silhouetteOpacity": 0})["inspection"]
    assert len(hidden["icons"]) == len(fore)
    large = render(page, 1200, {"silhouetteOpacity": 70, "silhouetteSize": 170})["inspection"]
    assert max(i["pxHeight"] for i in large["icons"]) > max(i["pxHeight"] for i in ambient)

    # Future phrase ownership, pause, seek and asynchronous track replacement.
    future = [dict(text="and sun", startMs=0, endMs=3500, words=[
        dict(text="and", startMs=0, endMs=600), dict(text="sun", startMs=1000, endMs=3500)])]
    for style in STYLES:
        result = render(page, 200, {**base, "customLines": future, "styleId": style})["inspection"]
        assert not result["icons"], (style, "future illustration")
        shown = render(page, 1400)["inspection"]
        assert shown["icons"], style
        assert render(page, 1400)["inspection"] == shown, (style, "pause")
        render(page, 2500); render(page, 50)
        assert render(page, 1400)["inspection"] == shown, (style, "seek")
    page.evaluate("(p)=>window.__lyricFixture.renderAt(700,p)", {**base, "customLines": [line("Screwdriver")]})
    cleared = render(page, 100, {"customLines": [line("and so here now")]})["inspection"]
    assert not cleared["icons"], "Late asset completion leaked an earlier track"
    held_lines = [line("sun", 0, 800), line("and so here now", 900, 2000)]
    held = render(page, 1500, {**base, "customLines": held_lines})["inspection"]
    assert any("sun" in i["id"] for i in held["icons"]), "ambient motif disappeared on ordinary words"
    cases.append(("Ambient holds through ordinary words", snapshot(page, out, "cases/held")))

    # 100 actual lyric-scene subjects, not an HTML image gallery or alias quota.
    manifest = json.loads(Path("public/illustrations/manifest.json").read_text(encoding="utf-8"))
    asset_to_concept = {a["id"]: a["conceptId"] for a in manifest["assets"]}
    concept_by_id = {c["id"]: c for c in manifest["concepts"]}
    coverage = json.loads(Path("public/illustrations/coverage.json").read_text(encoding="utf-8"))
    subject_group = {cid: group for group, values in coverage["groups"].items() for cid in values}
    ids = [values[0] for values in coverage["groups"].values()]
    random.Random(48271).shuffle(ids)
    expected_required = ["chalk", "art_chalkboard", "art_sun", "wire", "art_sweat_droplets", "art_boxing_glove", "art_church"]
    subjects = list(zip(REQUIRED, expected_required)) + [(concept_by_id[c]["label"], c) for c in ids]
    used, concepts, subject_records, mismatches = set(), [], [], []
    for text, expected in subjects:
        if len(concepts) >= 100: break
        if len(text.split()) > 3: continue
        sample = render(page, 2700, {**base, "customLines": [line(text)], "ambientSilhouettes": False,
            "illustrationMode": "automatic", "illustrationPlacement": "auto", "reducedMotion": False})["inspection"]
        icons = sample["icons"]
        key = ""
        for icon in icons:
            if "@" in icon["id"]:
                key = asset_to_concept.get(icon["id"].split("@")[1].split(":")[0], "")
                if key: break
            else: key = icon["id"]
        if not key:
            misses.append(text)
            assert text not in REQUIRED, f"Reported miss still not illustrated: {text}"
            continue
        actual_group = subject_group.get(key, key)
        expected_group = subject_group.get(expected, expected)
        if actual_group != expected_group:
            mismatches.append(dict(text=text, expected=expected, actual=key))
            assert text not in REQUIRED, mismatches[-1]
            continue
        if actual_group in used: continue
        used.add(actual_group)
        path = snapshot(page, out, f"concepts/{len(concepts):03d}")
        concepts.append((text, detail(path, sample)))
        subject_records.append(dict(text=text, concept=key, iconIds=[i["id"] for i in icons]))
    assert len(concepts) == 100, len(concepts)
    make_contact_sheet(concepts, out / "100-concepts.jpg", cols=10, tile_w=280)
    make_contact_sheet(modes, out / "modes.jpg", cols=8, tile_w=300)
    make_contact_sheet(placements, out / "placements.jpg", cols=3, tile_w=340)
    make_contact_sheet(cases, out / "cases.jpg", cols=2, tile_w=500)
    cpu = page.evaluate("window.__lyricFixture.illustrationCache()")
    gpu = page.evaluate("window.__lyricFixture.illustrationGpu()")
    assert cpu["decoded"] <= 64 and cpu["queued"] <= 12 and cpu["active"] <= 4
    assert gpu["iconTextures"] <= gpu["iconTextureLimit"] == 128
    before = cpu["loads"]
    for _ in range(15): render(page, 2700)
    assert page.evaluate("window.__lyricFixture.illustrationCache().loads") == before, "Per-frame asset decoding"
    report = dict(subjects=subject_records, semanticMisses=misses, semanticMismatches=mismatches, cpuCache=cpu, gpuCache=gpu,
        modes=len(modes), placements=len(placements), futurePauseSeekTrackChecks="passed",
        scope="Serial headless Edge WebGL and local artwork; not native playback/performance qualification.")
    (out / "checks.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"PASS 100 rendered subjects, {len(modes)} modes, {len(placements)} placements; {len(misses)} candidate misses", flush=True)


def media_time(seconds):
    # Matching explicit transport changes: forward play, pause, multilingual,
    # long-phrase forward seek, backward seek, then instrumental idle.
    if seconds < 6: return seconds * 1000
    if seconds < 7: return 6000
    if seconds < 9: return 7900 + (seconds - 7) * 1000
    if seconds < 10: return 11500 + (seconds - 9) * 1000
    if seconds < 11: return 1400 + (seconds - 10) * 1000
    return 16500 + (seconds - 11) * 300


def motion(page, args):
    spec = page.evaluate("()=>window.__lyricFixture.specs().find(s=>s.id==='semantic-stress')")
    assert spec
    # Recover exact authored lines from the committed current fixture via the
    # dev module only once; baseline receives identical data through fixture IPC.
    lines = page.evaluate("async()=> (await import('/src/fixture.ts')).fixtureSpecs['semantic-stress'].lines")
    for version, url in [("before", args.before), ("after", args.url)]:
        if not url: continue
        page.goto(build_fixture_url(url))
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        for style in STYLES:
            folder = args.out / "motion" / version / style
            folder.mkdir(parents=True, exist_ok=True)
            samples, sheet = [], []
            for i in range(round(args.seconds * args.fps)):
                t = media_time(i / args.fps)
                patch = dict(styleId=style, customLines=lines, durationMs=18500, stageOnly=True, bgTimeMs=0,
                    illustrationMode="color-emoji" if version == "before" else "automatic",
                    ambientIllustrationMode="filled", ambientSilhouettes=True, silhouetteOpacity=70, silhouetteSize=130,
                    illustrationPlacement="auto", illustrationSize=100, illustrationOpacity=100, illustrationDensity=150,
                    reducedMotion=False, palette=dict(primary="#254873", secondary="#302039", accent="#e6ae78")) if i == 0 else None
                result = render(page, t, patch)
                image = snapshot(page, args.out, f"motion/{version}/{style}/{i:04d}")
                samples.append(dict(frame=i, mediaTimeMs=t, inspection=result["inspection"]))
                if i % max(1, args.fps // 2) == 0: sheet.append((f"{version}/{style} / {t:.0f} ms", image))
            (folder / "samples.json").write_text(json.dumps(samples), encoding="utf-8")
            make_contact_sheet(sheet, folder.parent / f"{style}.jpg", cols=4, tile_w=320)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps),
                "-i", str(folder / "%04d.jpg"), "-c:v", "libx264", "-threads", "2",
                "-pix_fmt", "yuv420p", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-movflags", "+faststart",
                str(folder.parent / f"{style}.mp4")], check=True)
        print(f"Captured {version}: {len(STYLES)} matched actual-WebGL motion clips", flush=True)
    provenance = dict(revision=subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
        before="c0ff49a", seconds=args.seconds, fps=args.fps, transport="media_time() explicit pause and seeks",
        sources={str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in Path("src/motion").glob("*.ts")},
        scope="Original fixture clips. Before is immutable recovered Visual-family source, after is current source. Not native FPS.")
    (args.out / "motion/manifest.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1465/")
    ap.add_argument("--before", default="http://127.0.0.1:1468/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/illustration-review"))
    ap.add_argument("--motion", action="store_true")
    ap.add_argument("--seconds", type=float, default=12)
    ap.add_argument("--fps", type=int, default=20)
    args = ap.parse_args()
    allowed = {urlsplit(u).netloc for u in [args.url, args.before] if u}
    assert all(urlsplit(u).hostname in ("127.0.0.1", "localhost") for u in [args.url, args.before] if u)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1182, "height": 741}, device_scale_factor=1)
        page.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc in allowed else r.abort())
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(build_fixture_url(args.url))
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        assert page.evaluate('document.fonts.check(\'16px "Inter Variable"\')'), "Selected lyric font did not load"
        if args.motion: motion(page, args)
        else: stills(page, args)
        browser.close()
    assert not errors, errors


if __name__ == "__main__":
    main()
