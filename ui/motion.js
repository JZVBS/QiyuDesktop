'use strict';
let world=null,renderer=null,previewRenderer=null;
const input={x:0,y:0};
const gpuSource={orbit:orbitSource,highway:highwaySource,aurora:auroraSource};
const gpuKey=k=>palettes[k]?'lake':gpuSource[k]?k:null;
function gpu(){
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
  if(!gl)throw Error('此设备未启用 WebGL 2');
  const programs=new Map(),textures=[gl.createTexture(),gl.createTexture()];
  function compile(kind,src){
    const obj=gl.createShader(kind);gl.shaderSource(obj,src);gl.compileShader(obj);
    if(!gl.getShaderParameter(obj,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(obj));return obj;
  }
  function link(key){
    if(programs.has(key))return programs.get(key);
    const vertex=compile(gl.VERTEX_SHADER,vertexSource);
    const fragment=compile(gl.FRAGMENT_SHADER,commonSource+(gpuSource[key]||lakeSource)+fragEnd);
    const prog=gl.createProgram();gl.attachShader(prog,vertex);gl.attachShader(prog,fragment);gl.linkProgram(prog);
    gl.deleteShader(vertex);gl.deleteShader(fragment);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
    const desc={prog};
    for(const name of ['res','t','aim','force','clickAt','variant','photo','pines'])desc[name]=gl.getUniformLocation(prog,name);
    programs.set(key,desc);return desc;
  }
  function use(key,w,h){
    const shader=link(gpuKey(key));canvas.width=w;canvas.height=h;
    gl.useProgram(shader.prog);gl.viewport(0,0,w,h);gl.uniform2f(shader.res,w,h);
    if(palettes[key]){
      const paint=el('canvas'),planes={};paint.width=w;paint.height=h;landscape(paint,key,planes);
      [planes.back,planes.front].forEach((tex,i)=>{
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tex);tex.width=1;
      });
      gl.uniform1i(shader.photo,0);gl.uniform1i(shader.pines,1);
      gl.uniform1i(shader.variant,['lake','jade','night'].indexOf(key));
    }
    return m=>{
      gl.uniform1f(shader.t,m.t);gl.uniform1f(shader.force,m.strength);
      gl.uniform2f(shader.aim,m.x,m.y);gl.uniform3f(shader.clickAt,m.cx,m.cy,m.age);gl.drawArrays(gl.TRIANGLES,0,3);
    };
  }
  function clear(){
    textures.forEach((tex,i)=>{
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    });
    canvas.width=canvas.height=1;
  }
  return {canvas,use,clear,lost:()=>gl.isContextLost()};
}
function startState(key){
  return {key,t:2.1,x:0,y:0,cx:.63,cy:.55,age:12,last:0,frames:0,strength:1,ra:0,suspended:true};
}
function worldPreview(key){
  const c=el('canvas');c.width=448;c.height=252;
  if(palettes[key])landscape(c,key);
  else if(gpuKey(key)){
    try{
      previewRenderer??=gpu();
      previewRenderer.use(key,c.width,c.height)(startState(key));
      c.getContext('2d').drawImage(previewRenderer.canvas,0,0);
    }catch{paintWorld(c,'abyss')(startState(key))}
  }else paintWorld(c,key)(startState(key));
  return c.toDataURL('image/jpeg',.9);
}
function boatLayer(layer,key){
  const vessel=insert(layer,el('div','vessel'));
  vessel.innerHTML=`<svg viewBox="0 0 120 160" width="100%" height="100%">
  <defs><linearGradient id="sail"><stop stop-color="#dfac82"/><stop offset=".6" stop-color="#fff4c4"/><stop offset="1" stop-color="#fffada"/></linearGradient>
  <linearGradient id="wake"><stop stop-color="#ffedc300"/><stop offset=".5" stop-color="#fff5d5"/><stop offset="1" stop-color="#ffe1bb00"/></linearGradient></defs>
  <g class="hull"><path fill="#15253c" d="M14 115Q38 119 103 115L92 123H25Z"/>
  <path stroke="#3d2c42" stroke-width="2.2" d="M62 6V117"/><path fill="url(#sail)" d="M59 11Q38 77 20 106Q37 103 59 112Z"/>
  <path fill="#ffa478" d="M66 27Q73 79 95 109L66 113Z"/><path fill="#fb795b" d="M62 7L83 11L62 15Z"/></g>
  <path stroke="url(#wake)" stroke-width="2.2" d="M1 124H118M17 129H98M34 134H101M37 140H75M50 146H88M45 151H60"/></svg>`;
  if(key==='night')vessel.style.filter='saturate(.42) brightness(.91)';
  const flock=insert(layer,el('div','birds'));
  for(const [x,y,k] of [[0,21,.62],[17,13,.76],[39,25,.55],[44,5,1],[65,0,.72],[81,8,.6]]){
    const b=insert(flock,el('span'));b.style.cssText=`left:${x}%;top:${y}px;scale:${k};animation-delay:-${x*.3}s`;
  }
  const sail=m=>{
    vessel.style.left=(66.4+8.6*Math.cos(m.t*.094)-m.x*1.24)+'%';
    vessel.style.top=(70.2+.58*Math.sin(m.t*.34)+.17*Math.sin(m.t*3.2)-m.y*.83)+'%';
    vessel.style.transform=`translate(-50%,-77%) rotate(${Math.sin(m.t*2.12)*2.9}deg)`;
    flock.style.transform=`translate(${14*Math.sin(m.t*.146)-m.x*1.6}vw,${-7+3.2*Math.cos(m.t*.55)}vh)`;
  };
  return sail;
}
function startWorld(layer,key){
  const m=world=startState(key);
  const factor=Math.min(devicePixelRatio,(gpuKey(key)?2460:1840)/innerWidth,(gpuKey(key)?1370:1040)/innerHeight);
  const w=Math.max(1,Math.round(innerWidth*factor)),h=Math.max(1,Math.round(innerHeight*factor));
  if(gpuKey(key)){
    try{
      if(!renderer||renderer.lost())renderer=gpu();
      m.draw=renderer.use(key,w,h);m.canvas=renderer.canvas;m.gpu=true;
    }catch(err){
      post('error','WebGL '+err.message);
      notice('当前显卡未能加载此效果，已切换到兼容动画');
    }
  }
  if(!m.draw){
    m.canvas=el('canvas');m.canvas.width=w;m.canvas.height=h;
    m.draw=paintWorld(m.canvas,gpuKey(key)?'drift':key);
  }
  layer.append(m.canvas);
  if(palettes[key]&&m.gpu)m.sail=boatLayer(layer,key);
  m.draw(m);m.sail?.(m);
}
function frameWorld(now){
  const m=world;if(!m||m.suspended)return;
  m.ra=requestAnimationFrame(frameWorld);
  const dt=(now-m.last)/1000,cap=(cfg.speed??100)<=60?20:30;
  if(dt<1/cap-.002)return;
  m.last=now;
  const elapsed=Math.min(.095,dt);
  m.strength=(cfg.speed??100)/100;
  m.t+=elapsed*m.strength;m.age=Math.min(12,m.age+elapsed);
  const blend=1-Math.exp(-elapsed*5.6);
  const intensity=cfg.interact?(cfg.look??100)/100:0;
  m.x+=(clamp(input.x*intensity,-1,1)-m.x)*blend;m.y+=(clamp(input.y*intensity,-1,1)-m.y)*blend;
  m.draw(m);m.sail?.(m);m.frames++;
}
function pauseWorld(paused){
  if(!world||world.suspended===paused)return;
  world.suspended=paused;
  if(paused)cancelAnimationFrame(world.ra);
  else{world.last=performance.now();world.ra=requestAnimationFrame(frameWorld)}
}
function disposeWorld(){
  if(!world)return;
  pauseWorld(true);if(world.gpu)renderer.clear();world=null;
}
function aimAt(e){
  input.x=clamp(e.clientX/innerWidth*2-1,-1,1);
  input.y=clamp(e.clientY/innerHeight*2-1,-1,1);
  if(e.type==='pointerdown'&&world&&cfg.interact&&!world.suspended){
    world.age=0;world.cx=e.clientX/innerWidth;world.cy=e.clientY/innerHeight;
  }
}
window.addEventListener('pointermove',aimAt,{capture:true,passive:true});
window.addEventListener('pointerdown',aimAt,{capture:true,passive:true});
window.addEventListener('blur',()=>{input.x=0;input.y=0});
