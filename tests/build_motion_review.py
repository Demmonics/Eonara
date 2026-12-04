"""Build an offline review page; references remain local and are never copied."""
import argparse
import json
from pathlib import Path
from visual_fixtures import ALL_STYLES


HTML = r"""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Eonara — Motion review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f7f7f8;color:#141414;font:15px/1.5 "Helvetica Neue",Arial,sans-serif}
main{max-width:1800px;margin:auto;padding:32px}header{border-bottom:1px solid #aaa;padding-bottom:24px;display:flex;justify-content:space-between;gap:24px}
h1{font-size:clamp(28px,4vw,56px);font-weight:500;letter-spacing:-.04em;margin:0}h2{font-size:20px;font-weight:500}
p{max-width:85ch}a{color:#002fa7}label{display:flex;gap:8px;align-items:center}select,button,input{font:inherit}
button,select,input[type=number]{border:1px solid #888;background:white;padding:8px 12px;border-radius:0}
button{cursor:pointer}button:hover{background:#e9e9ed}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #002fa7;outline-offset:3px}
.controls{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:20px 0;border-bottom:1px solid #aaa}
.controls input[type=range]{flex:1;min-width:180px;accent-color:#002fa7}output{font-variant-numeric:tabular-nums;min-width:75px}
.players{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.players article{min-width:0}
video{width:100%;aspect-ratio:1182/741;background:#000;object-fit:contain;display:block}
.missing{background:#e5e5e8;aspect-ratio:1182/741;display:grid;place-items:center;padding:30px}
.source{font-size:12px;overflow-wrap:anywhere;color:#555}.offset input{width:100px}.offset{margin:12px 0}
.sheets{display:grid;grid-template-columns:1fr 1fr;gap:20px}.sheets img{width:100%;display:block}
summary{cursor:pointer;padding:16px 0;border-top:1px solid #aaa}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
td,th{text-align:left;padding:8px;border-bottom:1px solid #ccc}footer{margin-top:36px;border-top:1px solid #aaa;padding-top:12px}
@media(max-width:900px){main{padding:16px}.players,.sheets{grid-template-columns:1fr}header{display:block}}
</style><main>
<header><div><h1>Eonara / Motion review</h1><p>Compare movement, then inspect the frame.</p></div>
<label>Style <select id="style"></select></label></header>
<p id="notes"></p>
<div class="controls"><button id="play">Play together</button><button id="prev">Previous frame</button><button id="next">Next frame</button>
<label>Before source <select id="baseline"><option value="before">Recovered motion branch</option><option value="original">Original native LyricMotion</option></select></label>
<label>Speed <select id="speed"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1" selected>1×</option></select></label>
<label>Time <input id="scrub" type="range" min="0" max="8" step=".0333333333" value="0"></label><output id="clock">0.000 s</output>
</div>
<div class="players">
<article><h2>Reference</h2><div id="ref"></div><p class="source" id="refsource"></p><label class="offset">Reference offset (s)<input id="refOffset" type="number" value="0" step=".05"></label></article>
<article><h2>Before</h2><div id="old"></div><p class="source" id="oldsource"></p><label class="offset">Before offset (s)<input id="oldOffset" type="number" value="0" step=".05"></label></article>
<article><h2>Current Eonara candidate</h2><div id="now"></div><p class="source" id="nowsource"></p></article>
</div>
<p>Reference and original native footage use different text, crops and capture clocks. Offsets align observable phases, not audio. Recovered/current captures use the same demo, 1182 × 741 viewport, DPR 1 and 30 samples/s. Current backgrounds include the recovered visual branch; compare motion geometry separately from colour. Current frames use quality-92 JPEG before video encoding; these are motion reviews, not lossless pixel comparisons or native FPS measurements.</p>
<details open><summary>Sequential frames</summary><div class="sheets" id="sheets"></div></details>
<details><summary>Measured current-frame geometry</summary><p>Projected ink bounds, normalized to stage dimensions. Bounding boxes include deformation; they are not pixel-segmented glyph outlines.</p><table><thead><tr><th>Capture</th><th>Text</th><th>Centre x / y</th><th>Width / height</th><th>Opacity</th></tr></thead><tbody id="geometry"></tbody></table></details>
<footer>Local review only. Proprietary references are linked from local research folders and excluded from Git. <a id="hero">Supplied hero video</a> · <a id="report">Earlier reference analysis</a></footer>
</main><script>
const data=__DATA__;const $=id=>document.getElementById(id);let videos=[],playing=false,selected;
for(const row of data.styles){const o=document.createElement('option');o.value=row.id;o.textContent=row.id.replaceAll('-',' ');$('style').append(o)}
$('hero').href=data.hero;$('report').href=data.report;
function pause(){playing=false;videos.forEach(v=>v.el.pause());$('play').textContent='Play together'}
function mount(id,url,offset){
 const box=$(id);box.replaceChildren();if(!url){const p=document.createElement('div');p.className='missing';p.textContent=id==='ref'?'Original interpretation — no verified dedicated reference':'Capture not yet available';box.append(p);return}
 const el=document.createElement('video');el.src=url;el.muted=true;el.controls=true;el.preload='metadata';el.playsInline=true;
 el.addEventListener('error',()=>{const p=document.createElement('p');p.textContent='Local media unavailable: '+url;box.append(p)});
 el.addEventListener('loadedmetadata',()=>seek(Number($('scrub').value)));box.append(el);videos.push({el,offset});
}
function seek(t){t=Math.max(0,Math.min(Number($('scrub').max),t));$('scrub').value=t;$('clock').value=t.toFixed(3)+' s';
 for(const v of videos){const offset=v.offset?Number($(v.offset).value)||0:0;if(Number.isFinite(v.el.duration))v.el.currentTime=Math.max(0,Math.min(v.el.duration-.001,t+offset))}
 geometry(t);
}
function geometry(t){$('geometry').replaceChildren();for(const which of ['before','current']){
 if(which==='before'&&$('baseline').value==='original')continue;
 const frames=selected[which+'Samples'];if(!frames?.length)continue;const frame=frames.reduce((a,b)=>Math.abs(a.timeMs-t*1000)<Math.abs(b.timeMs-t*1000)?a:b);
 for(const g of frame.glyphs){const tr=document.createElement('tr');for(const val of [which,g.text,[g.cx,g.cy].map(n=>n.toFixed(3)).join(' / '),[g.nw,g.nh].map(n=>n.toFixed(3)).join(' / '),g.opacity.toFixed(2)]){const td=document.createElement('td');td.textContent=val;tr.append(td)}$('geometry').append(tr)}
}}
function load(){pause();selected=data.styles.find(s=>s.id===$('style').value);videos=[];mount('ref',selected.reference,'refOffset');
 const source=$('baseline').value;mount('old',selected[source]||selected.original,'oldOffset');mount('now',selected.current);
 $('refsource').textContent=selected.reference?'Local vendor demo; phase/text differ':'Payments, Map Journey and Notifications are original interpretations.';
 $('oldsource').textContent=source==='before'&&selected.before?'537cc36 — recovered native-motion source, browser fixture':'Original v0.3 native demo recording';
 $('nowsource').textContent=selected.provenance||'No current capture';
 $('notes').textContent=selected.notes;$('scrub').max=selected.seconds||8;
 $('sheets').replaceChildren();for(const key of ['beforeSheet','currentSheet'])if(selected[key]){const a=document.createElement('a');a.href=selected[key];const img=document.createElement('img');img.src=selected[key];img.alt=key==='beforeSheet'?'Before sequence':'Current sequence';a.append(img);$('sheets').append(a)}seek(0);
}
$('style').onchange=load;$('baseline').onchange=load;
$('scrub').oninput=()=>{pause();seek(Number($('scrub').value))};
$('refOffset').onchange=$('oldOffset').onchange=()=>seek(Number($('scrub').value));
$('prev').onclick=()=>{pause();seek(Number($('scrub').value)-1/30)};
$('next').onclick=()=>{pause();seek(Number($('scrub').value)+1/30)};
$('speed').onchange=()=>videos.forEach(v=>v.el.playbackRate=Number($('speed').value));
$('play').onclick=async()=>{if(playing){pause();return}playing=true;$('play').textContent='Pause together';for(const v of videos){v.el.playbackRate=Number($('speed').value);try{await v.el.play()}catch{pause()}}};
function tick(){if(playing){const main=videos.find(v=>!v.offset)||videos[0];if(main){const t=main.el.currentTime;$('scrub').value=t;$('clock').value=t.toFixed(3)+' s';geometry(t);if(main.el.ended||t>=Number($('scrub').max))pause()}}requestAnimationFrame(tick)}load();tick();
</script></html>"""


def uri(path):
    return path.resolve().as_uri() if path.exists() else None


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--research", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=Path("artifacts/motion-review"))
    args = ap.parse_args()
    rows = []
    for style in ALL_STYLES:
        reference_name = "native-design" if style == "message-thread" else style
        row = {"id": style,
               "reference": uri(args.research / "verci/recordings" / f"windows-{reference_name}.mp4"),
               "original": uri(args.research / "lyricmotion/comparisons/media" / f"lyricmotion-{style}.mp4")}
        for phase in ("before", "current"):
            folder = args.out / phase
            row[phase] = uri(folder / f"{style}.mp4")
            row[phase + "Sheet"] = uri(folder / f"{style}.jpg")
            samples = folder / style / "samples.json"
            if samples.exists():
                raw = json.loads(samples.read_text(encoding="utf-8"))
                row[phase + "Samples"] = [{"timeMs": s["timeMs"], "glyphs": [
                    {"text": g.get("text", ""), "opacity": g["opacity"], **(g.get("inkBox") or g)}
                    for g in s["inspection"]["glyphs"]]} for s in raw]
            manifest = folder / style / "manifest.json"
            if not manifest.exists():
                manifest = folder / "manifest.json"
            if phase == "current" and manifest.exists():
                m = json.loads(manifest.read_text(encoding="utf-8"))
                row["seconds"] = m["seconds"]
                row["provenance"] = m["revision"][:8] + " + recorded motion.patch; headless Edge"
        row["notes"] = {
            "ship": "Shared wall landing and continuous history transforms. Review phrase turnover and readable history, not only the highlighted word.",
            "fisheye": "Taller optical field and stronger focal hierarchy. Check incoming-word legibility, plate deformation and continuous passage at the second onset.",
            "message-thread": "Recovered cinematic map attachments, word entries and curved tails. Refined fixed multiline envelopes, continuous stack reflow, rotational follow-through and retention of partially clipped history.",
        }.get(style, "Recovered integrated style. No new choreography refinement claimed in this pass.")
        rows.append(row)
    data = {"styles": rows,
            "hero": uri(Path.home() / "Downloads/verci-hero.mp4"),
            "report": uri(args.research / "lyricmotion/comparisons/index.html")}
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "index.html").write_text(HTML.replace("__DATA__", json.dumps(data).replace("</", "<\\/")), encoding="utf-8")
    print((args.out / "index.html").resolve())


if __name__ == "__main__":
    main()
