"""Controlled ORIGINAL local SMTC -> compiled Eonara -> preview/overlay.

No Spotify controls, network lyrics, desktop screenshots or audio capture.
Uses an isolated WebView profile and the app's existing local test CDP adapter.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import uuid
from playwright.sync_api import sync_playwright

QA = Path(__file__).resolve().parents[1] / "spikes" / "qa"
sys.path.insert(0, str(QA))
from native_ui import connect, invoke, settings
from native_controlled_media import import_original
from cartography_review import STYLES


def run(args):
    args.out.mkdir(parents=True, exist_ok=False)
    commands = args.out / "commands.txt"
    commands.touch()
    title = "Eonara Original Timing QA " + uuid.uuid4().hex[:8]
    # App-owned settings only. Restore exactly after the isolated-profile test.
    config = Path(os.environ["APPDATA"]) / "app.lyricmotion.desktop" / "settings-v1.json"
    original_config = config.read_bytes() if config.exists() else None
    env = dict(os.environ)
    env["WEBVIEW2_USER_DATA_FOLDER"] = str((args.out / "webview-profile").resolve())
    env["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = "--remote-debugging-port=14626 --remote-debugging-address=127.0.0.1"
    records, errors = [], []
    app = publisher = None
    page = None
    log = (args.out / "process.log").open("w", encoding="utf-8")
    try:
        app = subprocess.Popen([str(args.exe.resolve())], env=env, stdout=log, stderr=log)
        with sync_playwright() as pw:
            deadline = time.monotonic() + 25
            while True:
                try:
                    browser, page, overlays = connect(pw)
                    page.locator("[data-action=select]").wait_for(timeout=10000)
                    break
                except Exception:
                    if time.monotonic() > deadline:
                        raise
                    time.sleep(.3)
            identity = invoke(page, "native_diagnostics")
            assert identity["processId"] == app.pid
            assert identity["executableSha256"] == hashlib.sha256(args.exe.read_bytes()).hexdigest()
            (args.out / "identity.json").write_text(json.dumps(identity, indent=2), encoding="utf-8")
            settings(page, {"autoLookup": False, "estimated": True, "sourceId": "",
                            "overlay": False, "hidePaused": False, "clickThrough": True})
            publisher = subprocess.Popen(["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
                str(QA / "smtc_publisher.ps1"), "-Title", title, "-HoldSeconds", "600",
                "-CommandsFile", str(commands.resolve())], stdout=log, stderr=log)

            def command(text):
                with commands.open("a", encoding="ascii") as stream:
                    stream.write(text + "\n")

            def wait(name, fn, timeout=15):
                deadline = time.monotonic() + timeout
                while time.monotonic() < deadline:
                    result = fn()
                    if result:
                        records.append({"case": name, "pass": True})
                        print("PASS", name, flush=True)
                        return result
                    time.sleep(.1)
                raise AssertionError(name)

            def diag(surface=page):
                return surface.evaluate("() => window.__eonaraPlaybackDiagnostics()")

            def row():
                snap = invoke(page, "media_snapshot")
                return next((s for s in snap["sessions"] if s["title"] == title), None)

            session = wait("native GSMTC detects original publisher", lambda: (s if (s := row()) and s["timelineValid"] else None))
            settings(page, {"sourceId": session["id"]})
            invoke(page, "media_select", {"id": session["id"]})
            page.locator('[data-action=live]').evaluate("el=>el.click()")
            command("pause"); command("seek 1")
            wait("native paused seek", lambda: (s := row()) and not s["playing"] and abs(s["positionMs"] - 1000) < 300)
            for quality, filename, estimated in [
                ("estimated", "original-line.lrc", True),
                ("line", "original-line.lrc", False),
                ("word", "original-word.lrc", True),
                ("line", "original-line.ttml", False),
            ]:
                settings(page, {"estimated": estimated})
                import_original(page, (args.fixtures / filename).resolve())
                wait(f"{filename}/{estimated}: real import classification", lambda: diag().get("presentedQuality") == quality)
                settings(page, {"overlay": True})
                invoke(page, "overlay_configure", {"monitor": "primary", "position": "center",
                                                   "size": {"width": 1000, "height": 500}})
                invoke(page, "overlay_click_through", {"enabled": True})
                invoke(page, "overlay_show")
                _, _, overlays = connect(pw)
                assert len(overlays) == 1
                overlay = overlays[0]
                wait(f"{filename}/{estimated}: overlay import propagation", lambda: diag(overlay).get("presentedQuality") == quality)
                for style in STYLES:
                    settings(page, {"activeStyle": style})
                    page.locator(f'.pages [data-value="{style}"]').evaluate("el=>el.click()")
                    wait(f"{quality}/{filename}/{style}: preview+overlay units",
                         lambda: all((d := diag(surface)).get("glyphCount", 0) > 0
                                     and d.get("style") == style and d.get("unitCount", 0) > 1
                                     and d.get("maxUnitWords", 2) == 1
                                     for surface in [page, overlay]))
                    for label, surface in [("preview",page),("overlay",overlay)]:
                        if filename.endswith(".lrc"):
                            surface.locator(".stage").screenshot(path=args.out/f"{quality}-{style}-{label}.png")
                    records.append({"case":f"{quality}/{filename}/{style}", "preview":diag(), "overlay":diag(overlay)})
                    before_ms = diag()["playbackMs"]
                    command("play")
                    wait(f"{quality}/{style}: actual local playback advances both surfaces",
                         lambda: (s := row()) and s["playing"] and all(
                             diag(surface).get("playbackMs",0) > before_ms + 200
                             and diag(surface).get("glyphCount",0) > 0 for surface in [page,overlay]))
                    command("pause")
                    wait(f"{quality}/{style}: pause acknowledged", lambda: (s := row()) and not s["playing"])
                    command("seek 1")
                    wait(f"{quality}/{style}: native reset", lambda: abs(diag()["playbackMs"]-1000) < 100)
                command("seek 4")
                page.locator('.pages [data-value="message-thread"]').evaluate("el=>el.click()")
                wait(f"{quality}: native cinematic attachment on realistic route phrase",
                     lambda: diag().get("cueIndex") == 1 and diag().get("surfaceCount",0) > 0)
                page.locator(".stage").screenshot(path=args.out/f"{quality}-{filename}-native-map-attachment.png")
                command("seek 7")
                wait(f"{quality}: native Hindi cue", lambda: diag().get("cueIndex") == 2)
                for style in STYLES:
                    settings(page, {"activeStyle":style})
                    page.locator(f'.pages [data-value="{style}"]').evaluate("el=>el.click()")
                    wait(f"{quality}/{style}: native Hindi preview+overlay", lambda:
                         all((d := diag(surface)).get("style") == style and d.get("glyphCount",0) > 0
                             and d.get("unitCount",0) > 1 for surface in [page,overlay]))
                    if style in ["ship","fisheye","constellation"]:
                        page.locator(".stage").screenshot(path=args.out/f"{quality}-{filename}-{style}-hindi.png")
                command("seek 3")
                wait(f"{quality}: native short-gap context", lambda: all(
                    (d := diag(surface)).get("presence") == "bridge" and not d.get("activeWord")
                    and d.get("glyphCount",0) > 0 for surface in [page,overlay]))
                command("seek 30")
                wait(f"{quality}: native final instrumental tail clears", lambda: all(
                    diag(surface).get("glyphCount") == 0 for surface in [page,overlay]))
                command("seek 1")
                wait(f"{quality}: native seek recovery", lambda: diag().get("cueIndex") == 0)
                invoke(page, "overlay_hide")
                settings(page, {"overlay": False})

            # Native clock transitions, track replacement and live/demo path.
            command("seek 4")
            wait("forward paused seek", lambda: diag().get("cueIndex") == 1)
            command("seek 1")
            wait("backward paused seek", lambda: diag().get("cueIndex") == 0)
            before = diag().get("playbackMs")
            time.sleep(.5)
            assert abs(diag()["playbackMs"] - before) < 30
            command("play")
            wait("resume advances real native clock", lambda: diag().get("playbackMs",0) > before + 400)
            page.locator('[data-action=demo]').evaluate("el=>el.click()")
            wait("demo uses demo path", lambda: diag()["demo"])
            page.locator('[data-action=live]').evaluate("el=>el.click()")
            wait("live returns to native path", lambda: not diag()["demo"] and diag()["clockValid"])
            command("title " + title + " next")
            wait("track change clears imported content", lambda: diag().get("glyphCount") == 0 and diag().get("presentedQuality") is None)
            # App-window only captures; never desktop capture.
            command("title " + title)
            wait("original track local import restored", lambda: diag().get("sourceQuality") == "line")
            command("pause"); command("seek 1")
            wait("capture ready", lambda: diag().get("glyphCount",0) > 0)
            subprocess.run([sys.executable, str(QA/"capture_window.py"), "--pid", str(app.pid),
                "--title", "^Eonara$", "--out", str(args.out/"native-preview-hwnd.png")], check=True)
            invoke(page, "overlay_show")
            subprocess.run([sys.executable, str(QA/"capture_window.py"), "--pid", str(app.pid),
                "--title", "^Eonara Overlay$", "--out", str(args.out/"native-overlay-hwnd.png")], check=True)
            invoke(page, "overlay_hide")
            settings(page, {"estimated":True})
            wait("native recording uses explicitly estimated words", lambda: diag().get("presentedQuality") == "estimated")
            for style in ["ship","fisheye","constellation"]:
                page.locator(f'.pages [data-value="{style}"]').evaluate("el=>el.click()")
                command("pause"); command("seek 0")
                wait(f"{style}: recording reset", lambda: diag().get("playbackMs",1000) < 100)
                command("play")
                wait(f"{style}: recording native playing", lambda: (s := row()) and s["playing"])
                subprocess.run([sys.executable,str(QA/"capture_window.py"),"--pid",str(app.pid),
                    "--title","^Eonara$","--out",str(args.out/f"{style}-native-live.mp4"),
                    "--seconds","7","--fps","12"],check=True)
                command("pause")
            records.append({"case":"native surfaces", "overlayState":invoke(page,"overlay_state"),
                            "note":"PrintWindow is not per-pixel desktop compositing or input proof."})
    except Exception as error:
        errors.append(str(error))
        raise
    finally:
        if publisher and publisher.poll() is None:
            with commands.open("a", encoding="ascii") as stream:
                stream.write("exit\n")
            try:
                publisher.wait(timeout=8)
            except subprocess.TimeoutExpired:
                publisher.terminate()
        if app and app.poll() is None:
            app.terminate()
            app.wait(timeout=8)
        log.close()
        if original_config is not None:
            config.write_bytes(original_config)
        elif config.exists():
            config.unlink()  # Only app-owned settings created by this test.
        (args.out / "checks.json").write_text(json.dumps({"records":records,"errors":errors,
            "scope":"Native GSMTC muted original fixture; no Spotify/audio-latency/compositing/input claim."},indent=2),encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--exe", required=True, type=Path)
    ap.add_argument("--fixtures", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    run(ap.parse_args())
