import { Frame, ellipse } from './frame'
import { drawRowWords } from './interfaceStyles'
import { interfaceMotion } from './interfaceMotion'
import { clamp, mix, smooth, type Cue } from './timeline'

/** Source/estimated reveal is shared with Thread; line-only keeps shaped rows. */
function text(f: Frame, cue: Cue, x: number, y: number, width: number, size: number,
  color = f.foreground, opacity = 1, clip?: readonly [number, number], maxRows = 3) {
  const rows = f.page(cue, f.rows(cue, size, width, f.medium), maxRows)
  rows.forEach((row, i) => {
    const cy = y + (rows.length / 2 - i - .5) * size * 1.22
    if (cue !== f.cue || !cue.timed || cue.rtl || cue.mixed) {
      f.word(row.text, x, cy, size, color, { opacity, clip }, f.medium, width)
    } else {
      drawRowWords(f, cue, row, x, cy, size, f.medium, x, y, 0,
        clip ?? [-100000,100000], opacity, color, 0, 0)
    }
  })
  return rows.length
}
function history(f: Frame, x: number, y: number, width: number, count = 2, ink = f.muted) {
  for(let i=Math.min(count,f.cue.index);i>=1;i--) {
    const cue=f.cues[f.cue.index-i]
    f.word(cue.text,x,y+(i-1)*f.em(24),f.em(12),ink,{opacity:.5/i},f.regular,width)
  }
}
function shell(f: Frame) {
  f.p.root.rotation.set(0,0,0);f.p.root.position.set(0,0,0)
  const response=interfaceMotion(f.time-f.start,f.speed,f.quiet)
  return { response, size:Math.min(f.em(29),f.h*.083), width:Math.min(f.lane*.90,640*f.unit*Math.max(1,f.scale*.8)) }
}
function card(f:Frame,x:number,y:number,w:number,h:number,r:number,opacity=1) {
  f.p.card(x+2*f.unit,y-5*f.unit,w+5*f.unit,h+5*f.unit,'#090e18',{radius:r+2*f.unit,opacity:.24*opacity})
  f.p.card(x,y,w,h,'#222f43',{radius:r,opacity:.96*opacity,accent:'#8497b1',border:1,sheen:.7})
}

export function notificationVariant(f: Frame, id: string) {
  const {response:r,size,width:w}=shell(f), u=f.unit
  const rows=f.page(f.cue,f.rows(f.cue,size,w-80*u,f.medium),3)
  const h=Math.max(86*u,rows.length*size*1.22+44*u)
  const land=(1-r.primary)*22*u*f.motion
  const fade=f.quiet?1:clamp(.35+.65*r.primary)
  if(id==='banner') {
    const x=(1-r.primary)*w*.42*f.motion,y=f.y+20*u
    card(f,x,y,w,h,8*u,fade)
    f.p.card(x-w*.5+5*u,y,5*u,h*.72,f.backing,{radius:2*u,opacity:.95})
    text(f,f.cue,x+10*u,y,w-64*u,size,f.foreground,1,[y-h*.44,y+h*.44])
    history(f,0,y-h*.5-28*u,w*.75)
  } else if(id==='compact') {
    const width=Math.min(w,390*u),height=Math.max(102*u,rows.length*size*.84+42*u)
    card(f,0,f.y-land,width,height,14*u,fade)
    f.circle(-width*.5+28*u,f.y-land,15*u,f.backing,{opacity:.9})
    f.p.path([[-width*.5+23*u,f.y-land],[-width*.5+27*u,f.y-land-4*u],[-width*.5+34*u,f.y-land+6*u]],f.onBacking,1.8*u)
    text(f,f.cue,24*u,f.y-land,width-90*u,size*.78)
    history(f,0,f.y-height*.5-24*u,width)
  } else if(id==='expanded') {
    const headerY=f.y+h*.5
    card(f,0,f.y-land,w,h*(.55+.45*r.width),15*u,fade)
    f.circle(-w*.5+25*u,headerY-20*u-land,5*u,f.backing)
    f.rule(-w*.5+40*u,w*.5-24*u,headerY-20*u-land,f.muted,.3)
    text(f,f.cue,0,f.y-6*u-land,w-58*u,size,f.foreground,1,[f.y-h*.46-land,headerY-33*u-land])
    history(f,0,headerY+24*u,w*.80)
  } else if(id==='capsule') {
    const fullW=Math.min(w,Math.max(250*u,...rows.map(row=>row.width+70*u)))
    const width=fullW*(.72+.28*r.width),height=h*.92
    card(f,0,f.y-land,width,height,height*.5,fade)
    text(f,f.cue,0,f.y-land,width-58*u,size*.94)
    history(f,0,f.y-height*.5-32*u,fullW*.75)
  } else if(id==='island') {
    const opening=smooth(clamp((f.time-f.start)*f.speed/250))
    const width=mix(125*u,w,opening),y=f.y+42*u-land
    card(f,0,y,width,h,Math.min(42*u,h*.46),fade)
    // Original split side pods resolve into one surface; no OS text/branding.
    f.circle(-width*.5+25*u,y,9*u,f.backing,{opacity:.9})
    f.circle(width*.5-25*u,y,4*u,f.muted,{opacity:.8})
    text(f,f.cue,0,y,width-82*u,size*.90,f.foreground,opening)
    history(f,0,y-h*.5-30*u,w*.8)
  } else { // desktop: anchored icon rail, measured message and dismissing history
    const y=f.y-land
    card(f,0,y,w,h,7*u,fade)
    f.p.card(-w*.5+30*u,y,38*u,h-22*u,'#4b6e93',{radius:7*u,opacity:.68})
    f.circle(-w*.5+30*u,y+9*u,7*u,f.backing)
    f.rule(-w*.5+22*u,-w*.5+38*u,y-8*u,f.foreground,.6)
    text(f,f.cue,26*u,y,w-112*u,size*.94)
    const old=f.previous
    if(old) {
      const exit=r.history
      f.word(old.text,-w*.18*exit,y+h*.5+24*u,14*u,f.muted,{opacity:.5*(1-exit)},f.regular,w*.8)
    }
  }
}

export function paymentVariant(f: Frame,id:string) {
  const {response:r,size,width:w}=shell(f),u=f.unit,ink='#302d2a',paper='#e9dfc9',muted='#70695b'
  if(id==='wallet') {
    const y=f.y+65*u, travel=f.quiet?1:smooth(clamp((f.time-f.start)*f.speed/440))
    f.p.path([[-w*.29,y],[w*.29,y]],f.muted,1.4*u,{opacity:.4})
    for(const x of [-w*.29,w*.29]) {
      f.circle(x,y,28*u,'#2a3f4e',{opacity:.95})
      f.p.card(x,y,24*u,18*u,f.foreground,{radius:4*u,opacity:.8,fill:0,border:1.5*u})
    }
    f.circle(mix(-w*.29,w*.29,travel),y+Math.sin(travel*Math.PI)*35*u,8*u,f.backing)
    card(f,0,f.y-40*u,w*.91,Math.max(100*u,size*3.1),17*u)
    text(f,f.cue,0,f.y-40*u,w*.82,size)
    history(f,0,f.y-124*u,w*.8,1)
  } else if(id==='confirmation') {
    const y=f.y+62*u, radius=(32+4*(r.primary-1))*u
    f.p.path(ellipse(radius,radius,40,0,y),f.backing,2.6*u,{opacity:.9},clamp(r.primary))
    f.p.path([[-14*u,y],[ -3*u,y-10*u],[17*u,y+13*u]],f.foreground,3*u,{},clamp(r.width))
    text(f,f.cue,0,f.y-35*u,w*.84,size*1.07)
    history(f,0,f.y-127*u,w*.8,2)
  } else if(id==='timeline') {
    const x=-w*.37, top=f.y+150*u, step=105*u
    f.p.path([[x,top+20*u],[x,top-290*u]],f.muted,1.2*u,{opacity:.4})
    for(let i=Math.min(2,f.cue.index);i>=0;i--) {
      const cue=f.cues[f.cue.index-i], y=top-i*step-(1-r.history)*22*u
      f.circle(x,y, i?4*u:7*u,i?f.muted:f.backing,{opacity:i?.5:1})
      card(f,48*u,y,w*.76,86*u,8*u,i?.55:1)
      text(f,cue,48*u,y,w*.66,size*.83,i?f.muted:f.foreground,i?.6:1,undefined,2)
    }
  } else {
    const pos=id==='pos',width=Math.min(w*(pos?.56:.68),pos?370*u:430*u),height=Math.min(f.h*.60,390*u)
    const feed=(1-r.history)*(pos?70:35)*u*f.motion
    const y=f.y-feed,top=y+height*.5
    if(pos) {
      f.p.card(0,top-5*u,width+45*u,68*u,'#253342',{radius:13*u,accent:'#647585',border:1,sheen:.7})
      f.p.card(0,top-14*u,width+10*u,8*u,'#0b131d',{radius:3*u})
    }
    f.p.card(0,y,width,height,paper,{radius:pos?1:5*u,accent:'#fff7de',border:.8,opacity:.98})
    f.word(pos?'LYRIC PRINT':'DIGITAL RECEIPT',0,top-25*u,11*u,ink,{},f.regular,width*.8)
    f.rule(-width*.43,width*.43,top-46*u,muted,.5)
    let cursor=top-65*u
    for(let i=0;i<Math.min(3,f.cue.index+1);i++) {
      const cue=f.cues[f.cue.index-i]
      const rowCount=f.page(cue,f.rows(cue,size*.73,width*.78,f.medium),2).length
      const entryH=Math.max(53*u,rowCount*size*.90+23*u)
      const cy=cursor-entryH*.5
      text(f,cue,0,cy,width*.78,size*.73,ink,i?.58:1,[y-height*.43,top-50*u],2)
      f.rule(-width*.40,width*.40,cursor-entryH+5*u,muted,.3)
      cursor-=entryH
    }
    const teeth=Array.from({length:25},(_,i)=>[-width*.5+i*width/24,y-height*.5+(i%2?5:0)*u] as const)
    f.p.path(teeth,muted,.9*u,{opacity:.6})
  }
}
