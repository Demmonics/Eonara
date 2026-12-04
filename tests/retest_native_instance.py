"""BUG-010 normal-launch oracle with isolated app data, preserving existing processes."""
import argparse,json,os,subprocess,sys,tempfile,time
from pathlib import Path
import psutil
p=argparse.ArgumentParser();p.add_argument('--exe',type=Path,required=True);p.add_argument('--qa-root',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
if any(v.info['name'] and v.info['name'].lower()=='eonara.exe' for v in psutil.process_iter(['name'])):
 raise SystemExit('Existing Eonara process found; refusing to interfere with normal instance lock.')
sys.path.insert(0,str(a.qa_root/'tests'))
import qa_phase4_desktop_lifecycle as qa
from playwright.sync_api import sync_playwright

def wait_page(ctx):
 # Pump Playwright events while waiting; time.sleep leaves page.url stale.
 deadline=time.monotonic()+90
 while time.monotonic()<deadline:
  for pg in ctx.pages:
   pg.wait_for_timeout(100)
   if pg.url.startswith(('http://tauri.localhost','https://tauri.localhost','tauri://localhost')) and 'overlay=1' not in pg.url:
    pg.wait_for_function('!!window.__TAURI_INTERNALS__',timeout=15000)
    return pg
 raise RuntimeError('Main native page not ready')

import win32gui
with tempfile.TemporaryDirectory(prefix='eonara-instance-retest-') as tmp:
 env=dict(os.environ);env.pop('WEBVIEW2_USER_DATA_FOLDER',None)
 env['APPDATA']=str(Path(tmp)/'roaming');env['LOCALAPPDATA']=str(Path(tmp)/'local')
 port=qa.free_port(14651)
 env['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']=f'--remote-debugging-address=127.0.0.1 --remote-debugging-port={port}'
 first=subprocess.Popen([str(a.exe.resolve())],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 try:
  with sync_playwright() as pw:
   browser=qa.wait_cdp(pw,first,port);page=wait_page(browser.contexts[0])
   provenance=qa.must_invoke(page,'native_diagnostics')
   hwnd=qa.hwnds_for(first.pid,'Eonara')[0][0]
   qa.win.post_message(hwnd,0x0010,0,0);time.sleep(.3)
   assert not qa.must_invoke(page,'native_window_visible')
   second=subprocess.run([str(a.exe.resolve())],env=env,capture_output=True,timeout=20)
   time.sleep(.5)
   result={'source_commit':provenance['sourceCommit'],'source_dirty_at_build':provenance['sourceDirtyAtBuild'],'exe_sha256':provenance['executableSha256'],'second_exit':second.returncode,'first_alive':first.poll() is None,'native_visible':qa.must_invoke(page,'native_window_visible'),'win32_visible':bool(win32gui.IsWindowVisible(hwnd)),'stderr_bytes':len(second.stderr)}
   a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(result,indent=2))
   assert result['second_exit']==0 and result['first_alive'] and result['native_visible'] and result['win32_visible'],result
   print('BUG-010 normal duplicate launch PASS',flush=True)
 finally:qa.kill_proc(first)
