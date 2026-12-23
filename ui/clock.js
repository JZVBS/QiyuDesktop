'use strict';
const clockBox=document.getElementById('clock');
let dialTimer;
const analogClock=()=>space.clockStyle==='analog';
const scaleKey=()=>analogClock()?'dialScale':'digitalScale';
function initClock(){
  let marks='';
  for(let k=0;k<60;k++){
    const major=k%5===0;
    marks+=`<path d="M100 9v${major?8:3.7}" transform="rotate(${6*k} 100 100)" stroke="${major?'#263553':'#9aa7b8'}" stroke-width="${major?2.1:1.1}"/>`;
    if(major){
      const angle=k*Math.PI/30;
      marks+=`<text x="${100+69*Math.sin(angle)}" y="${100-69*Math.cos(angle)+5.7}">${k===0?12:k/5}</text>`;
    }
  }
  clockBox.insertAdjacentHTML('beforeend',`<svg class="analogFace" viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <linearGradient id="porcelain" x1="0" x2="0.7" y1="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".55" stop-color="#f5f8fc"/><stop offset="1" stop-color="#dbe4ef"/>
      </linearGradient>
      <linearGradient id="rim" x1=".2" y1="0" x2=".7" y2="1">
        <stop stop-color="#fff"/><stop offset=".65" stop-color="#bfcee0"/><stop offset="1" stop-color="#fff"/>
      </linearGradient>
    </defs>
    <circle cx="100" cy="100" r="98" stroke="url(#rim)" stroke-width="4" fill="url(#porcelain)"/>
    <g stroke-linecap="round" fill="#152640" font-family="Segoe UI" font-size="17.8" font-weight="550" text-anchor="middle">${marks}</g>
    <rect x="133" y="92" width="21" height="16" rx="4" fill="#d6dfeb" stroke="#fff" stroke-width=".9"/>
    <text id="dialDate" x="143.5" y="103.8" text-anchor="middle" fill="#2d4262" font-size="11.5" font-weight="600"></text>
    <g stroke-linecap="round" stroke="#17243d" class="dialHands">
      <path id="hourHand" d="M100 107V58" stroke-width="7"/>
      <path id="minuteHand" d="M100 110V36" stroke-width="4.6"/>
      <path id="secondHand" d="M100 117V18" stroke-width="1.6" stroke="#ff6531"/>
    </g>
    <circle cx="100" cy="100" r="5.1" fill="#ff6531"/><circle cx="100" cy="100" r="2.3" fill="#fff8ed"/>
    <circle id="dialEdge" cx="100" cy="100" r="99" stroke="transparent" stroke-width="18" vector-effect="non-scaling-stroke" fill="none" pointer-events="stroke"/>
  </svg><div class="clockFrame"></div>`);
  for(const dir of ['nw','ne','sw','se','n','s','e','w']){
    const handle=insert(clockBox,el('span','clockGrip '+dir));
    handle.title='拖动缩放时钟，双击恢复大小';
    handle.onpointerdown=e=>{
      if(e.button!==0||drag)return;
      e.stopPropagation();e.preventDefault();
      const start=rectOf(clockBox);
      adjusting={node:clockBox,key:'clock',mode:'clockResize',start,dir,scale:space[scaleKey()]||1,x:e.clientX,y:e.clientY};
      clockBox.classList.add('adjusting','clockResize');
      e.currentTarget.setPointerCapture(e.pointerId);bringFront(clockBox);
    };
    handle.ondblclick=e=>{e.stopPropagation();changeClock(space.clockStyle,true)};
  }
  // The entire circular rim can be dragged, including the arcs between the handles.
  const nearest=e=>{
    const r=clockBox.getBoundingClientRect();
    const angle=Math.atan2(e.clientY-r.y-r.height/2,e.clientX-r.x-r.width/2);
    const dir=['e','se','s','sw','w','nw','n','ne'][(Math.round(angle*4/Math.PI)+8)%8];
    return clockBox.querySelector('.clockGrip.'+dir);
  };
  const edge=$('#dialEdge');
  edge.onpointerdown=e=>nearest(e).onpointerdown(e);
  edge.onpointermove=e=>{if(!adjusting)edge.style.cursor=getComputedStyle(nearest(e)).cursor};
  edge.ondblclick=e=>{e.stopPropagation();changeClock('analog',true)};
  clockBox.oncontextmenu=e=>{
    e.preventDefault();e.stopPropagation();
    popup(e,'时钟样式',[
      ['digital','数字时钟',()=>changeClock('digital'),!analogClock()],
      ['clock','圆形表盘',()=>changeClock('analog'),analogClock()],'-',
      ['refresh','恢复默认大小',()=>changeClock(space.clockStyle,true)],
      ['widgets','组件管理',widgetManager],
      ['x','隐藏时钟',()=>setWidget('noClock',false)]
    ]);
  };
}
function clockMetrics(){
  const m=frame(),round=analogClock();
  const base=round?clamp(Math.min(m.width*.172,m.height*.256),154,276):clamp(Math.min(innerHeight*.116,innerWidth*.08),68,168);
  const limit=Math.min(2.5,(m.width-20)/base/(round?1:2.85),(m.height-20)/base/(round?1:1.62));
  const size=base*clamp(space[scaleKey()]||1,.48,limit);
  clockBox.style.setProperty('--face',size+'px');
  return limit;
}
function resizeClock(e){
  const {start,scale,dir,x,y}=adjusting;
  const sx=dir.includes('w')?-1:dir.includes('e')?1:0,sy=dir.includes('n')?-1:dir.includes('s')?1:0;
  const dx=(e.clientX-x)*sx,dy=(e.clientY-y)*sy;
  const ratio=1+(dx*start.w+dy*start.h)/((sx*start.w)**2+(sy*start.h)**2);
  space[scaleKey()]=clamp(scale*ratio,.48,clockMetrics());
  clockMetrics();
  place(clockBox,{x:start.x+(start.w-clockBox.offsetWidth)*(1-sx)/2,
    y:start.y+(start.h-clockBox.offsetHeight)*(1-sy)/2},false);
}
function changeClock(style,reset=false){
  const before=rectOf(clockBox);
  space.clockStyle=style||'digital';
  if(reset)delete space[scaleKey()];
  syncClock();
  place(clockBox,{x:before.x+(before.w-clockBox.offsetWidth)/2,y:before.y+(before.h-clockBox.offsetHeight)/2},false);
  space.clock=rectOf(clockBox);saveSpace();bringFront(clockBox);
  if(!space.volumes)positionDisks();
  if(!reduced())clockBox.animate([{scale:'.9',opacity:.58},{scale:'1',opacity:1}],{duration:275,easing:'cubic-bezier(.17,1.43,.46,1)'});
}
function tickDial(){
  const t=new Date(),sec=t.getSeconds(),min=t.getMinutes()+sec/60;
  $('#hourHand').setAttribute('transform',`rotate(${(t.getHours()%12+min/60)*30} 100 100)`);
  $('#minuteHand').setAttribute('transform',`rotate(${min*6} 100 100)`);
  $('#secondHand').setAttribute('transform',`rotate(${sec*6} 100 100)`);
  $('#dialDate').textContent=t.getDate();
  clockBox.setAttribute('aria-label',t.toLocaleTimeString('zh-CN'));
  dialTimer=setTimeout(tickDial,1010-t.getMilliseconds());
}
function syncClock(){
  clockBox.classList.toggle('analog',analogClock());
  clockMetrics();clearTimeout(dialTimer);
  if(analogClock()&&!covered&&!clockBox.hidden)tickDial();
  else clockBox.removeAttribute('aria-label');
}
