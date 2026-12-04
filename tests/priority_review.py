"""Build a private three-way reference/before/after player and FFmpeg frame strips.
No network, desktop input or proprietary media in source control.
"""
import argparse
import json
import subprocess
from pathlib import Path
from visual_fixtures import make_contact_sheet

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--hero", type=Path, required=True)
ap.add_argument("--reference", type=Path, required=True)
ap.add_argument("--out", type=Path, default=Path("artifacts/priority-motion"))
args = ap.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
frames = args.out / "hero-ffmpeg"
frames.mkdir(exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(args.hero),
                "-vf", "fps=30,scale=1024:-2", "-threads", "2", "-q:v", "3",
                str(frames / "%04d.jpg")], check=True)
for name, start, end in [("first-map", 0, 1.7), ("blue-arrival", 5.45, 6.15),
                         ("group-displacement", 7, 7.6), ("radar-map", 9, 9.97)]:
    entries = [(f"{(i-1)/30:.3f}s", p) for i, p in enumerate(sorted(frames.glob("*.jpg")), 1)
               if start <= (i-1)/30 <= end]
    make_contact_sheet(entries, frames / f"{name}.jpg", cols=5, tile_w=410)
references = {
    "message-thread": args.hero.resolve().as_uri(),
    "map-journey": args.hero.resolve().as_uri(),
    "constellation": (args.reference / "windows-constellation.mp4").resolve().as_uri(),
    "web": (args.reference / "windows-web.mp4").resolve().as_uri(),
}
html = r"""<!doctype html><meta charset="utf-8"><title>Private motion comparison</title>
<style>body{background:#11151c;color:#e9eef7;font:15px system-ui;margin:24px}
button,select,input{font:inherit;margin:5px;padding:7px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
video{width:100%;aspect-ratio:1182/741;object-fit:contain;background:#000}h2{font-size:17px}p{max-width:1100px;color:#bcc6d6}
pre{white-space:pre-wrap}a{color:#a8ceff}</style>
<h1>Reference / Eonara before / candidate</h1>
<p>Local-only reference footage. Eonara is deterministic headless WebGL, not native playback.
Same Eonara viewport (1182 × 741), source reference retains its own framing.
Event offsets align comparable entrances, not identical text or audio. Map reference is an attachment, not standalone Map Journey.</p>
<label>Style <select id="style"><option>message-thread</option><option>map-journey</option><option>constellation</option><option>web</option></select></label>
<label>Speed <select id="rate"><option value="1">1×</option><option value=".5">½×</option><option value=".25">¼×</option></select></label>
<button id="attachment">Compare radar attachment</button>
<button id="play">Play all</button><button id="pause">Pause</button>
<button id="back">− 1/60 s</button><button id="next">+ 1/60 s</button>
<label>Event-relative seconds <input id="time" type="range" min="-.15" max="2.5" step=".016667" value="0"></label><output id="stamp"></output>
<main><section><h2>Verci reference</h2><video id="reference" muted controls></video>
<label>Reference onset <input id="refOffset" type="number" step=".01"></label></section>
<section><h2>Before — 15e3c5b</h2><video id="before" muted controls></video></section>
<section><h2>After — candidate (not parity-qualified)</h2><video id="after" muted controls></video>
<label>Eonara onset <input id="appOffset" type="number" step=".01"></label></section></main>
<p><a href="reference/dynamics.json">Card tracks / held-out candidate fits</a> ·
<a href="reference/measurements.json">PTS / formation tracks</a> ·
<a href="rendered-measurements.json">Before/after projected poses and velocity</a> ·
<a href="hero-ffmpeg/blue-arrival.jpg">Dense blue arrival</a> ·
<a href="hero-ffmpeg/radar-map.jpg">Dense radar insertion</a> ·
<a href="hero-ffmpeg/group-displacement.jpg">Grouped history</a></p>
<h2>Review limits and remaining differences</h2><p>Original fictional map is denser and more architectural than the reference.
Reference lettering is larger relative to the card in several phases; comparison lyrics and pacing differ.
History can still settle faster than the measured hero event; width birth is more restrained.
Constellation families are independent, not recovered vendor templates. Web hub silhouette differs.
Silhouette fits include blur/tail deformation and are not unique renderer equations.
Use frame steps to assess blur, text clarity and history continuity; tests alone do not qualify visual success.</p>
<script>
const refs=REFERENCES, $=s=>document.querySelector(s), videos=[$('#reference'),$('#before'),$('#after')];
const phases={'message-thread':[5.53,3.25],'map-journey':[9.10,13.60],constellation:[1.40,6.50],web:[1.40,3.25]};
function seek(){videos.forEach((v,i)=>v.currentTime=Math.max(0,+$('#time').value+ +(i?$('#appOffset'):$('#refOffset')).value));$('#stamp').textContent=(+$('#time').value).toFixed(3)}
function load(){videos.forEach(v=>v.pause());const s=$('#style').value;
 videos[0].src=refs[s];videos[1].src=`before/${s}.mp4`;videos[2].src=`after/${s}.mp4`;
 $('#refOffset').value=phases[s][0];$('#appOffset').value=phases[s][1];
 videos.forEach(v=>v.addEventListener('loadedmetadata',seek,{once:true}));seek()}
$('#style').onchange=load;$('#time').oninput=seek;$('#refOffset').onchange=$('#appOffset').onchange=seek;
$('#attachment').onclick=()=>{$('#style').value='message-thread';load();$('#refOffset').value=9.10;$('#appOffset').value=13.60;$('#time').value=0;seek()};
$('#rate').onchange=()=>videos.forEach(v=>v.playbackRate=+$('#rate').value);
$('#play').onclick=()=>{videos.forEach(v=>{v.playbackRate=+$('#rate').value;v.play().catch(console.error)})};
$('#pause').onclick=()=>videos.forEach(v=>v.pause());
function step(d){videos.forEach(v=>v.pause());$('#time').value=+$('#time').value+d/60;seek()}
$('#back').onclick=()=>step(-1);$('#next').onclick=()=>step(1);load();
</script>"""
(args.out / "review.html").write_text(html.replace("REFERENCES", json.dumps(references)), encoding="utf-8")
print(args.out / "review.html")
