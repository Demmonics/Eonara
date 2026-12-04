"""Passive Windows tree accounting. No trim, GC, CDP, launch, or window changes."""
import argparse
import json
from pathlib import Path
import time
import psutil


def snapshot(pid):
    root = psutil.Process(pid)
    identity = root.create_time()
    rows = []
    errors = []
    for process in [root, *root.children(recursive=True)]:
        try:
            with process.oneshot():
                args = process.cmdline()
                kind = next((a.split('=', 1)[1] for a in args if a.startswith('--type=')), None)
                role = 'rust-host' if process.pid == pid else ('webview2-' + (kind or 'browser') if process.name().lower() == 'msedgewebview2.exe' else 'other-child')
                m = process.memory_full_info()
                rows.append(dict(pid=process.pid, role=role, private_bytes=m.private,
                                 private_working_set_bytes=m.uss, commit_bytes=m.pagefile,
                                 working_set_bytes=m.rss))
        except (psutil.NoSuchProcess, psutil.AccessDenied) as error:
            errors.append(dict(pid=process.pid, error=type(error).__name__))
    if root.create_time() != identity:
        raise RuntimeError('Root identity changed')
    keys = ['private_bytes', 'private_working_set_bytes', 'commit_bytes']
    return dict(timestamp=time.time(), processes=rows, totals={k: sum(r[k] for r in rows) for k in keys}, errors=errors,
                notes=['Windows private_bytes and pagefile commit are overlapping counters: do not add them.',
                       'Working sets include shared pages; no tree working-set total is reported.',
                       'GPU memory and JS/DOM/cache breakdown are separate attribution, not additive to private commit.',
                       'Renderer command-line type does not identify main versus overlay; CDP/native mapping required.'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pid', type=int, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    result = snapshot(args.pid)
    with args.out.open('x', encoding='utf-8') as stream:
        json.dump(result, stream, indent=2)
    print(json.dumps(result, indent=2))
