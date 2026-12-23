'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const post=(type,id,other={})=>window.chrome.webview.postMessage({type,id,...other});
const el=(tag,cls='')=>Object.assign(document.createElement(tag),{className:cls});
const insert=(target,child)=>{target.append(child);return child};
const esc=escapeText;
const main=$('main'),board=$('#board'),grid=$('#grid'),dock=$('#dock'),query=$('#query'),menu=$('#menu'),shade=$('#shade'),article=$('article');
const categories=[['all','全部','grid'],['app','应用','app'],['folder','文件夹','folder'],['file','文件','file']];
const defaults={category:'all',groups:[],sizes:{},size:3,pins:null,sort:'smart',order:[],clock:true,glass:.44,single:false,wall:'lake',interval:0,paused:false,smartPause:true,localOnly:false,interact:true,motion:1,dockPreview:true,dockAlerts:true};
let trayHidden=false,appVersion='',appLicense='';
let cfg={...defaults},entries=[],map=new Map(),selected=new Set(),loaded=false,page=0,pages=1,columns=5,results=[],dockOffset=0,covered=false,playlist=[],timer,notifyTimer,quiet=false,adding=null,drag=null,preview=false;
const activeGroup=()=>cfg.groups.find(g=>g.id===cfg.category);
const save=()=>post('save',undefined,{layout:cfg});
function notice(text){
  clearTimeout(notifyTimer);$('#toast').textContent=text;$('#toast').hidden=false;
  notifyTimer=setTimeout(()=>$('#toast').hidden=true,2400);
}
function updateClock(){
  const d=new Date(),pad=i=>String(i).padStart(2,'0');
  $('time').innerHTML=pad(d.getHours())+'<span>:</span>'+pad(d.getMinutes());
  renderCalendar();$('#date').textContent=`${d.getMonth()+1}月${d.getDate()}日　星期${'日一二三四五六'[d.getDay()]}`;
}
function sizes(){
  const wide=innerWidth>=2400||innerHeight>=1350;
  const icons=space.icons??(wide?80:100),bar=space.bar??(wide?75:100);
  const unit=clamp(innerHeight*.056,41,72)*icons/100;
  const dockPx=(innerHeight<=690?40:clamp(innerHeight*.056,44,69))*bar/100;
  const spacing=space.spacing??100,magnify=space.magnify??34;
  return {icons,bar,unit,dockPx,gap:clamp(innerHeight*.0135,8,20)*bar*spacing/10000,spacing,magnify};
}
function updateSizes(){
  const {icons,unit,dockPx,gap}=sizes();
  const root=document.documentElement.style;
  root.setProperty('--dock',dockPx+'px');
  root.setProperty('--unit',unit+'px');
  root.setProperty('--gap',gap+'px');
  root.setProperty('--mini',clamp(innerHeight*.046,40,57)*icons/100+'px');
}
function appearance(){
  updateSizes();
  document.documentElement.style.setProperty('--glass',cfg.glass);
  $('#tint').style.backgroundColor=`rgb(2 8 24 / ${(cfg.shade??0)/100})`;
  $('#clock').hidden=!visibleWidget('noClock');
  syncClock();
  main.classList.toggle('quiet',quiet);
}
function setQuiet(next){
  cancelPeek();
  quiet=next;appearance();if(!quiet)refreshView();
}
const sortNames=(a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true,sensitivity:'base'});
const priorities=['微信','Google Chrome','剪映专业版','Visual Studio Code','Blender','WPS Office','QQ','Adobe Photoshop','Microsoft Edge','企业微信','钉钉','DaVinci Resolve','After Effects','FL Studio','PotPlayer','网易云音乐','Steam','Spotify'];
const priority=a=>{let i=priorities.indexOf(a.name);if(i<0)i=priorities.findIndex(n=>a.name.includes(n));return i<0?999:i};
function sorted(){
  const rank={folder:0,app:1,file:2};
  let list=entries.slice();
  if(cfg.sort==='name')return list.sort(sortNames);
  list.sort((a,b)=>rank[a.kind]-rank[b.kind]||(a.kind==='app'?priority(a)-priority(b):0)||sortNames(a,b));
  if(cfg.sort==='smart'){
    const folders=list.filter(a=>a.kind==='folder'),files=list.filter(a=>a.kind==='file');
    const apps=list.filter(a=>a.kind==='app');
    const top=[],other=[];
    for(const entry of apps){
      if(priority(entry)<999&&top.some(a=>priority(a)===priority(entry)))other.push(entry);
      else top.push(entry);
    }
    const allApps=top.concat(other);
    return [...folders.splice(0,columns),...allApps.splice(0,columns*2),...files.splice(0,columns),...folders,...allApps,...files];
  }
  if(cfg.sort==='manual'){
    let index=new Map(cfg.order.map((id,i)=>[id,i]));
    list.sort((a,b)=>(index.get(a.id)??1e8)-(index.get(b.id)??1e8));
  }
  return list;
}
function acceptEntries(data){
  entries=data;map=new Map(entries.map(e=>[e.id,e]));loaded=true;
  if(cfg.pins===null && entries.length){
    const apps=sorted().filter(e=>e.kind==='app'),chosen=[];
    for(const a of apps) if(priority(a)<999&&!chosen.some(b=>priority(b)===priority(a)))chosen.push(a);
    cfg.pins=[...new Set([...chosen,...apps,...entries].map(a=>a.id))].slice(0,7);save();
  }
  if(adding){
    let ids=adding.filter(id=>map.has(id));adding=null;
    if(ids.length){
      const group=cfg.groups.find(g=>g.id===newGroupTarget)||activeGroup();newGroupTarget=null;if(group)group.items=[...new Set([...group.items,...ids])];
      else cfg.category='all';
      cfg.order=[...new Set([...ids,...sorted().map(e=>e.id)])];cfg.sort='manual';
      showBoard(true);query.value='';page=0;selected=new Set(ids);save();notice('已加入桌面，原文件位置保持不变');
    }
  }
  refreshView();
}
function refreshView(){
  updateSizes();syncClock();
  if(quiet)return;
  const fit=dimensionsChanged();
  arrange();tabs();renderGrid();renderDock();renderCalendar();syncWidgets();
  if(fit)fitFurniture();
}
function choose(id){
  showBoard(true);
  query.value='';cfg.category=id;page=0;selected.clear();
  if(quiet)setQuiet(false);tabs();renderGrid();save();
}
function tabs(){
  const nav=$('nav'),x=nav.scrollLeft;nav.replaceChildren();
  const defs=[...categories,...cfg.groups.map(g=>[g.id,g.name,'tag'])];
  for(const [id,name,symbol] of defs){
    const b=insert(nav,el('button',id===cfg.category?'active':''));
    b.innerHTML=(id==='all'?icon(symbol,16):'')+`<span>${esc(name)}</span>`;
    b.title=name;b.dataset.category=id;b.onclick=()=>choose(id);
    if(id.startsWith('g')) b.oncontextmenu=e=>{e.stopPropagation();e.preventDefault();groupMenu(e,cfg.groups.find(g=>g.id===id))};
  }
  nav.scrollLeft=x;
  nav.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function tile(parent,a,u,max,owner=''){
    const b=insert(parent,el('button','item'+(selected.has(a.id)?' chosen':'')));
    const auto=cfg.pins?.includes(a.id)?1.17:a.kind==='file'?.86:1;
    const scale=[.74,1,1.23,auto][cfg.sizes[a.id]??cfg.size]||1;
    b.dataset.id=a.id;b.title=a.name;b.setAttribute('aria-label',a.name);
    b.innerHTML=`<span class="iconSlot"><span class="art" style="font-size:${Math.round(Math.min(u*scale,max))}px">${picture(a)}</span></span><span class="label">${esc(a.name)}</span>`;
    b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();itemMenu(e,a,false,owner)};
    b.onpointerdown=e=>startDrag(e,a);
    b.onclick=e=>{
      if(suppressClick)return;
      if(e.ctrlKey||e.shiftKey){
        if(selected.has(a.id))selected.delete(a.id);else selected.add(a.id);mark();
      }else if(cfg.single||e.detail===0)open(a.id);
      else{selected=new Set([a.id]);mark()}
    };
    b.ondblclick=e=>{if(!cfg.single&&!suppressClick&&!e.ctrlKey&&!e.shiftKey)open(a.id)};
}
function renderGrid(){
  if(quiet)return;
  const group=activeGroup(),term=query.value.trim().toLocaleLowerCase();
  const u=sizes().unit;
  const width=grid.clientWidth||450;
  columns=Math.max(2,Math.min(24,Math.floor(width/Math.max(67,u*1.58+11))));
  results=sorted().filter(e=>term?e.name.toLocaleLowerCase().includes(term):group?group.items.includes(e.id):cfg.category==='all'||e.kind===cfg.category);
  const row=Math.round(u*1.32+36),limit=main.clientHeight*.96-2*($('header').offsetTop+$('header').offsetHeight+16);
  const overhead=$('.boardTop').offsetHeight+$('footer').offsetHeight+(innerHeight<=690?32:Math.max(58,innerHeight*.065+12));
  const custom=board.classList.contains('sized');
  const room=custom?grid.clientHeight:limit-overhead;
  const rows=Math.max(1,Math.min(custom?20:Math.max(5,Math.round(500/u*.72)),Math.floor(room/row)));
  const count=columns*rows;
  grid.style.cssText=`--cols:${columns};--rows:${rows};--row:${custom?Math.max(1,room/rows):row}px;--unit:${u}px`;
  pages=Math.max(1,Math.ceil(results.length/count));page=Math.max(0,Math.min(page,pages-1));
  const visible=results.slice(page*count,(page+1)*count);
  grid.replaceChildren();
  for(const a of visible)tile(grid,a,u,width/columns*.84);
  if(!visible.length)grid.innerHTML=`<div class="empty">${icon(loaded?'folder':'grid',36)}<span>${!loaded?'正在读取桌面…':term?'未找到匹配项目':group?'右键图标加入分类，或拖到分类标签':'这里还没有项目'}</span></div>`;
  const pager=$('#pager');pager.replaceChildren();mark();
  if(pages>1){
    const start=Math.min(Math.max(page-2,0),Math.max(0,pages-5));
    const btn=(cls,html,target,name)=>{
      const b=insert(pager,el('button',cls));b.innerHTML=html;b.title=name;b.disabled=target<0||target>=pages;
      b.onclick=()=>flip(target);
    };
    btn('arrow',icon('back',16),page-1,'上一页');
    for(let i=start;i<Math.min(pages,start+5);i++)btn('dot'+(page===i?' active':''),'',i,`第 ${i+1} 页，共 ${pages} 页`);
    btn('arrow',icon('next',16),page+1,'下一页');
  }
}
function mark(){
  $$('.item').forEach(b=>b.classList.toggle('chosen',selected.has(b.dataset.id)));
  $('#count').textContent=selected.size>1?`选中 ${selected.size} 项`:`${results.length} 个项目`;
}
function flip(to){
  if(to===page||to<0||to>=pages)return;
  page=to;renderGrid();grid.animate([{opacity:.4},{opacity:1}],{duration:180});
}
function open(id){
  menu.hidden=true;
  if(id==='launch'){
    showBoard(!space.boardOpen);return;
  }
  post('open',id);
}
let suppressClick=false;
function startDrag(e,item){
  if(e.button!==0)return;
  drag={x:e.clientX,y:e.clientY,item,ids:selected.has(item.id)?[...selected]:[item.id],origin:e.currentTarget};
  e.currentTarget.setPointerCapture(e.pointerId);
}

const fixed=[
  {id:'launch',name:'全部项目与搜索'},
  {id:'desktop',name:'桌面文件夹',kind:'folder'},
  {id:'controlPanel',name:'Windows 控制面板'},
  {id:'trash',name:'回收站'}
];
function pin(ids,value){
  const p=cfg.pins||[];
  cfg.pins=value?[...new Set([...p,...ids])]:p.filter(id=>!ids.includes(id));
  dockOffset=value?Math.max(0,cfg.pins.filter(id=>map.has(id)).length-dockCapacity()):0;
  renderDock();renderGrid();renderWindows();save();notice(value?'已固定到底栏':'已从底栏取消固定');
}
let sliding=false,hot=null,running=[],pendingApps=null;
let alertIds=new Set(),peekTimer,peekSent=false;
function cancelPeek(leave=false){
  clearTimeout(peekTimer);
  hot?.classList.remove('peekTarget');
  if(peekSent&&!leave){post('dismissPreview');peekSent=false}
}
function queuePeek(b){
  if(!b?.group||!cfg.dockPreview||sliding||drag||!menu.hidden||!shade.hidden||quiet)return;
  b.classList.add('peekTarget');
  peekTimer=setTimeout(()=>{
    if(hot!==b||sliding||drag||!menu.hidden||!shade.hidden||!b.isConnected||!cfg.dockPreview)return;
    const r=b.getBoundingClientRect(),bar=dock.getBoundingClientRect(),art=b.querySelector('.art').getBoundingClientRect();
    const scale=devicePixelRatio,px=n=>Math.round(n*scale),pad=sizes().gap/2+2;
    post('previewWindow',b.group.id,{
      left:px(r.left-pad),right:px(r.right+pad),top:px(Math.min(bar.top,art.top)-4),bottom:px(bar.bottom),scale
    });
    peekSent=true;
  },280);
}
function updateButton(b,group){
  b.group=group;
  b.classList.toggle('running',!!group);
  b.classList.toggle('multi',group?.windows.length>1);
  const alert=cfg.dockAlerts&&(alertIds.has(b.dataset.id)||alertIds.has(group?.id));
  const dot=b.querySelector('.alertDot');
  if(alert&&!dot)insert(b.querySelector('.art'),el('i','alertDot')).setAttribute('aria-hidden','true');
  if(!alert)dot?.remove();
  b.setAttribute('aria-label',b.itemName+(group?.windows.length>1?' · '+group.windows.length+' 个窗口':'')+(alert?' · 有新提醒':''));
}
function refreshAlerts(){for(const b of $$('.dockitem,.railItem'))updateButton(b,b.group)}
function clearAlertAction(id){
  return cfg.dockAlerts&&alertIds.has(id)&&['check','清除提醒',()=>post('dismissAlert',id)];
}
function dockCapacity(){
  const {dockPx:size,gap}=sizes();
  const extra=2*clamp(size*.4,12,34)+6*gap+57;
  return Math.max(1,Math.min(36,Math.floor((main.clientWidth*.96-extra)/(size+gap))-fixed.length));
}
function runningMenu(e,item,group){
  const exists=map.has(item.id),match=group.matches.find(id=>map.has(id));
  const pinned=cfg.pins?.includes(item.id);
  popup(e,item.name+' · '+group.windows.length+' 个窗口',[
    clearAlertAction(group.id),
    ...group.windows.map(w=>['app',w.title,()=>post('activate',w.id)]),'-',
    exists&&['open','重新启动快捷方式',()=>open(item.id)],
    exists?['pin',pinned?'取消底栏固定':'固定到底栏',()=>pin([item.id],!pinned)]:
      match?['pin','固定到底栏',()=>pin([match],true)]:
      group.canPin&&['pin','添加到桌面面板并固定',()=>post('pinRunning',group.id)],
    exists&&['location','打开文件所在位置',()=>post('locate',item.id)]
  ]);
}
function acceptRunning(apps){
  if(sliding||drag){pendingApps=apps;return}
  // Keep the hovered button in the DOM when only a title or the window order changes.
  const same=apps.length===running.length&&apps.every((a,i)=>{
    const b=running[i];return b.id===a.id&&a.name===b.name&&a.matches.join()===b.matches.join();
  });
  if(same){
    running=apps;
    refreshRail();
    for(const b of $$('.dockitem.running')){
      const group=apps.find(a=>a.id===b.group.id);
      const changed=b===hot&&group?.windows.map(w=>w.id).join()!==b.group.windows.map(w=>w.id).join();
      updateButton(b,group);
      if(changed){cancelPeek();queuePeek(b)}
    }
    return;
  }
  const grew=running.length>0&&apps.some(a=>!running.some(b=>a.id===b.id)&&!a.matches.some(id=>cfg.pins?.includes(id)));
  running=apps;
  if(grew)dockOffset=Number.MAX_SAFE_INTEGER;
  if(!quiet)renderDock();
}
function dockOpen(button){
  if(button.group)post('activate',button.group.windows[0].id);
  else open(button.dataset.id);
}
function renderDock(){
  cancelPeek();
  sliding=false;hot=null;
  const pinned=(cfg.pins||[]).map(id=>map.get(id)).filter(Boolean),max=dockCapacity();
  const pins=pinned.map(item=>({item,group:running.find(a=>a.matches.includes(item.id))}));
  const loose=running.filter(a=>!pins.some(p=>p.group===a)).map(item=>({item,group:item}));
  const all=pins.concat(loose);
  dockOffset=Math.max(0,Math.min(dockOffset,Math.max(0,all.length-max)));
  const before=positions(dock,'.dockitem');dock.replaceChildren();
  function add(item,group){
    const b=insert(dock,el('button','dockitem'));b.dataset.id=item.id;
    b.itemName=item.name;
    b.innerHTML=`<span class="art">${picture(item)}</span>`;
    updateButton(b,group);
    b.onclick=e=>{if(e.detail===0)dockOpen(b)};
    if(item.id==='controlPanel')b.oncontextmenu=e=>{
      e.preventDefault();e.stopPropagation();
      popup(e,'设置',[
        ['gear',item.name,()=>open(item.id)],'-',
        ['tune','栖屿偏好设置',settings],['widgets','组件管理',widgetManager],['info','关于与许可',aboutPanel]
      ]);
    };
    if(group||map.has(item.id))b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();if(b.group)runningMenu(e,item,b.group);else itemMenu(e,item,true)};
  }
  add(fixed[0]);insert(dock,el('i'));
  const next=dir=>{const b=insert(dock,el('button','dockArrow'));b.innerHTML=icon(dir<0?'back':'next',17);b.title='滚动底栏';b.disabled=dir<0?dockOffset===0:dockOffset+max>=all.length;b.onclick=()=>{dockOffset+=dir;renderDock()}};
  if(all.length>max)next(-1);
  all.slice(dockOffset,dockOffset+max).forEach(({item,group},i)=>{
    if(i>0&&i+dockOffset===pins.length)insert(dock,el('i'));
    add(item,group);
  });
  if(all.length>max)next(1);
  if(all.length)insert(dock,el('i'));
  for(const item of fixed.slice(1))add(item);
  syncLaunch();
  motion(dock,'.dockitem',before);
  $('#now').hidden=(innerWidth-dock.offsetWidth)/2<innerWidth*.045+220;
}
function hoverDock(e){
  const bounds=dock.getBoundingClientRect(),x=e.clientX;
  if(x<bounds.left||x>bounds.right||e.clientY<bounds.top-70||e.clientY>bounds.bottom+24){clearDock();return}
  let near=Infinity,hit=null;
  for(const b of $$('.dockitem')){
    const rect=b.getBoundingClientRect(),d=Math.abs(x-rect.left-rect.width/2);
    const k=Math.exp(-Math.pow(d/(rect.width*.92),2));
    const magnify=(space.magnify??34)/100;
    b.style.setProperty('--scale',1+magnify*k);
    b.style.setProperty('--lift',(-k*rect.width*magnify*.9)+'px');
    if(d<near){near=d;hit=b}
  }
  if(hot!==hit){
    cancelPeek();hot?.classList.remove('on');hot=hit;hot?.classList.add('on');
    queuePeek(hot);
  }
}
function clearDock(leave=false){
  cancelPeek(leave);
  hot=null;$$('.dockitem').forEach(b=>{b.classList.remove('on');b.removeAttribute('style')});
}
dock.onpointerdown=e=>{
  cancelPeek();
  if(e.button!==0||!e.target.closest('.dockitem'))return;
  sliding=true;dock.setPointerCapture(e.pointerId);hoverDock(e);
};
dock.onpointermove=e=>{if(!drag){if(e.target.closest('.dockArrow'))clearDock();else hoverDock(e)}};
dock.onpointerleave=()=>{if(!sliding)clearDock(true)};
dock.onpointerup=e=>{
  if(!sliding)return;
  sliding=false;hoverDock(e);
  if(hot)dockOpen(hot);clearDock();
  if(pendingApps){acceptRunning(pendingApps);pendingApps=null}
};
dock.onpointercancel=()=>{sliding=false;clearDock()};
dock.onwheel=e=>{dockOffset+=Math.sign(e.deltaY||e.deltaX);renderDock()};
let wheelAt=-1000;
board.onwheel=e=>{
  if(e.target.closest('nav')){$('nav').scrollLeft+=e.deltaY;return}
  if(performance.now()-wheelAt>235){flip(page+Math.sign(e.deltaY||e.deltaX));wheelAt=performance.now()}
};
function handleKey(e){
  if(e.key==='Escape'){
    cancelPeek();
    if(drag){endDrag(true);return}
    if(!menu.hidden)menu.hidden=true;
    else if(!shade.hidden)closePanel();
    else if(quiet)setQuiet(false);
    else if(query.value){query.value='';query.oninput()}
    else {query.blur();selected.clear();mark()}
    return;
  }
  if(!shade.hidden)return;
  if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();showBoard(true);query.focus();query.select();return}
  if(e.target.closest('#volumes'))return;
  if(e.isComposing)return;
  if(e.key==='F5'){e.preventDefault();post('refresh');notice('正在刷新桌面');return}
  if(e.target===query){if(e.key==='Enter'&&results.length)open(results[0].id);return}
  if(e.key==='PageDown')flip(page+1);if(e.key==='PageUp')flip(page-1);
  if(e.key.startsWith('Arrow')&&e.target.closest('.item')){
    const items=$$('.item'),i=items.indexOf(e.target);
    const dx={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
    items[i+dx]?.focus();
  }
}
function bind(){
  $$('[data-icon]').forEach(b=>b.innerHTML=icon(b.dataset.icon));
  deskInit();initWidgets();updateClock();setInterval(updateClock,15000);
  $('#clear').onclick=()=>{query.value='';query.oninput();query.focus()};
  query.onfocus=()=>showBoard(true);
  query.oninput=()=>{showBoard(true);page=0;selected.clear();renderGrid()};
  $('#add').onclick=e=>addMenu(e);
  $('#layout').onclick=e=>layoutMenu(e);
  $('#settings').onclick=settings;
  $('#brand').onclick=e=>desktopMenu(e);
  $('#gallery').onclick=$('#nowName').onclick=gallery;
  $('#back').onclick=()=>nextWall(-1);$('#next').onclick=()=>nextWall(1);
  $('#restore').onclick=()=>setQuiet(false);
  document.onpointermove=dragMove;document.onpointerup=()=>endDrag(false);
  document.onpointercancel=()=>endDrag(true);
  document.onpointerdown=e=>{
    cancelPeek();
    if(!e.target.closest('#menu'))menu.hidden=true;
    if(e.target===shade)closePanel();
    if(e.target===main){selected.clear();mark()}
  };
  document.ondblclick=e=>{if(e.target===main)setQuiet(!quiet)};
  document.oncontextmenu=e=>{
    e.preventDefault();if(shade.hidden&&!e.target.closest('#menu,input'))desktopMenu(e);
  };
  document.onkeydown=handleKey;
  let resize;
  window.onresize=()=>{clearTimeout(resize);resize=setTimeout(()=>{refreshView();if(current().kind==='art')showWall(cfg.wall,false)},175)};
  window.onblur=()=>{menu.hidden=true;endDrag(true);sliding=false;clearDock()};
}
function receive(msg){
  const insets=msg.type==='work'?msg:msg.work;
  if(insets)for(const k of ['left','top','right','bottom'])main.style[k]=insets[k]/devicePixelRatio+'px';
  switch(msg.type){
    case 'init':
      appVersion=msg.version;appLicense=msg.license;
      space={windows:{},...msg.space};leader=msg.leader??true;
      applyWidgetPlan(msg,true);
      cfg={...defaults,...msg.layout};setLibrary(msg.playlist);covered=msg.covered;preview=msg.preview;
      if(!categories.some(c=>c[0]===cfg.category)&&!activeGroup())cfg.category='all';
      appearance();refreshView();showWall(cfg.wall,false);break;
    case 'spaceCancel':newGroupTarget=null;break;
    case 'widgetPlan':applyWidgetPlan(msg);break;
    case 'sync':syncLayout(msg.layout);break;
    case 'leader':leader=msg.value;schedule();break;
    case 'cross':remoteDrag(msg);break;
    case 'leaveDrag':if(drag?.remote)endDrag(true);break;
    case 'items':acceptEntries(msg.entries);break;
    case 'diskRows':receiveDiskRows(msg);break;
    case 'running':acceptRunning(msg.apps);break;
    case 'alerts':alertIds=new Set(msg.ids);refreshAlerts();break;
    case 'pinAdded':pin([msg.id],true);break;
    case 'added':adding=msg.ids;break;
    case 'work':refreshView();break;
    case 'toast':notice(msg.text);break;
    case 'covered':covered=msg.value;trayHidden=msg.hidden;if(covered)clearDock();pauseMotion();syncClock();if(!covered)updateClock();break;
    case 'playlist':
      setLibrary(msg.playlist);
      if(!playlist.length)cfg.localOnly=false;
      if(msg.current||!wallList().some(v=>v.id===cfg.wall))showWall(msg.current||wallList()[0].id);
      if(!shade.hidden&&$('#choices')){if(msg.current){libraryTab='local';libraryQuery=''}gallery()}
      break;
    case 'panel':msg.value==='settings'?settings():msg.value==='widgets'?widgetManager():gallery();break;
    case 'next':nextWall(1);break;
  }
}
window.addEventListener('error',e=>post('error',(e.message||'未知错误')+' '+e.filename+' '+e.lineno));
window.chrome.webview.addEventListener('message',e=>receive(e.data));
bind();post('ready');
