"""Make a local-only matched source-PTS frame viewer from captured WebGL images."""
import argparse
import json
from pathlib import Path
from cartography_review import STYLES

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--out", type=Path, default=Path("artifacts/live-repair/review.html"))
args = ap.parse_args()
times = [150,350,650,1050,1650,2400,2800,3050,3300,3700,4400,7000,10500]
html = """<!doctype html><meta charset="utf-8"><title>Eonara live timing repair — local frame review</title>
<style>body{background:#101318;color:#edf0f5;font:16px system-ui;margin:28px}
select,input,button{font:inherit;padding:8px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
img{width:100%}h2{font-size:16px}p{max-width:1000px;color:#b7c2cf}a{color:#a4cfff}</style>
<h1>Eonara — live timing repair</h1>
<p>Matched actual WebGL frame samples at source media timestamps. Original lyrics only.
Left: e8fd12c line-only defect. Middle: repaired line-only, estimation disabled.
Right: repaired estimated words. This sampled frame viewer is not a native/Spotify sync or render-FPS test.</p>
<label>Style <select id="style"></select></label>
<label>Source time <input id="time" type="range" min="0" max="12" value="4"></label><output id="stamp"></output>
<main><section><h2>Before — line-only</h2><img id="before"></section>
<section><h2>After — line-only</h2><img id="line"></section>
<section><h2>After — estimated words (approximate)</h2><img id="estimated"></section></main>
<p>All six timing/parser classes, Unicode sheets, seek/gap checks: <a href="after/checks.json">headless checks</a>.
Native local-fixture results and captures, if present: <a href="native-final/checks.json">native checks</a>.
No copyrighted provider responses were saved.</p>
<h2>Native original-LRC playback sequences</h2>
<p>Equivalent original synchronized lines (LRC before, TTML after). Before uses the old default; after uses explicitly labeled estimated words.
12Hz app-only PrintWindow samples are not presented FPS or audible synchronization measurements.</p>
<p>Ship: <a href="native-before/ship-native-before.mp4">before</a> / <a href="native-final/ship-native-live.mp4">after</a>.
Fisheye: <a href="native-before/fisheye-native-before.mp4">before</a> / <a href="native-final/fisheye-native-live.mp4">after</a>.
Constellation: <a href="native-before/constellation-native-before.mp4">before</a> / <a href="native-final/constellation-native-live.mp4">after</a>.</p>
<script>
const styles=STYLES,times=TIMES;
const style=document.querySelector('#style'),time=document.querySelector('#time');
for(const name of styles){const o=document.createElement('option');o.value=name;o.textContent=name;style.append(o)}
function draw(){const t=times[+time.value],s=style.value;
document.querySelector('#stamp').textContent=t+' ms';
document.querySelector('#before').src=`before/${s}-line-${t}.jpg`;
document.querySelector('#line').src=`after/${s}-line-${t}.jpg`;
document.querySelector('#estimated').src=`after/${s}-estimated-${t}.jpg`;}
style.onchange=time.oninput=draw;draw();
</script>""".replace("STYLES",json.dumps(STYLES)).replace("TIMES",json.dumps(times))
args.out.parent.mkdir(parents=True,exist_ok=True)
args.out.write_text(html,encoding="utf-8")
print(args.out)
