"""Serial real-render writing comparisons; camera independent and frozen close-ups."""
import io,json,subprocess
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
from illustration_review import render
from syntax_cinematic_review import PATCH,LINES

OUT=Path('artifacts/syntax-cinematic/expressive-entry')
OUT.mkdir(parents=True,exist_ok=True)
CAMERA=dict(forwardTravel=.85,lateral=1,pitch=.055,yaw=.085,roll=.023,perspective=1.2,
    historyDepth=4.8,entryScale=.93,entryMs=125,entrySoftness=1.3,directionalBlur=1.3,
    historyDefocus=1.2,turnoverMs=420,damping=4.5,tracking=.32)
SOFT=dict(initialScale=.93,finalScale=1,duration=130,opacity=.75,blur=.8,
    offsetX=.02,offsetY=-.045,overshoot=0,damping=6,stagger=22,easing='smooth')
def encode(folder):
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-threads','2',
        '-framerate','24','-i',str(folder/'%04d.jpg'),'-c:v','libx264','-crf','18',
        '-pix_fmt','yuv420p',str(folder.with_suffix('.mp4'))],check=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True)
    errors=[];checks=[]
    pages=[]
    for prefix in ['__writing_before/','']:
        page=browser.new_page(viewport={'width':960,'height':600},device_scale_factor=1)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto('http://127.0.0.1:1478/'+prefix+'?fixture=demo&style=codestyle&stageOnly=1&time=0')
        page.evaluate('window.__lyricFixture.waitFonts()')
        pages.append(page)
    for style,name in [('codestyle','Syntax'),('codestyle-visual','Syntax Illustrated')]:
        folder=OUT/(style+'-before-after');folder.mkdir(exist_ok=True)
        for page in pages:render(page,0,{**PATCH,'styleId':style,'syntaxMotion':CAMERA,'grain':0})
        for i in range(72):
            t=i*1000/24;frames=[]
            for page in pages:
                render(page,t)
                frames.append(Image.open(io.BytesIO(page.locator('.stage').screenshot())).convert('RGB'))
            joined=Image.new('RGB',(1920,632),'#101318')
            for j,frame in enumerate(frames):joined.paste(frame,(j*960,32))
            ImageDraw.Draw(joined).text((12,8),f'{name} before 35f3015 / camera C                         |                         Expressive writing / camera C / {t:.0f} ms',fill='white')
            joined.save(folder/f'{i:04d}.jpg',quality=93)
        encode(folder)
        print('Captured exact before/after',name,flush=True)
    # Reuse the same two contexts, both now on the current production renderer.
    pages[0].goto('http://127.0.0.1:1478/?fixture=demo&style=codestyle&stageOnly=1&time=0')
    pages[0].evaluate('window.__lyricFixture.waitFonts()')
    for style,name in [('codestyle','Syntax'),('codestyle-visual','Syntax Illustrated')]:
        folder=OUT/(style+'-frozen-closeup');folder.mkdir(exist_ok=True)
        for j,page in enumerate(pages):
            render(page,0,{**PATCH,'styleId':style,'syntaxMotion':CAMERA,'syntaxFreezeMs':0,
                **({'syntaxEntry':SOFT} if j==0 else {}),'grain':0})
        for i in range(72):
            t=i*1000/24;frames=[];roots=[]
            for page in pages:
                r=render(page,t)
                roots.append(r['inspection']['rootPosition'])
                frame=Image.open(io.BytesIO(page.locator('.stage').screenshot())).convert('RGB')
                frames.append(frame.crop((120,190,820,390)).resize((1120,320),Image.Resampling.LANCZOS))
            joined=Image.new('RGB',(2240,356),'#101318')
            for j,frame in enumerate(frames):joined.paste(frame,(1120*j,36))
            ImageDraw.Draw(joined).text((12,8),f'{name} / Soft entry                 |                 Expressive entry / same frozen C camera / enlarged real pixels / {t:.0f} ms',fill='white')
            joined.save(folder/f'{i:04d}.jpg',quality=93)
            if i==12:joined.save(OUT/(style+'-closeup.png'))
            if i<53:assert roots[0]==roots[1],('independent entry changed camera',style,t)
        encode(folder)
        checks.append(dict(style=style,frozenCamera='equal; one-line writing interval',frames=72))
        print('Captured frozen close-up',name,flush=True)
    assert not errors,errors
    browser.close()
(OUT/'checks.json').write_text(json.dumps(dict(checks=checks,errors=errors,conditions={
    'viewport':[960,600],'fps':24,'duration':3,'camera':CAMERA,'source':LINES,
    'closeup':'Current Soft versus Expressive, same frozen camera; not historical proprietary footage',
    'full':'Actual 35f3015 build versus candidate, both camera C'}),indent=2))
