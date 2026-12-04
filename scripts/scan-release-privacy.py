"""Local-only privacy scan. Reports categories/counts, never matching secrets."""
import argparse, json, os, re, subprocess, hashlib
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--binary',type=Path,action='append',default=[])
p.add_argument('--out',type=Path,required=True)
a=p.parse_args()
patterns={
 'personal_windows_path':re.compile(rb'[A-Za-z]:[\\/]Users[\\/](?!<|Public\b|Default\b)[^\\/\s\x00]+',re.I),
 'private_key':re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
 'github_token':re.compile(rb'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b'),
 'openai_key':re.compile(rb'\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}\b'),
 'aws_access_key':re.compile(rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b'),
 'email_review':re.compile(rb'\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b'),
}
rows=[]
for name in subprocess.check_output(['git','ls-files'],text=True).splitlines():
 path=Path(name)
 if not path.is_file() or path.suffix.lower() not in {'.md','.ts','.js','.mjs','.rs','.ps1','.py','.json','.toml','.html','.txt','.yml','.yaml'}:continue
 data=path.read_bytes()
 counts={key:len(pattern.findall(data)) for key,pattern in patterns.items()}
 if any(counts.values()):rows.append({'file':name,'counts':counts})
binaries=[]
for path in a.binary:
 data=path.read_bytes()
 # Search UTF-8/ASCII and UTF-16LE string representations.
 encodings=[data,data.decode('utf-16le',errors='ignore').encode('utf-8')]
 counts={key:sum(len(pattern.findall(d)) for d in encodings) for key,pattern in patterns.items()}
 binaries.append({'file':path.name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'counts':counts})
a.out.parent.mkdir(parents=True,exist_ok=True)
a.out.write_text(json.dumps({'tracked_review':rows,'binaries':binaries,'note':'Email matches require manual attribution review; counts alone do not establish private content.'},indent=2))
print(f'Privacy scan saved: {len(rows)} tracked files need review; {len(binaries)} binaries scanned.')
