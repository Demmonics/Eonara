"""App-HWND BEFORE sequences using the preserved executable and original LRC.
No Spotify controls, desktop capture, or source modifications.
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
sys.path.insert(0,str(QA))
from native_ui import connect,invoke,settings
from native_controlled_media import import_original

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--exe",type=Path,required=True)
ap.add_argument("--fixtures",type=Path,required=True)
ap.add_argument("--out",type=Path,required=True)
args = ap.parse_args()
args.out.mkdir(parents=True,exist_ok=False)
commands = args.out/"commands.txt"
commands.touch()
config = Path(os.environ["APPDATA"])/"app.lyricmotion.desktop"/"settings-v1.json"
saved = config.read_bytes() if config.exists() else None
env = dict(os.environ,WEBVIEW2_USER_DATA_FOLDER=str((args.out/"webview-profile").resolve()),
           WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=14626 --remote-debugging-address=127.0.0.1")
title = "Eonara Original Baseline " + uuid.uuid4().hex[:8]
publisher = None
records = []

def command(text):
    with commands.open("a",encoding="ascii") as f:
        f.write(text+"\n")

def wait(fn):
    deadline=time.monotonic()+20
    while time.monotonic()<deadline:
        result=fn()
        if result: return result
        time.sleep(.1)
    raise AssertionError("Native baseline condition timed out")

with (args.out/"process.log").open("w",encoding="utf-8") as log:
    app=subprocess.Popen([str(args.exe.resolve())],env=env,stdout=log,stderr=log)
    try:
        with sync_playwright() as pw:
            def connected():
                try: return connect(pw)
                except Exception: return None
            _,page,_=wait(connected)
            page.locator("[data-action=select]").wait_for()
            identity=invoke(page,"native_diagnostics")
            assert identity["processId"] == app.pid
            assert identity["executableSha256"] == hashlib.sha256(args.exe.read_bytes()).hexdigest()
            settings(page,{"autoLookup":False,"estimated":False,"sourceId":"","overlay":False,"hidePaused":False})
            publisher=subprocess.Popen(["powershell.exe","-NoProfile","-NonInteractive","-File",
                str(QA/"smtc_publisher.ps1"),"-Title",title,"-HoldSeconds","180",
                "-CommandsFile",str(commands.resolve())],stdout=log,stderr=log)
            def row():
                return next((s for s in invoke(page,"media_snapshot")["sessions"] if s["title"]==title),None)
            session=wait(lambda: (s if (s:=row()) and s["timelineValid"] else None))
            settings(page,{"sourceId":session["id"]})
            invoke(page,"media_select",{"id":session["id"]})
            page.locator('[data-action=live]').evaluate("el=>el.click()")
            import_original(page,(args.fixtures/"original-line.lrc").resolve())
            for style in ["ship","fisheye","constellation"]:
                page.locator(f'.pages [data-value="{style}"]').evaluate("el=>el.click()")
                command("pause")
                wait(lambda: (s:=row()) and not s["playing"])
                command("seek 0")
                wait(lambda: (s:=row()) and s["positionMs"] < 100)
                command("play")
                wait(lambda: (s:=row()) and s["playing"])
                subprocess.run([sys.executable,str(QA/"capture_window.py"),"--pid",str(app.pid),
                    "--title","^Eonara$","--out",str(args.out/f"{style}-native-before.mp4"),
                    "--seconds","7","--fps","12"],check=True)
                records.append({"style":style,"identity":identity,"timing":"Original line LRC; old default estimation off",
                                "capture":"Native PrintWindow sampled at 12Hz, not presented FPS/audio sync"})
    finally:
        if publisher and publisher.poll() is None:
            command("exit")
            try: publisher.wait(timeout=8)
            except subprocess.TimeoutExpired: publisher.terminate()
        if app.poll() is None:
            app.terminate()
            app.wait(timeout=8)
        if saved is not None: config.write_bytes(saved)
        elif config.exists(): config.unlink()
        (args.out/"manifest.json").write_text(json.dumps(records,indent=2),encoding="utf-8")
