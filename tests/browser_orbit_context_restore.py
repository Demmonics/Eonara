"""Serial loopback-only context-loss regression; synthetic artwork, no native claim."""
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat
import io

out = Path('artifacts/engineering-context-restore')
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True, args=['--disable-background-networking'])
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    page.route('**/*', lambda r: r.continue_() if urlsplit(r.request.url).hostname == '127.0.0.1' else r.abort())
    page.goto('http://127.0.0.1:1478/playground-liquid-orbit.html', wait_until='domcontentloaded', timeout=90000)
    page.wait_for_function('window.orbitLab && orbitLab.stats().memory.textures >= 4')
    page.check('#reduced')
    page.wait_for_timeout(1800)
    before = page.locator('.stage canvas').screenshot()
    page.evaluate('''() => {
      const canvas = orbitLab.renderer.domElement;
      window.restored = false;
      canvas.addEventListener('webglcontextrestored', () => window.restored = true, {once:true});
      const ext = orbitLab.renderer.getContext().getExtension('WEBGL_lose_context');
      if (!ext) throw Error('WEBGL_lose_context unavailable');
      ext.loseContext(); setTimeout(() => ext.restoreContext(), 250);
    }''')
    page.wait_for_function('window.restored && !orbitLab.stats().contextLost')
    page.wait_for_timeout(1000)
    after = page.locator('.stage canvas').screenshot()
    mae = sum(ImageStat.Stat(ImageChops.difference(Image.open(io.BytesIO(before)).convert('RGB'), Image.open(io.BytesIO(after)).convert('RGB'))).mean)/3
    (out/'before.png').write_bytes(before)
    (out/'after.png').write_bytes(after)
    report = {'scope': 'headless Edge synthetic frozen comparison lab, not native', 'restore_pixel_mae':mae, 'stats':page.evaluate('orbitLab.stats()')}
    (out/'report.json').write_text(json.dumps(report, indent=2))
    assert mae < 1, mae
    print(json.dumps({'restore_pixel_mae':mae, 'textures':report['stats']['memory']}))
    browser.close()
