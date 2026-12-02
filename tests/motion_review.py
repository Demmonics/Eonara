"""Capture real WebGL at exact media timestamps; offline encoding is not an FPS test."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1438")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--styles", default="ship,fisheye,message-thread")
    ap.add_argument("--seconds", type=float, default=8)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--start-ms", type=float, default=0, help="Absolute first media timestamp")
    ap.add_argument("--fixture", default="demo")
    ap.add_argument("--reuse-frames", action="store_true", help="Encode retained frames only; source/build must still match their capture")
    args = ap.parse_args()
    assert urlsplit(args.url).hostname in ("localhost", "127.0.0.1")
    args.out.mkdir(parents=True, exist_ok=True)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    diff = subprocess.check_output(["git", "diff", "--", "src/motion"], text=True)
    (args.out / "motion.patch").write_text(diff, encoding="utf-8")
    provenance = {
        "revision": revision, "motionDiff": "motion.patch", "viewport": [1182, 741],
        "dpr": 1, "fixture": args.fixture, "fps": args.fps, "seconds": args.seconds,
        "startMs": args.start_ms,
        "styles": args.styles.split(","), "provenance": "Headless Edge WebGL deterministic capture; not native playback or FPS",
        "bundles": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in Path("dist/assets").glob("index-*.js")},
        "motionSources": {p.as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                          for p in sorted(Path("src/motion").glob("*.ts"))},
    }
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={"width": 1182, "height": 741}, device_scale_factor=1)
        context.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(args.url).netloc else r.abort())
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(build_fixture_url(args.url))
        page.evaluate("() => window.__lyricFixture.waitFonts()")
        for style in args.styles.split(","):
            folder = args.out / style
            folder.mkdir(exist_ok=True)
            (folder / "motion.patch").write_text(diff, encoding="utf-8")
            if args.reuse_frames:
                assert len(list(folder.glob("*.jpg"))) == round(args.seconds * args.fps)
                assert (folder / "samples.json").exists()
                (folder / "manifest.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")
                continue
            samples, sheet = [], []
            for i in range(round(args.seconds * args.fps)):
                t = args.start_ms + i * 1000 / args.fps
                result = page.evaluate("([t,p]) => window.__lyricFixture.renderAt(t,p)",
                                       [t, {"styleId": style, "fixtureId": args.fixture,
                                            "stageOnly": True, "dpr": 1}])
                page.evaluate("() => new Promise(requestAnimationFrame)")
                # Fine film grain makes lossless frames large; keep the review
                # transport bounded rather than accumulating gigabytes of PNGs.
                image = folder / f"{i:04d}.jpg"
                page.locator(".stage").screenshot(path=image, type="jpeg", quality=92, animations="disabled")
                samples.append({"timeMs": t, "inspection": result["inspection"]})
                if i % (args.fps // 2) == 0:
                    sheet.append((f"{style} / {t:.0f} ms", image))
            make_contact_sheet(sheet, args.out / f"{style}.jpg", cols=4, tile_w=360)
            (folder / "samples.json").write_text(json.dumps(samples), encoding="utf-8")
            (folder / "manifest.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")
        browser.close()
    assert not errors, errors
    # Release browser/GPU resources before starting the encoder. Its default
    # thread count is expensive on many-core laptops under memory pressure.
    for style in args.styles.split(","):
        subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                        "-framerate", str(args.fps), "-i", str(args.out / style / "%04d.jpg"),
                        "-c:v", "libx264", "-threads", "2", "-preset", "veryfast",
                        "-crf", "18", "-pix_fmt", "yuv420p",
                        "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-movflags", "+faststart",
                        str(args.out / f"{style}.mp4")], check=True)
    (args.out / "manifest.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")
    print(f"Captured {args.styles} in {args.out}")


if __name__ == "__main__":
    main()
