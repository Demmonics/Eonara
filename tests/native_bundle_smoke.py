"""Isolated delivered-EXE provenance/assets smoke; not native playback qualification."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from playwright.sync_api import sync_playwright
from illustration_review import line, render


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("exe", type=Path)
    ap.add_argument("--commit", required=True)
    ap.add_argument("--identity", action="store_true", help="Verify the identity-edition manifest and UI names")
    ap.add_argument("--port", type=int, default=14629, help="Isolated loopback CDP port; refuse an existing listener")
    ap.add_argument("--out", type=Path, default=Path("artifacts/visual-unified/native"))
    args = ap.parse_args()
    exe = args.exe.resolve()
    expected_hash = hashlib.sha256(exe.read_bytes()).hexdigest()
    args.out.mkdir(parents=True, exist_ok=True)
    with socket.socket() as port:
        port.bind(("127.0.0.1", args.port))  # Refuse to attach to any existing process.
    profile = Path(tempfile.mkdtemp(prefix="eonara-native-", dir=Path(
        os.environ["LOCALAPPDATA"]) / "Temp/eonara-qa"))
    env = {**os.environ, "APPDATA": str(profile / "roaming"),
           "LOCALAPPDATA": str(profile / "local"),
           "WEBVIEW2_USER_DATA_FOLDER": str(profile / "webview"),
           "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS":
                f"--remote-debugging-address=127.0.0.1 --remote-debugging-port={args.port} --disable-background-networking"}
    for p in [profile / "roaming", profile / "local", profile / "webview"]:
        p.mkdir()
    process = subprocess.Popen([str(exe)], env=env)
    try:
        with sync_playwright() as pw:
            # Bounded readiness wait for this newly started native host, not job polling.
            browser = None
            for _ in range(40):
                assert process.poll() is None, "Native process exited before readiness"
                try:
                    browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{args.port}", timeout=1000)
                    break
                except Exception:
                    time.sleep(.25)
            assert browser, "Native WebView2 endpoint did not become ready"
            for context in browser.contexts:
                for candidate in context.pages:
                    if candidate.url == "about:blank":
                        candidate.wait_for_url("**tauri.localhost**", timeout=30000)
            pages = [p for c in browser.contexts for p in c.pages
                     if "tauri.localhost" in p.url and "overlay=1" not in p.url]
            assert len(pages) == 1, [p.url for c in browser.contexts for p in c.pages]
            page = pages[0]
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.wait_for_function("!!window.__TAURI_INTERNALS__")
            identity = page.evaluate("window.__TAURI_INTERNALS__.invoke('native_diagnostics')")
            assert identity["processId"] == process.pid, "CDP connected to a different host"
            assert identity["sourceCommit"] == args.commit, identity
            assert identity["sourceDirtyAtBuild"] == "false", identity
            assert identity["executableSha256"] == expected_hash, identity
            assert Path(identity["executablePath"]).resolve() == exe, identity
            overlay = page.evaluate("window.__TAURI_INTERNALS__.invoke('overlay_state')")
            official_names = []
            if args.identity:
                page.wait_for_function("document.querySelectorAll('.pages button').length===19")
                official_names = page.evaluate("""async()=>{
                  const m=await (await fetch('/style-identity.json')).json();
                  if(m.schemaVersion!==1||m.styles.length!==19)throw Error('Invalid identity manifest');
                  const names=Array.from(document.querySelectorAll('.tile-label'),el=>el.textContent);
                  const expected=m.styles.map(s=>s.name);
                  if(JSON.stringify(names)!==JSON.stringify(expected))throw Error('Native UI identity mismatch');
                  return expected;
                }""")
            origin = page.url.split("?", 1)[0].rstrip("/")
            await_url = origin + "/?fixture=six-word&stageOnly=1&style=web&time=1250"
            page.goto(await_url)
            page.wait_for_function("!!window.__lyricFixture")
            page.evaluate("window.__lyricFixture.waitFonts()")
            assets = page.evaluate("""async()=>{
              const m=await (await fetch('/illustrations/manifest.json')).json();
              const result=[];
              for(const folder of ['noto','ph','fluent','doodle']){
                const a=m.assets.find(a=>a.collection===folder);
                const r=await fetch('/'+a.path), bytes=await r.arrayBuffer();
                const digest=await crypto.subtle.digest('SHA-256',bytes);
                const sha=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
                if(!r.ok||sha!==a.sha256)throw Error('Packaged asset mismatch: '+a.id);
                result.push({id:a.id,sha256:sha});
              }
              return result;
            }""")
            frames = []
            for style in ["web", "traumatizing-spider", "ship-visual"]:
                result = render(page, 1250, dict(styleId=style, customLines=[line("Sun")],
                    illustrationMode="automatic", ambientSilhouettes=True, illustrationDensity=150))
                assert result["inspection"]["glyphs"], style
                if style == "ship-visual":
                    assert any("@fluent-" in i["id"] for i in result["inspection"]["icons"])
                page.locator(".stage").screenshot(path=args.out / f"{style}.png")
                frames.append(dict(style=style, glyphs=len(result["inspection"]["glyphs"]),
                                   icons=len(result["inspection"]["icons"])))
            assert not errors, errors
            report = dict(identity=identity, overlayInitial=overlay, officialNames=official_names, assets=assets, frames=frames,
                errors=errors, profile=str(profile), scope="Actual packaged WebView2 smoke only; no native player sync, physical input, DPI or overlay qualification")
            (args.out / "checks.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
            # Disconnect CDP; do not close shared browsers or unrelated processes.
        print("PASS delivered EXE self-provenance, four offline packs and native Arachne/Arachnophobia/Odyssey Illustrated fixtures")
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=15)


if __name__ == "__main__":
    main()
