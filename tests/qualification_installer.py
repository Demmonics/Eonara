"""Isolated NSIS-template lifecycle. Never runs the normal installer namespace."""
import argparse,hashlib,json,os,re,shutil,subprocess,tempfile,uuid,winreg
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--nsi',type=Path,required=True);p.add_argument('--payload',type=Path);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
source=a.nsi.resolve();nsis=Path(os.environ['LOCALAPPDATA'])/'tauri/NSIS/makensis.exe'
key='EonaraQualification'+uuid.uuid4().hex[:10];bundle='app.eonara.qualification.'+uuid.uuid4().hex
report={'scope':'Generated NSIS template with isolated product/manufacturer/bundle IDs; same actual EXE payload. Not the final installer namespace.','checks':{}}
with tempfile.TemporaryDirectory(prefix='eonara-installer-qa-') as td:
 root=Path(td).resolve();install=root/'installed';output=root/'setup.exe';nsi=root/'installer.nsi'
 s=source.read_text(encoding='utf-8-sig')
 for name,value in [('PRODUCTNAME',key),('MANUFACTURER',key),('BUNDLEID',bundle),('OUTFILE',str(output))]:
  s=re.sub(r'(?m)^!define '+name+r' ".*"$',lambda m:f'!define {name} "{value}"',s)
 if a.payload:s=re.sub(r'(?m)^!define MAINBINARYSRCPATH \".*\"$',lambda m:'!define MAINBINARYSRCPATH \"'+str(a.payload.resolve())+'\"',s)
 nsi.write_text('!addincludedir \"'+str(source.parent)+'\"\n'+s,encoding='utf-8')
 # Preserve relative includes exactly from the generated build directory.
 compile_result=subprocess.run([str(nsis),'/V2',str(nsi)],cwd=source.parent,capture_output=True,text=True,timeout=120)
 assert compile_result.returncode==0,compile_result.stderr[-2000:]
 prefs=[]
 for variable in ['APPDATA','LOCALAPPDATA']:
  target=(Path(os.environ[variable])/bundle).resolve()
  assert target.name==bundle and target.parent==Path(os.environ[variable]).resolve()
  target.mkdir();sentinel=target/'settings-v1.json';sentinel.write_text('{"qaPreserve":true,"activeStyle":"ship"}')
  prefs.append((target,sentinel,hashlib.sha256(sentinel.read_bytes()).hexdigest()))
 try:
  result=subprocess.run([str(output),'/S',f'/D={install}'],timeout=120)
  assert result.returncode==0,result.returncode
  exe=install/'eonara.exe';assert exe.exists()
  expected=re.search(r'!define MAINBINARYSRCPATH "(.*)"',s)[1]
  report['checks']['payload_identical']=hashlib.sha256(exe.read_bytes()).digest()==hashlib.sha256(Path(expected).read_bytes()).digest()
  report['checks']['install_preserves_preferences']=all(hashlib.sha256(f.read_bytes()).hexdigest()==h for _,f,h in prefs)
  subprocess.run([str(output),'/S',f'/D={install}'],timeout=120,check=True)
  report['checks']['reinstall_preserves_preferences']=all(hashlib.sha256(f.read_bytes()).hexdigest()==h for _,f,h in prefs)
  uninstaller=install/'uninstall.exe';assert uninstaller.exists()
  subprocess.run([str(uninstaller),'/S',f'_?={install}'],timeout=120,check=True)
  report['checks']['uninstall_removes_payload']=not exe.exists()
  report['checks']['uninstall_default_preserves_preferences']=all(hashlib.sha256(f.read_bytes()).hexdigest()==h for _,f,h in prefs)
  try:
   with winreg.OpenKey(winreg.HKEY_CURRENT_USER,'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+key):registered=True
  except FileNotFoundError:registered=False
  report['checks']['uninstall_removes_isolated_registration']=not registered
  assert all(report['checks'].values()),report
 finally:
  # Only exact, newly allocated QA data roots; never user application data.
  for target,_,_ in prefs:
   assert target.name==bundle and bundle.startswith('app.eonara.qualification.')
   shutil.rmtree(target,ignore_errors=True)
 (a.out/'installer-template.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
