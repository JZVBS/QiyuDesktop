'use strict';
// Geometry is in CSS pixels, relative to the work area (taskbar excluded).
// A new resolution is derived from a saved layout only once. Returning to a
// previous one uses its own coordinates, never the result of repeated rescaling.
const geometryKeys=['board','rail','clock','calendar','volumes'];
let profileSave;
function workBox(){
  return {w:main.clientWidth,h:main.clientHeight,
    top:$('header').offsetTop+$('header').offsetHeight+12,
    bottom:dock.offsetTop-15};
}
const profileKey=area=>area.w+'x'+area.h;
function snapshot(){
  const result={windows:structuredClone(space.windows||{})};
  for(const key of geometryKeys)if(space[key])result[key]={...space[key]};
  return result;
}
function restoreGeometry(layout){
  for(const key of geometryKeys){
    const node=document.getElementById(key);
    node.getAnimations().forEach(animation=>animation.cancel());
    for(const prop of ['top','left','width','height','transform','max-height'])node.style.removeProperty(prop);
    if(layout[key])space[key]={...layout[key]};else delete space[key];
  }
  board.classList.toggle('sized',!!space.board);
  space.windows=structuredClone(layout.windows||{});
}
function dimensionsChanged(){
  if(!displayKey||quiet||adjusting||main.clientWidth<280||main.clientHeight<280)return false;
  const now=workBox(),key=profileKey(now),old=space.viewport;
  if(old&&profileKey(old)===key)return false;
  const views=space.views??={};
  let source=old;
  const initial=snapshot();
  if(old){
    views[profileKey(old)]=initial;
  }else{
    // Pre-1.5 layouts did not store a work area. Only use outlying coordinates
    // to infer a larger area when a saved rectangle would fall off this screen.
    const boxes=[...geometryKeys.map(k=>initial[k]),...Object.values(initial.windows)].filter(Boolean);
    const w=Math.max(now.w,...boxes.map(r=>Math.ceil(r.x+r.w)));
    const h=Math.max(now.h,...boxes.map(r=>Math.ceil(r.y+r.h)));
    source={w,h,top:now.top,bottom:h-(now.h-now.bottom)};
  }
  space.viewport=now;
  let derive=true;
  if(views[key]){
    restoreGeometry(views[key]);delete views[key];derive=false;
  }else if(source.w!==now.w||source.h!==now.h){
    const height=Math.max(160,now.bottom-now.top),before=Math.max(160,source.bottom-source.top);
    function reframe(rect,key){
      const panel=key==='board'||key.startsWith('g');
      const node=document.getElementById(key);
      const w=widthWidget(key)?clamp(rect.w*Math.min(1,now.w/source.w),minWidgetWidth(key),now.w-16):
        panel?clamp(rect.w*now.w/source.w,key==='board'?365:287,now.w-16):
        (node?.offsetWidth||rect.w);
      const h=key==='rail'?Math.min(rect.h*height/before,height):
        panel?clamp(rect.h*height/before,key==='board'?270:185,height):
        (node?.offsetHeight||rect.h);
      const x=rect.x/Math.max(1,source.w-rect.w);
      const y=(rect.y-source.top)/Math.max(1,before-rect.h);
      return {x:clamp(x*(now.w-w),8,now.w-w-8),y:clamp(now.top+y*(height-h),now.top,now.bottom-h),w,h};
    }
    const adapted={windows:{}};
    for(const k of geometryKeys)if(initial[k])adapted[k]=reframe(initial[k],k);
    for(const [id,r] of Object.entries(initial.windows))adapted.windows[id]=reframe(r,id);
    restoreGeometry(adapted);
  }
  // Intermediate modes during hot-plug should not grow desktop.json forever.
  while(Object.keys(views).length>8||JSON.stringify(views).length>80000)delete views[Object.keys(views)[0]];
  clearTimeout(profileSave);profileSave=setTimeout(saveSpace,350);
  return derive;
}
function fitFurniture(){
  if(quiet||adjusting)return;
  const area=workBox(),taken=[],gap=14;
  if(area.bottom-area.top<185)return;
  const fit=(node,key,panel=false)=>{
    if(!node||node.hidden||!node.offsetWidth)return;
    const original=rectOf(node),w=Math.min(original.w,area.w-16);
    const h=Math.min(original.h,area.bottom-area.top);
    const xs=[original.x,8,area.w-w-8],ys=[original.y,area.top,area.bottom-h];
    for(const p of taken){xs.push(p.x+p.w+gap,p.x-w-gap);ys.push(p.y+p.h+gap,p.y-h-gap)}
    let best,score=Infinity;
    for(const a of xs)for(const b of ys){
      const x=clamp(a,8,area.w-w-8),y=clamp(b,area.top,area.bottom-h);
      let overlap=0;
      for(const p of taken){
        overlap+=Math.max(0,Math.min(x+w,p.x+p.w+gap)-Math.max(x,p.x-gap))*
          Math.max(0,Math.min(y+h,p.y+p.h+gap)-Math.max(y,p.y-gap));
      }
      const cost=(original.x-x)**2+(original.y-y)**2+overlap*2000;
      if(cost<score){best={x,y,w,h};score=cost}
    }
    taken.push(best);
    if(Math.abs(best.x-original.x)+Math.abs(best.y-original.y)+Math.abs(best.h-original.h)<1)return;
    if(key==='board')node.classList.add('sized');
    if(key.startsWith('g'))space.windows[key]=best;else space[key]=best;
    place(node,best,panel);
    if(node===board)renderGrid();
    if(node===volumes)positionDisks();
  };
  if(space.boardOpen||space.board)fit(board,'board',true);
  if(!space.boardOpen){taken.length=0;fit(rail,'rail')}
  fit(clockBox,'clock');fit($('#calendar'),'calendar');fit(volumes,'volumes');
  for(const node of $$('.work-window'))fit(node,node.dataset.panel,true);
}
