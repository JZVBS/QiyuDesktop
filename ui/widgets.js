'use strict';
const rail=document.getElementById('rail'),volumes=document.getElementById('volumes'),diskList=document.getElementById('diskList');
const widgets=[
  ['noDrives','disk','磁盘浏览','按盘搜索，拖左右边缘调宽度'],
  ['noRail','unfold','常用侧栏','拖上下边缘调高度，滚轮浏览应用'],
  ['noClock','clock','桌面时钟','右键切换样式，拖动边缘缩放'],
  ['noCalendar','calendar','月历','切换月份，拖左右边缘调宽度']
];
const widgetKeys={noDrives:'volumes',noRail:'launcher',noCalendar:'calendar',noClock:'clock'};
let displayKey='',widgetPlan={owners:{},displays:[],expanded:false,rail:true};
const localWidget=id=>!!displayKey&&widgetPlan.owners[id]===displayKey;
const visibleWidget=key=>localWidget(widgetKeys[key])&&(key!=='noRail'||widgetPlan.rail);
function syncWidgetFlags(){
  for(const key in widgetKeys)space[key]=!visibleWidget(key);
  space.boardOpen=localWidget('launcher')&&widgetPlan.expanded;
}
function requestWidget(id,target,options={}){
  post('placeWidget',id,{target,...options});
  widgetPlan.owners[id]=target;
  if(id==='launcher')Object.assign(widgetPlan,options);
  syncWidgetFlags();
}
function applyWidgetPlan(msg,initial=false){
  const wasHome=localWidget('launcher');
  if(initial)displayKey=msg.screen;
  widgetPlan=msg.widgets;
  syncWidgetFlags();
  if(initial||msg.id==='clock')Object.assign(space,widgetPlan.clock||{});
  if(initial)return;
  if(wasHome&&!localWidget('launcher')){
    board.getAnimations().forEach(a=>a.cancel());
    rail.getAnimations().forEach(a=>a.cancel());query.blur();
  }
  if(adjusting&&!localWidget(widgetFor(adjusting.key))){
    adjusting.node.classList.remove('adjusting',adjusting.mode);adjusting=null;
  }
  const dest=localWidget(msg.id);
  if(msg.drop&&dest){
    const {box,x,y}=msg.drop,m=frame();
    const pos={w:box.w,h:box.h,x:x/devicePixelRatio-box.dx-m.left,y:y/devicePixelRatio-box.dy-m.top};
    if(msg.id.startsWith('g'))space.windows[msg.id]=pos;
    else space[msg.id==='launcher'?(space.boardOpen?'board':'rail'):msg.id]=pos;
    saveSpace();
  }
  appearance();renderCalendar(true);
  if(quiet){syncLaunch();renderWindows();if(space.noDrives)closeTree()}
  else{arrange();syncWidgets();if(msg.id==='launcher'&&space.boardOpen)renderGrid()}
  if(dest){
    const node=msg.id==='launcher'?(space.boardOpen?board:rail):
      document.getElementById(msg.id.startsWith('g')?'win-'+msg.id:msg.id);
    if(node&&!node.hidden)bringFront(node);
  }
  if(!shade.hidden&&article.classList.contains('manager')){
    const scroll=article.scrollTop,field=document.activeElement?.dataset.field;
    widgetManager();article.scrollTop=scroll;
    if(field)$$('.choiceButton').find(b=>b.dataset.field===field)?.focus({preventScroll:true});
  }
}
function widgetFor(key){return key==='rail'||key==='board'?'launcher':key}
function setWidget(key,on){
  const id=widgetKeys[key];
  if(key==='noRail'){
    requestWidget(id,on?displayKey:widgetPlan.owners.launcher,{rail:on,expanded:on?false:widgetPlan.expanded});
  }else requestWidget(id,on?displayKey:'');
  appearance();renderCalendar(true);arrange();syncWidgets();
  if(key==='noDrives'&&on)bringFront(volumes);
}
function widgetManager(){
  if(quiet)setQuiet(false);
  panel('组件管理','widgets');
  article.classList.add('manager');
  const intro=insert(article,el('div','manageIntro'));
  intro.innerHTML='<span></span><button>'+icon('refresh',14)+'重置本屏位置</button>';
  const here=widgetPlan.displays.find(d=>d.key===displayKey);
  intro.querySelector('span').textContent=widgetPlan.displays.length>1?
    '当前在'+here.name+' · 每个组件只显示一份':'每个组件只显示一份';
  intro.querySelector('button').onclick=()=>{resetSpace();widgetManager()};
  function control(target,key,symbol,name,desc,change){
    const id=widgetKeys[key]||key;
    const row=insert(target,el('div','widgetRow'));
    const btn=insert(row,el('button','widgetOption'));btn.dataset.key=key;btn.setAttribute('role','switch');
    btn.innerHTML=`<i>${icon(symbol,22)}</i><span><strong>${esc(name)}</strong><small>${esc(desc)}</small></span><b class="toggle"><i></i></b>`;
    const active=()=>!!widgetPlan.owners[id]&&(id!=='launcher'||widgetPlan.rail);
    const sync=()=>{
      btn.setAttribute('aria-checked',String(active()));
      btn.querySelector('b').classList.toggle('active',active());
    };
    btn.onclick=()=>{change(!active());sync()};sync();
    if(widgetPlan.displays.length>1){
      const select=insert(row,el('select','widgetScreen'));select.setAttribute('aria-label',name+'所在屏幕');
      select.title='选择屏幕即可移动组件';
      if(!active()&&id!=='launcher'){const off=new Option('已隐藏','');off.disabled=true;select.add(off)}
      for(const d of widgetPlan.displays)select.add(new Option(d.name,d.key));
      select.value=widgetPlan.owners[id]||'';
      select.onchange=()=>{
        if(!select.value)return;
        requestWidget(id,select.value,id==='launcher'?{rail:true}:{});
      };
      choiceButton(select,'monitor-'+id,'display',Array.from(select.options,o=>o.value?'display':'eye'));
    }
  }
  const list=insert(article,el('div','widgetOptions'));
  for(const [key,symbol,name,desc] of widgets)control(list,key,symbol,name,desc,on=>setWidget(key,on));
  const heading=insert(article,el('div','groupHead'));
  heading.innerHTML=`<strong>分类窗口</strong><button>${icon('plus',16)}新建窗口</button>`;
  heading.querySelector('button').onclick=()=>groupEditor(null,[],true);
  for(const group of cfg.groups){
    control(article,group.id,'folder',group.name,group.items.length+' 个项目',on=>{
      if(on)openGroup(group);else closeGroup(group.id);
    });
  }
  if(!cfg.groups.length)insert(article,el('p','note')).textContent='建一个「AI 工具」或「工作资料」窗口，把常用项目拖进去。';
  actionBar([['完成',closePanel,'primary']]);
}
const railItems=document.getElementById('railItems'),railProgress=rail.querySelector('.railProgress');
let railRows=4,railStep=0,railTarget=null,railDelta=0,railWheelAt=0;
function showRailProgress(){
  const height=railItems.clientHeight,total=railItems.scrollHeight;
  railProgress.hidden=total<=height+1;
  if(railProgress.hidden)return;
  const length=Math.max(12,height*height/total);
  railProgress.style.height=length+'px';
  railProgress.style.top=railItems.offsetTop+(height-length)*railItems.scrollTop/(total-height)+'px';
}
function scrollRail(e){
  e.preventDefault();
  const delta=e.deltaY||e.deltaX;
  if(!delta||adjusting||railItems.childElementCount<=railRows)return;
  // Group fine touchpad deltas, while each mouse notch advances one full icon.
  if(e.timeStamp-railWheelAt>160||delta*railDelta<0)railDelta=0;
  railWheelAt=e.timeStamp;
  railDelta+=e.deltaMode?Math.sign(delta)*32:delta;
  if(Math.abs(railDelta)<24)return;
  const start=railTarget??Math.round(railItems.scrollTop/railStep);
  const next=clamp(start+Math.sign(railDelta),0,railItems.childElementCount-railRows);
  railDelta=0;
  if(next===start)return;
  railTarget=next;
  railItems.scrollTo({top:next*railStep,behavior:reduced()?'instant':'smooth'});
}
function layoutRail(rect=space.rail,edge=''){
  const area=workBox(),available=Math.max(1,area.bottom-area.top);
  const side=clamp(Math.min(sizes().dockPx,innerHeight*.061),32,58);
  const gap=clamp(innerHeight*.0155,9,17),chrome=rail.offsetHeight-railItems.offsetHeight;
  const step=side+4+gap,initial=clamp(railItems.childElementCount,1,4);
  const min=Math.min(available,chrome+step*Math.min(2,initial));
  let h=clamp(rect?.h??chrome+step*initial,min,available);
  let y=rect?.y??area.h*.48-h/2;
  if(edge==='topEdge'){
    const bottom=rect.y+rect.h;
    h=Math.min(h,bottom-area.top);y=bottom-h;
  }else if(edge==='bottomEdge')h=Math.min(h,area.bottom-y);
  const rows=Math.max(1,Math.floor((h-chrome+.5)/(side+4+gap*.7)));
  const first=railStep?Math.round(railItems.scrollTop/railStep):0;
  rail.style.setProperty('--rail-art',side+'px');
  rail.style.setProperty('--rail-rows',rows);
  rail.style.height=h+'px';
  y=clamp(y,area.top,area.bottom-h);
  if(rect)place(rail,{x:rect.x,y},false);
  else{rail.style.top=y+'px';rail.style.transform='none'}
  const nextStep=railItems.clientHeight/rows;
  if(railRows!==rows||railStep!==nextStep){
    railRows=rows;railStep=nextStep;railTarget=null;
    railItems.scrollTop=first*railStep;
  }
  showRailProgress();
}
function refreshRail(){
  if(rail.hidden)return;
  const list=railItems;
  const pinned=(cfg.pins||[]).map(id=>map.get(id)).filter(a=>a?.kind==='app');
  const apps=entries.filter(a=>a.kind==='app').sort((a,b)=>priority(a)-priority(b));
  const loose=running.filter(g=>!g.matches.some(id=>map.get(id)?.kind==='app'));
  const picks=[...new Set([...pinned,...apps]),...loose];
  const old=Array.from(list.children);
  if(old.length!==picks.length||old.some((b,i)=>b.dataset.id!==picks[i].id||b.itemName!==picks[i].name)){
    const top=list.scrollTop;
    list.replaceChildren();railTarget=null;
    for(const item of picks){
      const b=insert(list,el('button','railItem'));
      b.itemName=item.name;b.dataset.id=item.id;b.title=item.name;
      b.innerHTML=`<span class="art">${picture(item)}</span>`;
      b.onclick=()=>dockOpen(b);
      b.oncontextmenu=e=>{
        e.preventDefault();e.stopPropagation();
        if(b.group)runningMenu(e,item,b.group);else itemMenu(e,item,true);
      };
    }
    list.scrollTop=top;
  }
  for(const [i,item] of picks.entries()){
    updateButton(list.children[i],running.find(a=>a.id===item.id||a.matches.includes(item.id)));
  }
  if(adjusting?.node!==rail)layoutRail();
}
function syncLaunch(){
  const expanded=!!space.boardOpen;
  board.classList.toggle('folded',!expanded);board.inert=!expanded;
  rail.hidden=expanded||!!space.noRail;
  const b=$('#dock [data-id="launch"]');
  if(b){
    b.setAttribute('aria-expanded',String(expanded));b.setAttribute('aria-controls','board');
    b.itemName=expanded?'收起应用面板':'展开应用面板';
    b.setAttribute('aria-label',b.itemName);
  }
  refreshRail();
}
function showBoard(expanded){
  if(quiet)setQuiet(false);
  if(!!space.boardOpen===expanded)return;
  const launch=$('#dock [data-id="launch"]');
  board.getAnimations().forEach(a=>a.cancel());rail.getAnimations().forEach(a=>a.cancel());
  if(!expanded){query.blur();selected.clear();mark()}
  requestWidget('launcher',displayKey,{expanded});
  syncLaunch();saveSpace();
  if(expanded){bringFront(board);renderGrid()}else if(!rail.hidden)bringFront(rail);
  if(reduced())return;
  if(launch)bounce(launch.querySelector('.art'));
  const source=space.noRail?launch:rail;
  const wasHidden=source?.hidden;
  if(wasHidden)source.hidden=false;
  const a=source?.getBoundingClientRect(),b=board.getBoundingClientRect();
  if(wasHidden)source.hidden=true;
  const dx=a?a.x+a.width/2-b.x-b.width/2:-b.width*.42,dy=a?a.y+a.height/2-b.y-b.height/2:0;
  const frames=[
    {translate:`${dx}px ${dy}px`,scale:'.1 .38',opacity:0,visibility:'visible',offset:0},
    {translate:`${dx*.27}px ${dy*.27}px`,scale:'.78 .94',opacity:.88,visibility:'visible',offset:.39},
    {translate:'0 0',scale:'1.015 1.008',opacity:1,visibility:'visible',offset:.76},
    {translate:'0 0',scale:'1',opacity:1,visibility:'visible'}
  ];
  board.animate(frames,{duration:expanded?355:265,easing:expanded?'cubic-bezier(.16,.75,.31,1)':'cubic-bezier(.6,0,.73,.5)',direction:expanded?'normal':'reverse'});
  if(!expanded&&!rail.hidden)rail.animate([{opacity:0,scale:'.72 .8'},{opacity:1,scale:'1 1'}],
    {delay:110,duration:255,fill:'backwards',easing:'cubic-bezier(.16,1.48,.38,1)'});
}
function syncWidgets(){
  if(quiet)return;
  syncLaunch();
  volumes.hidden=!!space.noDrives;
  if(volumes.hidden){if(diskNodes.size)closeTree();return}
  if(!diskNodes.size)refreshDrives();
  positionDisks();
}
function initWidgets(){
  $('#computer').onclick=()=>open('computer');
  $('#windows').onclick=widgetManager;
  $('#windows').oncontextmenu=e=>{e.preventDefault();e.stopPropagation();windowMenu(e)};
  $('#fold').onclick=()=>showBoard(false);
  $('#unfold').onclick=()=>showBoard(true);
  decorate(rail,'rail',$('.railHandle'));
  rail.addEventListener('wheel',scrollRail,{passive:false});
  railItems.onscroll=showRailProgress;
  railItems.onscrollend=()=>{railTarget=null};
  decorate(volumes,'volumes',$('.diskHead'));
  $('#diskRefresh').onclick=refreshDrives;
  $('#diskMore').onclick=e=>popup(e,'磁盘浏览',[
    ['laptop','打开我的电脑',()=>open('computer')],
    ['fold','收起全部文件夹',refreshDrives],
    ['widgets','组件管理',widgetManager],
    ['x','隐藏磁盘浏览',()=>setWidget('noDrives',false)]
  ]);
}
