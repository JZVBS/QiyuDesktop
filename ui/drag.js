'use strict';
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function bounce(node){
  if(!node||reduced())return;
  node.animate([
    {scale:'.81 1.10',opacity:.65},{scale:'1.14 .88',opacity:1,offset:.4},
    {scale:'.97 1.055',offset:.68},{scale:'1.025 .978',offset:.86},{scale:'1'}
  ],{duration:390,easing:'ease-out'});
}
function positions(root,selector){
  return new Map(Array.from(root.querySelectorAll(selector),n=>[n.dataset.id,n.getBoundingClientRect()]));
}
function motion(root,selector,before,skip=[]){
  if(reduced()||!before.size)return;
  for(const node of root.querySelectorAll(selector)){
    const old=before.get(node.dataset.id),to=node.getBoundingClientRect();
    if(!old||skip.includes(node.dataset.id)){bounce(node);continue}
    const dx=old.x-to.x,dy=old.y-to.y;
    if(Math.abs(dx)+Math.abs(dy)<2)continue;
    node.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],{duration:335,easing:'cubic-bezier(.21,1.22,.3,1)'});
  }
}
function clearHints(){
  $$('.drop,.shiftLeft,.shiftRight').forEach(b=>b.classList.remove('drop','shiftLeft','shiftRight'));
  if(drag?.bar)drag.bar.hidden=true;
}
function showBar(x,y,h){
  if(!drag.bar)drag.bar=insert(document.body,el('div','insertBar'));
  const bar=drag.bar;bar.hidden=false;bar.style.left=x+'px';bar.style.top=y+'px';bar.style.height=h+'px';
}
function gapAt(wrap,x,y,isDock){
  let items=Array.from(wrap.querySelectorAll(isDock?'.dockitem':'.item'));
  const bounds=wrap.getBoundingClientRect();
  if(isDock)items=items.filter(n=>cfg.pins?.includes(n.dataset.id));
  const boxes=items.map(n=>{const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}});
  if(!items.length){
    const first=isDock?wrap.querySelector('.dockitem').getBoundingClientRect():null;
    showBar(first?first.right+14:bounds.left+22,first?bounds.top+bounds.height/2:bounds.top+Math.min(bounds.height/2,51),first?first.height:61);
    return {wrap,at:0,after:false};
  }
  let a=0;
  for(let i=1;i<boxes.length;i++)if(Math.abs(y-boxes[i].y)<Math.abs(y-boxes[a].y))a=i;
  let b=a;
  while(b+1<boxes.length&&Math.abs(boxes[b+1].y-boxes[a].y)<4)b++;
  let pos=a;
  while(pos<=b&&x>=boxes[pos].x)pos++;
  const end=pos>b,k=end?b:pos,target=boxes[k];
  const gap=isDock?parseFloat(getComputedStyle(wrap).gap)/2:0;
  const center=pos>a&&!end?(boxes[pos-1].x+target.x)/2:target.x+(end?1:-1)*(target.w/2+gap);
  showBar(center,target.y,Math.min(target.h*(isDock?1.1:.73),95));
  if(pos>a)items[pos-1].classList.add('shiftLeft');
  if(pos<=b)items[pos].classList.add('shiftRight');
  return {wrap,ref:items[k].dataset.id,after:end};
}
function pointDrag(x,y){
  const {ids,item}=drag;
  if(!drag.ghost){
    drag.ghost=insert(document.body,el('div','art ghost'));drag.ghost.innerHTML=picture(item);
    if(ids.length>1)insert(drag.ghost,el('b','badge')).textContent=ids.length;
    bounce(drag.ghost);drag.origin?.classList.add('source');suppressClick=true;
  }
  drag.ghost.style.left=x+'px';drag.ghost.style.top=y+'px';
  const target=document.elementFromPoint(x,y)?.closest('#dock,nav button,.work-window,#grid');
  const old=drag.target;
  clearHints();drag.target=target;drag.gap=null;
  if(!target)return;
  if(target===dock){
    drag.ghost.style.top=(y-dock.offsetHeight*.34)+'px';
    dock.classList.add('drop');clearDock();drag.gap=gapAt(dock,x,y,true);
    if(old!==target&&!reduced())dock.animate([{scale:'1'},{scale:'1.018 1.095'},{scale:'.998 .974'},{scale:'1'}],{duration:350});
  }else if(target.dataset.category)target.classList.add('drop');
  else{
    const wrap=target===grid?grid:target.querySelector('.miniGrid');
    if(target!==grid){
      target.classList.add('drop');
      if(old!==target)bounce(target);
      const r=wrap.getBoundingClientRect();
      if(y<r.top+16)wrap.scrollTop-=12;else if(y>r.bottom-20)wrap.scrollTop+=12;
    }
    drag.gap=gapAt(wrap,x,y,false);
  }
}
function dragMove(e){
  if(!drag||drag.remote)return;
  const x=e.clientX,y=e.clientY;
  if(!drag.ghost&&Math.hypot(x-drag.x,y-drag.y)<7)return;
  const outside=x<0||y<0||x>=innerWidth||y>=innerHeight;
  if(outside){
    drag.crossing=true;
    if(drag.ghost)drag.ghost.hidden=true;
    clearHints();post('cross','move',{ids:drag.ids});return;
  }
  if(drag.crossing){post('cross','cancel');drag.crossing=false;if(drag.ghost)drag.ghost.hidden=false}
  pointDrag(x,y);
}
function remoteDrag(msg){
  if(drag&&!drag.remote)return;
  const item=map.get(msg.ids[0]);if(!item)return;
  drag??={item,remote:true,ids:msg.ids};
  pointDrag(msg.x/devicePixelRatio,msg.y/devicePixelRatio);
  if(msg.id==='drop')endDrag(false);
}
function spliceAt(list,ids,gap){
  const initial=list.indexOf(gap.ref),index=initial<0?list.length:initial+(gap.after?1:0);
  const left=list.slice(0,index).filter(k=>!ids.includes(k)),right=list.slice(index).filter(k=>!ids.includes(k));
  return [...left,...ids,...right];
}
function land(ghost,destination){
  if(!destination||reduced()){ghost?.remove();return}
  const r=ghost.getBoundingClientRect(),d=destination.getBoundingClientRect();
  const x=d.x+d.width/2-r.x-r.width/2,y=d.y+d.height/2-r.y-r.height/2;
  ghost.getAnimations().forEach(a=>a.cancel());
  ghost.animate([{translate:'0 0',scale:'1',opacity:1},{translate:`${x}px ${y}px`,scale:'.77 1.17',opacity:.88,offset:.74},{translate:`${x}px ${y}px`,scale:'.94 .78',opacity:0}],
    {duration:230,easing:'cubic-bezier(.27,.73,.37,1)',fill:'forwards'}).finished.then(()=>ghost.remove(),()=>ghost.remove());
  bounce(destination);
}
function endDrag(cancel){
  if(!drag)return;
  const {origin,ghost,bar,target,ids,item,gap,crossing}=drag;
  clearHints();drag=null;bar?.remove();origin?.classList.remove('source');
  if(crossing)post('cross',cancel?'cancel':'drop',{ids});
  if(ghost)setTimeout(()=>suppressClick=false,55);
  if(pendingApps){const apps=pendingApps;pendingApps=null;setTimeout(()=>acceptRunning(apps),300)}
  if(!ghost||cancel||crossing||!target){ghost?.remove();return}
  if(target.dataset.category){
    const group=cfg.groups.find(g=>g.id===target.dataset.category);
    if(group){assign(group,ids,true);land(ghost,target)}
    else{notice('系统分类按类型整理，可用 ＋ 新建分类');ghost.remove()}
    return;
  }
  const intoDock=target===dock,intoGrid=target===grid;
  const before=positions(gap.wrap,intoDock?'.dockitem':'.item');
  if(intoDock){
    cfg.pins=spliceAt(cfg.pins||[],ids,gap);
    const i=cfg.pins.filter(k=>map.has(k)).indexOf(item.id);
    dockOffset=clamp(dockOffset,i-dockCapacity()+1,i);
  }else if(intoGrid){
    const group=activeGroup();
    if(group&&!query.value)group.items=spliceAt(group.items,ids,gap);
    cfg.order=spliceAt(sorted().map(a=>a.id),ids,gap);cfg.sort='manual';
  }else{
    const g=cfg.groups.find(g=>g.id===target.dataset.panel);
    if(!g){ghost.remove();return}
    g.items=spliceAt(g.items,ids,gap);
  }
  selected.clear();save();renderGrid();renderWindows();if(intoDock)renderDock();
  const wrap=intoDock?dock:intoGrid?grid:target.querySelector('.miniGrid');
  if(!intoDock)motion(wrap,'.item',before,ids);
  const dest=Array.from(wrap.querySelectorAll('[data-id]')).find(n=>n.dataset.id===item.id);
  if(dest&&!intoDock&&!intoGrid)dest.scrollIntoView({block:'nearest'});
  land(ghost,dest?.querySelector('.art'));
}
