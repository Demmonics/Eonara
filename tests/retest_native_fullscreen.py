"""Focused BUG-009 oracle; reuses Hydrogen helpers without merging QA branch."""
import argparse, json, sys, tempfile, time, subprocess, os
from pathlib import Path
ap=argparse.ArgumentParser()
ap.add_argument('--exe',type=Path,required=True)
ap.add_argument('--qa-root',type=Path,required=True)
ap.add_argument('--physical-tray',action='store_true')
ap.add_argument('--out',type=Path,required=True)
a=ap.parse_args()
sys.path.insert(0,str(a.qa_root/'tests'))
import qa_phase4_desktop_lifecycle as qa
import win32gui, win32con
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

rows=[]
tray={"status":"NOT_REQUESTED"}
a.out.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='eonara-fs-retest-') as tmp:
 port=qa.free_port(14641)
 proc=qa.launch_eonara(a.exe,Path(tmp),port)
 try:
  with sync_playwright() as pw:
   browser=qa.wait_cdp(pw,proc,port)
   page=wait_page(browser.contexts[0])
   hwnd=qa.hwnds_for(proc.pid,'Eonara')[0][0]
   if a.physical_tray:
    qa.win.post_message(hwnd,0x0010,0,0);page.wait_for_timeout(300)
    result=subprocess.run([sys.executable,str(Path(__file__).resolve().parents[1]/'spikes/qa/tray_control.py'),'--action','Open Eonara','--pids',str(proc.pid)],capture_output=True,text=True,timeout=25)
    page.wait_for_timeout(300)
    text=result.stderr.replace(os.environ.get('USERPROFILE','<none>'),'%USERPROFILE%').replace(str(Path(__file__).resolve().parents[1]),'<PROJECT_ROOT>')
    tray={'status':'PASS' if result.returncode==0 and qa.must_invoke(page,'native_window_visible') and win32gui.IsWindowVisible(hwnd) else 'FAIL','exit_code':result.returncode,'diagnostic':text[-1800:]}
    print('Physical tray: '+tray['status'],flush=True)
   for i in range(50):
    qa.win.post_message(hwnd,0x0010,0,0)
    time.sleep(.15)
    assert not qa.must_invoke(page,'native_window_visible')
    # Preserve the exact Hydrogen reproducer, including external HWND restore.
    # Physical tray-menu activation is a separate interactive qualification.
    win32gui.ShowWindow(hwnd,win32con.SW_SHOW)
    win32gui.ShowWindow(hwnd,win32con.SW_RESTORE)
    t=time.perf_counter()
    qa.must_invoke(page,'main_fullscreen',{'enabled':True,'monitor':None})
    time.sleep(.15)
    on=qa.must_invoke(page,'native_window_visible') and bool(win32gui.IsWindowVisible(hwnd))
    qa.must_invoke(page,'main_fullscreen',{'enabled':False,'monitor':None})
    time.sleep(.15)
    off=qa.must_invoke(page,'native_window_visible') and bool(win32gui.IsWindowVisible(hwnd))
    rows.append(dict(cycle=i+1,on=on,off=off,ipc_cycle_ms=round((time.perf_counter()-t)*1000,2)))
    a.out.write_text(json.dumps({'complete':False,'cycles':rows},indent=2))
    assert on and off,rows[-1]
    print(f'Visibility cycle {i+1}/50 PASS',flush=True)
   a.out.write_text(json.dumps({'complete':True,'physical_tray_menu':tray,'cycles':rows},indent=2))
 finally:
  qa.kill_proc(proc)
