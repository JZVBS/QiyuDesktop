'use strict';
// Per-display furniture is separate from the shared item, pin and wallpaper model.
let space={windows:{}},leader=true,adjusting=null,stack=2,monthShift=0,calendarStamp='',newGroupTarget=null;
const frame=()=>main.getBoundingClientRect();
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const saveSpace=()=>post('space',undefined,{space});
function rectOf(node){
  const r=node.getBoundingClientRect(),m=frame();
  return {x:r.x-m.x,y:r.y-m.y,w:r.width,h:r.height};
}
const widthWidget=key=>key==='volumes'||key==='calendar';
function minWidgetWidth(key){
  if(key==='volumes')return 268;
  if(innerHeight<=615)return 204;
  if(innerHeight<=850||innerWidth<=1300)return 220;
  // Leave enough room for seven square date cells, padding and the border.
  return Math.ceil(7*clamp(innerWidth*.0192,24,34)+2*clamp(innerWidth*.0125,15,24)+3);
}
function place(node,rect,resize){
  const {width,height}=frame();
  if(widthWidget(node.id)&&rect.w){
    node.style.width=Math.min(width-16,Math.max(rect.w,minWidgetWidth(node.id)))+'px';
  }else if(resize){
    node.style.width=clamp(rect.w,node===board?Math.min(width-16,365):Math.min(width-16,287),width-16)+'px';
    node.style.height=clamp(rect.h,node===board?270:185,height-16)+'px';
  }
  node.style.left=clamp(rect.x,8,width-node.offsetWidth-8)+'px';
  node.style.top=clamp(rect.y,8,height-node.offsetHeight-8)+'px';
  node.style.transform='none';
}
function bringFront(node){
  $$('.movable.front').forEach(n=>n.classList.remove('front'));node.classList.add('front');
  node.style.zIndex=String(++stack);
}
function decorate(node,key,handle,resizable=false){
  node.classList.add('movable');
  node.dataset.panel=key;
  function begin(e,mode){
    if(e.button!==0||drag||e.target.closest('button,input,select,.item'))return;
    e.preventDefault();e.stopPropagation();
    const start=rectOf(node);
    adjusting={node,key,mode,start,x:e.clientX,y:e.clientY};
    node.classList.add('adjusting',mode);node.setPointerCapture(e.pointerId);
    bringFront(node);
  }
  node.addEventListener('pointerdown',()=>bringFront(node),true);
  handle.classList.add('grip');
  handle.addEventListener('pointerdown',e=>begin(e,'move'));
  if(node===rail||widthWidget(key)){
    const vertical=node===rail;
    for(const side of vertical?['topEdge','bottomEdge']:['leftEdge','rightEdge']){
      const edge=insert(node,el('div',(vertical?'railEdge ':'widthEdge ')+side));
      edge.title=vertical?'拖动调整侧栏高度':'拖动调整宽度';
      edge.addEventListener('pointerdown',e=>begin(e,side));
    }
  }
  if(resizable){
    for(const side of ['ne','se']){
      const corner=insert(node,el('div','corner '+side));
      corner.title='拖动调整窗口宽度和高度';
      corner.addEventListener('pointerdown',e=>begin(e,side));
      corner.ondblclick=e=>{e.stopPropagation();if(node===board)resetBoard()};
      corner.innerHTML='<i></i>';
    }
  }
}
function moveFurniture(e){
  if(!adjusting)return;
  const {node,mode,start,x,y}=adjusting,dx=e.clientX-x,dy=e.clientY-y;
  if(!adjusting.changed&&Math.hypot(dx,dy)<2)return;
  adjusting.changed=true;
  if(mode==='clockResize'){resizeClock(e);return}
  const r={...start},m=frame();
  if(node===rail){
    if(mode==='move'){r.x+=dx;r.y+=dy}
    else if(mode==='topEdge'){r.y+=dy;r.h-=dy}
    else r.h+=dy;
    layoutRail(r,mode);return;
  }
  if(mode==='move'){r.x+=dx;r.y+=dy}
  else if(widthWidget(node.id)){
    const left=mode==='leftEdge',right=start.x+start.w;
    const max=left?right-8:m.width-start.x-8;
    r.w=clamp(start.w+(left?-dx:dx),Math.min(minWidgetWidth(node.id),max),max);
    if(left)r.x=right-r.w;
  }
  else{
    const min=node===board?Math.max(270,Math.min(338,innerHeight*.24)):185;
    r.w=clamp(start.w+dx,node===board?365:287,m.width-start.x-8);
    if(mode==='ne'){
      r.y=clamp(start.y+dy,8,start.y+start.h-min);r.h=start.y+start.h-r.y;
    }else r.h=clamp(start.h+dy,min,m.height-start.y-8);
  }
  const variable=node===board||node.classList.contains('work-window');
  if(node===board)node.classList.add('sized');
  place(node,r,variable);
  if(node===board&&mode!=='move')renderGrid();
}
function finishFurniture(event){
  if(!adjusting)return;
  const {node,key,mode,changed,start,x,y}=adjusting;
  node.classList.remove('adjusting',mode);adjusting=null;
  if(!changed)return;
  if(event?.type==='pointerup'&&mode==='move'&&
    (event.clientX<0||event.clientX>=innerWidth||event.clientY<0||event.clientY>=innerHeight)){
    const r=frame();
    place(node,start,key==='board'||key.startsWith('g'));
    post('moveWidget',widgetFor(key),{box:{w:start.w,h:start.h,dx:x-start.x-r.x,dy:y-start.y-r.y}});
    return;
  }
  const area=rectOf(node);
  if(key.startsWith('g'))space.windows[key]=area;
  else space[key]=area;
  if(node===volumes || (!space.volumes && (node===clockBox || key==='calendar')))positionDisks();
  saveSpace();
}
function resetBoard(){
  delete space.board;board.removeAttribute('style');board.classList.remove('sized');
  renderGrid();saveSpace();
}
function resetSpace(){
  for(const key of ['clock','calendar','volumes','rail','board'])delete space[key];
  space.windows={};syncWidgetFlags();saveSpace();
  for(const node of [board,$('#clock'),$('#calendar'),rail,volumes])node.removeAttribute('style');
  board.classList.remove('sized');appearance();renderCalendar(true);refreshView();
}
function arrange(){
  if(quiet||adjusting)return;
  if(space.board){board.classList.add('sized');place(board,space.board,true)}
  for(const id of ['clock','calendar'])if(space[id]&&!$('#'+id).hidden)place($('#'+id),space[id],false);
  renderWindows();
}
function deskInit(){
  decorate(board,'board',$('.boardTop'),true);
  decorate($('#clock'),'clock',$('#clock'));
  initClock();
  const cal=insert(main,el('section','frost'));cal.id='calendar';
  cal.innerHTML='<div class="calHead"></div><div class="calDays"></div>';
  decorate(cal,'calendar',cal);
  document.addEventListener('pointermove',moveFurniture);
  document.addEventListener('pointerup',finishFurniture);
  document.addEventListener('pointercancel',finishFurniture);
  window.addEventListener('blur',finishFurniture);
  $('#date').ondblclick=e=>{e.stopPropagation();monthShift=0;setWidget('noCalendar',true);bringFront(cal)};
}
function renderCalendar(force=false){
  const cal=$('#calendar');if(!cal)return;
  cal.hidden=!visibleWidget('noCalendar');
  if(cal.hidden)return;
  let today=new Date(),year=today.getFullYear(),month=today.getMonth();
  const stamp=today.toDateString()+'/'+monthShift;
  if(!force&&calendarStamp===stamp)return;
  calendarStamp=stamp;
  const first=new Date(year,month+monthShift,1),last=new Date(year,month+monthShift+1,0);
  const head=$('.calHead');
  head.innerHTML=`<strong>${first.getFullYear()} 年 ${first.getMonth()+1} 月</strong>`;
  for(const [action,key,title] of [[-1,'back','上个月'],[0,'','回到今天'],[1,'next','下个月']]){
    const b=insert(head,el('button'));b.innerHTML=key?icon(key,15):'今';b.title=title;
    b.onclick=()=>{monthShift=action?monthShift+action:0;renderCalendar(true)};
  }
  const days=$('.calDays');days.innerHTML=Array.from('一二三四五六日').map(d=>'<small>'+d+'</small>').join('');
  const pad=(first.getDay()+6)%7;
  for(let i=1-pad;i<=42-pad;i++){
    const date=new Date(year,month+monthShift,i);
    let item=insert(days,el('span'));item.textContent=date.getDate();
    if(i<=0||i>last.getDate())item.classList.add('outside');
    else if(date.toDateString()===today.toDateString())item.classList.add('today');
  }
  if(space.calendar)place(cal,space.calendar,false);
}
function toggleCalendar(){
  setWidget('noCalendar',!visibleWidget('noCalendar'));
}
function windowMenu(e){
  popup(e,'桌面窗口与组件',[
    ['plus','新建分类窗口',()=>groupEditor(null,[],true)],
    ...cfg.groups.map(g=>['folder',g.name,()=>openGroup(g),localWidget(g.id)]),'-',
    ['widgets','组件管理',widgetManager],
    ['clock',visibleWidget('noClock')?'隐藏时钟':'显示时钟',()=>setWidget('noClock',!visibleWidget('noClock')),visibleWidget('noClock')],
    ['grid',space.noCalendar?'显示日历':'隐藏日历',toggleCalendar,!space.noCalendar],
    ['refresh','恢复本屏默认布局',resetSpace]
  ]);
}
function groupRect(id){
  const m=frame(),n=$$('.work-window').length,base=rectOf(board);
  const w=clamp(m.width*.232,310,480),h=clamp(m.height*.318,220,395);
  return space.windows[id]??={x:Math.min(m.width-w-22,base.x+base.w+26)+(n%4)*24,
    y:Math.min(m.height-h-116,Math.max(base.y,m.height*.39))+(n%4)*25,w,h};
}
function openGroup(group){
  if(quiet)setQuiet(false);
  requestWidget(group.id,displayKey);
  groupRect(group.id);saveSpace();renderWindows();
  const win=document.getElementById('win-'+group.id);if(win){bringFront(win);bounce(win)}
}
function closeGroup(id){
  requestWidget(id,'');renderWindows();
}
function renderWindows(){
  $$('.work-window').forEach(win=>{
    const id=win.dataset.panel;
    if(!localWidget(id)||!cfg.groups.some(g=>g.id===id))win.remove();
  });
  if(quiet||adjusting)return;
  for(const group of cfg.groups){
    if(!localWidget(group.id))continue;
    const box=groupRect(group.id);
    let win=document.getElementById('win-'+group.id);
    if(!win){
      win=el('section','work-window frost');win.id='win-'+group.id;main.insertBefore(win,dock);
      win.innerHTML=`<div class="wnHead">${icon('folder',19)}<strong></strong><small></small><button class="small more" title="管理窗口">${icon('more',17)}</button><button class="small close" title="关闭窗口，保留分类">${icon('x',17)}</button></div><div class="miniGrid"></div>`;
      decorate(win,group.id,win.querySelector('.wnHead'),true);
    }
    const close=()=>closeGroup(group.id);
    const menuFn=e=>{
      e.preventDefault();e.stopPropagation();
      popup(e,group.name,[
        ['edit','重命名窗口',()=>groupEditor(group)],
        ['plus','添加文件或应用',()=>{newGroupTarget=group.id;post('pick','files')}],
        ['folder','添加文件夹',()=>{newGroupTarget=group.id;post('pick','folder')}],
        ['tag','在主面板查看',()=>choose(group.id)],['x','关闭窗口',close],
        ['bin','解散分类',()=>removeGroup(group)]
      ]);
    };
    win.querySelector('.close').onclick=close;win.querySelector('.more').onclick=menuFn;win.oncontextmenu=menuFn;
    win.querySelector('strong').textContent=group.name;
    const list=group.items.map(id=>map.get(id)).filter(Boolean);
    win.querySelector('small').textContent=list.length;
    place(win,box,true);
    const wrap=win.querySelector('.miniGrid'),scroll=wrap.scrollTop;
    wrap.replaceChildren();
    if(!list.length)wrap.innerHTML=`<div class="empty">${icon('plus',25)}<span>拖动图标到这里</span></div>`;
    const unit=clamp(innerHeight*.046,40,57)*sizes().icons/100;
    for(const a of list)tile(wrap,a,unit,Math.max(74,unit*1.25),group.id);
    wrap.scrollTop=scroll;
  }
}
function syncLayout(next){
  const before=cfg,category=cfg.category;
  cfg={...defaults,...next,category};
  if(!activeGroup()&&!categories.some(c=>c[0]===cfg.category))cfg.category='all';
  if(cfg.wall!==before.wall)showWall(cfg.wall,false);
  if(cfg.interval!==before.interval)schedule();
  pauseMotion();appearance();refreshView();
}
