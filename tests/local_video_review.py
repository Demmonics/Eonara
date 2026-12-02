"""Play a local clip end-to-end, headlessly, at 1x and .25x and inspect decoded frames.
No desktop input, network, user profile or proprietary asset upload.
"""
import argparse
import base64
import json
import math
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
from visual_fixtures import make_contact_sheet


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("video", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--rates", default="1,0.5,0.25")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    probe = json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0",
        "-show_entries","stream=nb_frames","-of","json",str(args.video)],text=True))
    expected = int(probe["streams"][0]["nb_frames"])
    # Embed locally to avoid file:// cross-origin canvas taint. No HTTP server
    # or external request; the generated player stays with ignored evidence.
    uri = "data:video/mp4;base64," + base64.b64encode(args.video.read_bytes()).decode("ascii")
    player = args.out / "player.html"
    player.write_text('<!doctype html><meta charset="utf-8"><body style="margin:0;background:black">'
                      f'<video muted playsinline src="{uri}" style="width:100%"></video>',
                      encoding="utf-8")
    records = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 960, "height": 540})
        for rate in [float(r) for r in args.rates.split(",")]:
            page.goto(player.resolve().as_uri())
            result = page.evaluate("""async rate => {
              const v=document.querySelector('video');
              if(v.readyState<2) await new Promise((resolve,reject)=>{
                v.onloadeddata=resolve; v.onerror=()=>reject(new Error('Local video decode failed'));
              });
              v.playbackRate=rate;
              const canvas=document.createElement('canvas'); canvas.width=640; canvas.height=360;
              const c=canvas.getContext('2d'), frames=[]; let last=-1, callbacks=0;
              const start=performance.now();
              function sample(now,meta) {
                callbacks++;
                const t=meta.mediaTime;
                // Dense samples at insertion transitions; coarse samples for holds.
                const transition=(t>1.05&&t<1.65)||(t>5.45&&t<6.15)||(t>8.90&&t<9.55);
                if(t-last>(transition ? .033 : .50)) {
                  c.drawImage(v,0,0,640,360);
                  frames.push({t,image:canvas.toDataURL('image/jpeg',.87)}); last=t;
                }
                if(!v.ended) v.requestVideoFrameCallback(sample);
              }
              v.requestVideoFrameCallback(sample);
              const ended=new Promise(resolve=>v.onended=resolve);
              await v.play(); await ended;
              return {rate,duration:v.duration,elapsedMs:performance.now()-start,callbacks,
                decodedFrames:v.getVideoPlaybackQuality().totalVideoFrames,frames};
            }""", rate)
            assert result["callbacks"] >= max(3, math.floor(expected * .85)), "Insufficient presentation callbacks"
            assert result["decodedFrames"] >= math.floor(expected * .95), "Incomplete decoded clip"
            result["expectedFrames"] = expected
            entries = []
            for i, frame in enumerate(result.pop("frames")):
                path = args.out / f"rate-{rate}-{i:03d}.jpg"
                path.write_bytes(base64.b64decode(frame["image"].split(",")[1]))
                entries.append((f"{frame['t']:.3f}s / {rate}x", path))
            make_contact_sheet(entries, args.out / f"playback-{rate}x.jpg", cols=5, tile_w=320)
            records.append(result)
        browser.close()
    (args.out / "playback.json").write_text(json.dumps(records, indent=2), encoding="utf-8")
    print(json.dumps(records))


if __name__ == "__main__":
    main()
