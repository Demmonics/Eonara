"""Local deterministic WebGL Echoes review. Synthetic authored lyrics only.

Browser fixtures are not native media synchronization or a performance test.
Private visual references are deliberately neither inputs nor outputs.
"""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet


def line(text, start, step=180, end=None):
    words = text.split()
    return dict(text=text, startMs=start, endMs=end or start+step*len(words)+300,
                words=[dict(text=w, startMs=start+i*step, endMs=start+(i+1)*step-10)
                       for i, w in enumerate(words)])


LINES = [
    line("Keep a little room for wonder", 100, 200),
    line("We make the quiet brighter", 1800, 200),
    line("A small reply can change the night", 3300, 170, 4900),
    line("Follow the river road to the harbor", 5000, 200, 7600),
]
PATCH = dict(styleId="message-thread", customLines=LINES, durationMs=8000,
             stageOnly=True, dpr=1, grain=0, bgTimeMs=0, matchArt=False,
             intensity=100, speed=100, size=100, reducedMotion=False,
             palette=dict(primary="#315a9c", secondary="#795b98", accent="#a6c8f8"))


def render(page, t, patch=None):
    return page.evaluate("([t,p])=>window.__lyricFixture.renderAt(t,p)", [t, patch])


def encode(folder, fps, rate=1):
    target = folder.parent / f"{folder.name}-{'normal' if rate == 1 else 'quarter'}.mp4"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-framerate", str(fps), "-i", str(folder / "%04d.jpg"),
                    "-vf", f"setpts=PTS/{rate},pad=ceil(iw/2)*2:ceil(ih/2)*2",
                    "-c:v", "libx264", "-threads", "2", "-preset", "veryfast",
                    "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(target)], check=True)


def write_viewer(out):
    """Ignored local evidence viewer; references no supplied/private footage."""
    steps = json.loads((out/"steps.json").read_text(encoding="utf-8"))
    movie_path = out/"after"/"samples.json"
    movie = json.loads(movie_path.read_text(encoding="utf-8")) if movie_path.exists() else []
    payload = json.dumps(dict(steps=steps, movie=movie)).replace("<", "\\u003c")
    html = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Eonara — Echoes motion review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#10131b;color:#e7ebf2;font:15px/1.55 system-ui,sans-serif}
main{max-width:1440px;margin:auto;padding:24px}h1{margin:0;font-size:32px}p{color:#b9c5d8;max-width:100ch}
section{margin:28px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}
figure{margin:0;min-width:0}figcaption{padding:8px 0}img,video{display:block;width:100%;background:#080b11}
button,select{padding:9px 12px;border:1px solid #53617b;border-radius:5px;background:#202a3b;color:inherit;font:inherit}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #9cccff}
.tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0}
input[type=range]{width:min(100%,650px)}pre{white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace;max-height:450px;overflow:auto;background:#182030;padding:16px}
.crop{overflow:hidden}.crop.zoom img{transform:scale(1.85);transform-origin:50% 44%}
@media(max-width:750px){.pair{grid-template-columns:1fr}main{padding:16px}}
</style><main><h1>Echoes — synchronized elastic motion</h1>
<p>Matched authored synthetic lyrics, fixed palette and viewport. Left: exact pre-edit frontend.
Right: refined renderer. Headless WebGL evidence, not native playback or audio synchronization.
No private reference assets are included.</p>
<section><h2>Motion at 1× and ¼×</h2><div class="tools">
<button id="play">Play both</button><button id="pause">Pause both</button><button id="reset">Restart</button>
<label>Playback rate <select id="rate"><option value="1">1×</option><option value=".25">¼×</option></select></label>
<a href="before-quarter.mp4">Before ¼× file</a><a href="after-quarter.mp4">After ¼× file</a></div>
<div class="pair"><figure><figcaption>Before</figcaption><video muted playsinline controls preload="metadata" src="before-normal.mp4"></video></figure>
<figure><figcaption>After</figcaption><video muted playsinline controls preload="metadata" src="after-normal.mp4"></video></figure></div></section>
<section><h2>Frame step and event telemetry</h2>
<div class="tools"><button id="prev">−1 frame</button><button id="next">+1 frame</button>
<label>60 Hz sample <input id="frame" type="range" min="0" value="0"></label>
<label><input id="zoom" type="checkbox"> Close-up</label><output id="time"></output></div>
<div class="tools" id="events"></div><div class="pair">
<figure><figcaption>Before</figcaption><div class="crop"><img id="before" alt="Before frame"></div></figure>
<figure><figcaption>After</figcaption><div class="crop"><img id="after" alt="After frame"></div></figure></div>
<p>B = cue birth; W = word presentation onset; F = final word / outline onset.
Velocities are scene pixels per media millisecond; directional blur is the capped shutter vector in scene pixels.
Word yEm is baseline-relative. Full projected glyph/card bounds are in the sample inspection JSON.</p>
<pre id="telemetry"></pre><details><summary>Projected contour and glyph bounds</summary><pre id="bounds"></pre></details></section>
<p><a href="steps.json">Exact landmark samples</a> · <a href="after/samples.json">All after samples</a> ·
<a href="manifest.json">Capture provenance</a> · <a href="control-samples.json">Renderer control samples</a></p></main>
<script>const data=__PAYLOAD__,q=s=>document.querySelector(s),videos=[...document.querySelectorAll('video')];
q('#play').onclick=()=>Promise.all(videos.map(v=>v.play()));
q('#pause').onclick=()=>videos.forEach(v=>v.pause());
q('#reset').onclick=()=>videos.forEach(v=>v.currentTime=0);
q('#rate').onchange=e=>videos.forEach(v=>v.playbackRate=Number(e.target.value));
const slider=q('#frame');slider.max=Math.max(0,data.movie.length-1);
function details(sample){q('#time').textContent=`Media ${sample.timeMs.toFixed(3)} ms`;
q('#telemetry').textContent=JSON.stringify(sample.echoesTelemetry,null,2);
q('#bounds').textContent=JSON.stringify(sample.inspection,null,2)}
function show(n){n=Math.max(0,Math.min(data.movie.length-1,n));slider.value=n;
for(const k of ['before','after'])q('#'+k).src=k+'/'+String(n).padStart(4,'0')+'.jpg';
if(data.movie[n])details(data.movie[n])}
slider.oninput=()=>show(Number(slider.value));
q('#prev').onclick=()=>show(Number(slider.value)-1);q('#next').onclick=()=>show(Number(slider.value)+1);
q('#zoom').onchange=e=>document.querySelectorAll('.crop').forEach(c=>c.classList.toggle('zoom',e.target.checked));
for(const [label,t] of [['Before B',1799],['B + W₀',1800],['Growth',1865],['Bubble peak',1915],
['Bubble settled',2140],['W₂ peak',2295],['Before F',2599],['F + outline',2600],
['Final word peak',2695],['Echo expansion',3100],['Echo zero',3350],['Map birth',5000]]){
const b=document.createElement('button');b.textContent=label;b.onclick=()=>{
for(const k of ['before','after'])q('#'+k).src=k+'-'+t+'.png';
details(data.steps.after.find(s=>s.timeMs===t))};q('#events').append(b)}show(0);
</script></html>"""
    (out/"review.html").write_text(html.replace("__PAYLOAD__", payload), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1478")
    ap.add_argument("--out", type=Path, default=Path("artifacts/echoes-elastic/review"))
    ap.add_argument("--capture", action="store_true")
    ap.add_argument("--viewer-only", action="store_true")
    args = ap.parse_args()
    assert urlsplit(args.url).hostname in ("localhost", "127.0.0.1")
    args.out.mkdir(parents=True, exist_ok=True)
    if args.viewer_only:
        write_viewer(args.out)
        return
    errors, results = [], {}
    times = [1799, 1800, 1817, 1833, 1865, 1910, 1915, 2140, 2200, 2295, 2420,
             2599, 2600, 2617, 2695, 2850, 3100, 3350, 3300, 3410, 5000, 5110, 5600, 6600]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for name, prefix in [("before", "/__echoes_before/"), ("after", "/")]:
            context = browser.new_context(viewport=dict(width=1182, height=741), device_scale_factor=1)
            context.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(args.url).netloc else r.abort())
            page = context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(build_fixture_url(args.url.rstrip("/") + prefix), wait_until="domcontentloaded", timeout=60000)
            page.wait_for_function("()=>!!window.__lyricFixture", timeout=60000)
            page.evaluate("()=>window.__lyricFixture.waitFonts()")
            render(page, 0, PATCH)
            sheet, samples = [], []
            for t in times:
                sample = render(page, t)
                page.evaluate("()=>new Promise(requestAnimationFrame)")
                path = args.out / f"{name}-{t}.png"
                page.locator(".stage").screenshot(path=path, animations="disabled")
                im = Image.open(path)
                im.crop((290, 120, 900, 560)).resize((915, 660)).save(args.out / f"{name}-{t}-close.png")
                sheet.append((f"{name} {t}ms", args.out / f"{name}-{t}-close.png"))
                samples.append(sample)
            make_contact_sheet(sheet, args.out / f"{name}-steps.jpg", cols=4, tile_w=450)
            results[name] = samples
            if name == "after":
                trace = {s["timeMs"]: {c["cueId"]: c for c in s["echoesTelemetry"]} for s in samples}
                b = trace[1800]["c1"]
                assert b["birthMs"] == b["words"][0]["onsetMs"] == 1800
                assert abs(b["bubbleScale"]-.24) < 1e-8 and b["words"][0]["scale"] == .28, b
                assert trace[1915]["c1"]["bubbleScale"] > 1
                assert trace[2140]["c1"]["bubbleScale"] == 1
                assert trace[2295]["c1"]["words"][2]["scale"] > 1
                assert trace[2420]["c1"]["words"][2]["scale"] == 1
                assert trace[2599]["c1"]["outlineOpacity"] == 0
                assert trace[2600]["c1"]["outlineOpacity"] > 0
                assert trace[2600]["c1"]["finalMs"] == trace[2600]["c1"]["words"][-1]["onsetMs"]
                assert trace[3350]["c1"]["outlineOpacity"] == 0
                assert any(abs(v) > 0 for v in trace[1865]["c0"]["directionalBlur"])
                assert all(v == 0 for v in trace[3100]["c1"]["directionalBlur"])
                # Pause/reverse-seek reconstructs exact geometry/telemetry.
                frozen = render(page, 2295)
                render(page, 5500); render(page, 1810)
                repeated = render(page, 2295)
                assert repeated["echoesTelemetry"] == frozen["echoesTelemetry"]
                assert repeated["inspection"]["glyphs"] == frozen["inspection"]["glyphs"]
                reduced = render(page, 1910, dict(reducedMotion=True))
                assert all(c["bubbleScale"] == 1 and c["rotation"] == 0 and c["outlineOpacity"] == 0
                           and all(v == 0 for v in c["directionalBlur"]) for c in reduced["echoesTelemetry"])
                render(page, 0, PATCH | dict(reducedMotion=False))
                # Independent controls must alter actual render at a fixed time.
                control_samples = {}
                for key, value, t in [
                    ("entryScaleFrom", .65, 1800), ("entryPeakScale", 1.15, 1910),
                    ("entryGrowthMs", 180, 1865), ("entryDamping", 3, 2000),
                    ("entryOffsetX", 35, 1833), ("entryOffsetY", 45, 1833),
                    ("wordPeakScale", 1.18, 2295), ("wordInitialOpacity", .8, 2200),
                    ("wordSharpening", .5, 2230), ("wordEasing", 2.5, 2230),
                    ("incomingBlurGain", 0, 1865), ("historyBlurGain", 0, 1865),
                    ("blurVelocitySensitivity", 2.5, 1865), ("outlineStrokePx", 2.9, 2695),
                    ("outlineFadePower", .5, 2850),
                ]:
                    normal = render(page, t, dict(echoes={}))
                    altered = render(page, t, dict(echoes={key: value}))
                    # Stroke is shader-only; inspected bounds deliberately don't fake it.
                    if key == "outlineStrokePx":
                        render(page, t, dict(echoes={}))
                        a = page.locator(".stage").screenshot()
                        render(page, t, dict(echoes={key: value}))
                        b_pixels = page.locator(".stage").screenshot()
                        assert a != b_pixels
                    else:
                        assert altered["echoesTelemetry"] != normal["echoesTelemetry"], key
                    control_samples[key] = altered["echoesTelemetry"]
                (args.out/"control-samples.json").write_text(json.dumps(control_samples), encoding="utf-8")
                render(page, 0, PATCH | dict(echoes={}))
            if args.capture:
                folder = args.out/name
                folder.mkdir(exist_ok=True)
                movie_samples = []
                for i in range(198):
                    t = 1650+i*1000/60
                    movie_samples.append(render(page, t))
                    page.locator(".stage").screenshot(path=folder/f"{i:04d}.jpg", type="jpeg", quality=92, animations="disabled")
                (folder/"samples.json").write_text(json.dumps(movie_samples), encoding="utf-8")
            context.close()
        browser.close()
    assert not errors, errors
    (args.out/"steps.json").write_text(json.dumps(results), encoding="utf-8")
    if args.capture:
        for name in ("before","after"):
            encode(args.out/name,60)
            encode(args.out/name,60,.25)
    manifest = dict(revision=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),
                    baselineRevision="c2fd2fd",
                    baselineBundles={p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                                     for p in Path("artifacts/echoes-elastic/before/assets").glob("index-*.js")},
                    builtCandidateBundles={p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                                           for p in Path("dist/assets").glob("index-*.js")},
                    fixture=PATCH, captures=args.capture, fps=60, framesPerClip=198 if args.capture else 0,
                    limitations="Headless WebGL; not native playback, audio synchronization or FPS qualification")
    (args.out/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    write_viewer(args.out)
    print("Echoes birth/final coupling, scale peaks, exact expiry, seek/reduced motion and connected controls PASS")


if __name__ == "__main__":
    main()
