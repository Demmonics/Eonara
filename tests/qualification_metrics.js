/* Local QA instrumentation: bounded samples, real callbacks only, no added RAF loop. */
(() => {
  const states = [], cpu = [], drawCpu = [], gaps = []; let last = 0, callbacks = 0, timers = 0;
  const push = (a,v) => { if(a.length >= 2048)a.shift(); a.push(v); };
  const summary = a => { const s=[...a].sort((a,b)=>a-b); return {count:s.length,meanMs:s.length?s.reduce((a,b)=>a+b,0)/s.length:null,p50Ms:s.length?s[Math.floor(s.length*.5)]:null,p95Ms:s.length?s[Math.floor(s.length*.95)]:null,maxMs:s.length?s.at(-1):null}; };
  const originalGet=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(kind,...args) {
    const gl=originalGet.call(this,kind,...args);
    if(!gl || !/^webgl/.test(kind) || states.some(s=>s.gl===gl))return gl;
    const s={gl, drawCalls:0, textures:new Set(), framebuffers:new Set(), queries:[], gpu:[], disjoint:0, unsupported:null};
    states.push(s);
    for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
      if(!gl[method])continue;
      const draw=gl[method].bind(gl);gl[method]=(...args)=>{s.drawCalls++;return draw(...args);};
    }
    for(const [create,del,set] of [['createTexture','deleteTexture',s.textures],['createFramebuffer','deleteFramebuffer',s.framebuffers]]) {
      const make=gl[create].bind(gl),drop=gl[del].bind(gl);
      gl[create]=(...a)=>{const v=make(...a);if(v)set.add(v);return v;};
      gl[del]=v=>{set.delete(v);return drop(v);};
    }
    this.addEventListener('webglcontextlost',()=>{s.textures.clear();s.framebuffers.clear();s.queries=[];});
    s.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if(!s.ext)s.unsupported='EXT_disjoint_timer_query_webgl2 unavailable';
    return gl;
  };
  const raf=window.requestAnimationFrame.bind(window);
  const measure=(callback,ts,isRaf)=>{
    if(isRaf){callbacks++; if(last && ts!==last)push(gaps,ts-last);last=ts;}else timers++;
    const active=[];
    for(const s of states) {
      const gl=s.gl,e=s.ext;if(!e||gl.isContextLost())continue;
      const disjoint=gl.getParameter(e.GPU_DISJOINT_EXT);
      if(disjoint){s.disjoint++;s.gpu=[];}
      s.queries=s.queries.filter(q=>{
        if(!gl.getQueryParameter(q.query,gl.QUERY_RESULT_AVAILABLE))return true;
        if(!disjoint && q.draws>0)push(s.gpu,gl.getQueryParameter(q.query,gl.QUERY_RESULT)/1e6);
        gl.deleteQuery(q.query);return false;
      });
      if(s.queries.length<8&&!gl.getQuery(e.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)){
        const q=gl.createQuery();gl.beginQuery(e.TIME_ELAPSED_EXT,q);active.push([s,q,s.drawCalls]);
      }
    }
    const draws=states.reduce((n,s)=>n+s.drawCalls,0),start=performance.now();
    try{return callback(ts);}finally{
      const elapsed=performance.now()-start;push(cpu,elapsed);
      if(states.reduce((n,s)=>n+s.drawCalls,0)>draws)push(drawCpu,elapsed);
      for(const [s,q,before] of active){if(!s.gl.isContextLost()){s.gl.endQuery(s.ext.TIME_ELAPSED_EXT);s.queries.push({query:q,draws:s.drawCalls-before});}}
    }
  };
  window.requestAnimationFrame=callback=>raf(ts=>measure(callback,ts,true));
  const timer=window.setTimeout.bind(window);
  window.setTimeout=(cb,delay,...args)=>timer(typeof cb==='function'?()=>measure(()=>cb(...args),0,false):cb,delay);
  window.__qualificationMetrics={reset:()=>{cpu.length=0;drawCpu.length=0;gaps.length=0;last=0;states.forEach(s=>s.gpu.length=0);},snapshot:()=>({callbacks,timers,cpuCallbacks:summary(cpu),cpuDrawCallbacks:summary(drawCpu),frameIntervals:summary(gaps),contexts:states.map(s=>({textures:s.textures.size,renderTargets:s.framebuffers.size,gpu:summary(s.gpu),disjoint:s.disjoint,unsupported:s.unsupported}))})};
})();
