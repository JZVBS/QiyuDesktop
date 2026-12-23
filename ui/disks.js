'use strict';
const diskNodes=new Map();
let diskRequest=0;
function positionDisks(){
  if(volumes.hidden||quiet||adjusting)return;
  const m=frame(),w=volumes.offsetWidth,head=rectOf($('header')),height=Math.min(263,m.height*.45);
  const edge=head.x,top=head.y+head.h+Math.min(36,m.height*.032);
  const lower=rectOf(dock).y-18;
  let p=space.volumes;
  if(!p){
    const occupied=[$('#calendar'),$('#clock'),...$$('.work-window'),board].filter(n=>!n.hidden).map(rectOf);
    const far=m.width-edge-w;
    const timeArea=rectOf(clockBox);
    const places=[{x:far,y:top},{x:far-w-24,y:top},{x:far,y:lower-height},
      {x:far-w-24,y:Math.max(top,Math.min(lower-height,timeArea.y+timeArea.h+24))},
      {x:far-w-24,y:lower-height},{x:m.width*.5-w*.5,y:m.height*.45}];
    const penalty=p=>occupied.reduce((s,r)=>s+Math.max(0,Math.min(p.x+w,r.x+r.w+20)-Math.max(p.x,r.x-20))*
       Math.max(0,Math.min(p.y+height,r.y+r.h+20)-Math.max(p.y,r.y-20)),0);
    p=places.filter(p=>p.x>edge&&p.y>=top-1).sort((a,b)=>penalty(a)-penalty(b))[0]||places[0];
  }
  const y=clamp(p.y,8,m.height-178);
  const max=Math.max(168,Math.min(m.height*.66,lower-y));
  volumes.style.maxHeight=max+'px';
  place(volumes,{x:p.x,y,w:p.w},false);
}
function bytes(n){
  const gb=n/1073741824;
  return gb>=1024?(gb/1024).toFixed(1)+' TB':gb>=1?gb.toFixed(gb<10?1:0)+' GB':Math.round(n/1048576)+' MB';
}
function forgetRows(node,closeSearch=true){
  if(closeSearch&&node.results){
    clearTimeout(node.results.delayed);forgetRows(node.results);
    diskNodes.delete(node.results.id);node.results=null;
  }
  for(const child of node.children){
    clearTimeout(child.delayed);forgetRows(child);diskNodes.delete(child.id);
  }
  node.children=[];
}
function closeTree(){
  for(const node of diskNodes.values())clearTimeout(node.delayed);
  diskNodes.clear();diskList.replaceChildren();post('diskClose','root');
}
function refreshDrives(){
  if(diskNodes.size)closeTree();
  const root={id:'root',items:diskList,children:[],depth:-1};
  diskNodes.set('root',root);readBranch(root);
}
function hint(target,text,action){
  const msg=insert(target,el(action?'button':'div','diskHint'));
  msg.textContent=text;if(action)msg.onclick=action;
}
function readBranch(node,append=false){
  if(!diskNodes.has(node.id)||!node.items)return;
  if(!append){forgetRows(node,false);node.items.replaceChildren()}
  node.items.querySelector(':scope > .diskHint')?.remove();
  const request=node.request=++diskRequest;
  hint(node.items,node.search?'正在搜索整个盘…':'正在读取…');
  post('diskList',node.id,{request,term:node.search?.value.trim()||'',offset:node.children.length});
}
function collapseBranch(node){
  clearTimeout(node.delayed);node.request=0;
  post('diskClose',node.id);forgetRows(node);
  node.body.remove();node.body=node.items=null;
  node.btn.setAttribute('aria-expanded','false');
}
function toggleBranch(node){
  if(node.body){collapseBranch(node);return}
  node.btn.setAttribute('aria-expanded','true');
  node.body=insert(node.wrap,el('div','branch'));
  if(node.searchId)driveSearch(node);
  node.items=insert(node.body,el('div','diskChildren'));
  readBranch(node);
}
function driveSearch(node){
  const find=insert(node.body,el('label','branchSearch'));
  find.innerHTML=icon('search',14);
  const input=insert(find,el('input'));
  input.maxLength=150;input.placeholder='搜索 '+node.letter.replace(':','')+' 盘中的文件和文件夹';input.spellcheck=false;
  input.setAttribute('aria-label',input.placeholder);input.autocomplete='off';
  const x=insert(find,el('button'));x.innerHTML=icon('x',13);x.title='清空搜索';x.hidden=true;
  const items=insert(node.body,el('div','diskResults'));items.hidden=true;
  const results=node.results={id:node.searchId,depth:node.depth,search:input,children:[],items,letter:node.letter};
  diskNodes.set(results.id,results);
  x.onclick=()=>{input.value='';input.oninput();input.focus()};
  input.oninput=e=>{
    clearTimeout(results.delayed);
    if(results.request)post('diskClose',results.id);
    results.request=0;forgetRows(results);items.replaceChildren();
    const active=!!input.value.trim();
    x.hidden=!input.value;items.hidden=!active;node.items.hidden=active;
    if(!active||e?.isComposing)return;
    results.delayed=setTimeout(()=>readBranch(results),340);
  };
  input.oncompositionend=()=>input.oninput();
  input.onkeydown=e=>{
    e.stopPropagation();
    if(e.isComposing)return;
    if(e.key==='Escape'){
      if(input.value)x.click();else{collapseBranch(node);node.btn.focus()}
    }
    if(e.key==='Enter'&&input.value.trim()){clearTimeout(results.delayed);readBranch(results)}
  };
}
function diskRow(parent,data){
  const drive=data.kind==='drive',file=data.kind==='file';
  const node={...data,children:[],depth:parent.depth+1};
  parent.children.push(node);diskNodes.set(node.id,node);
  const wrap=node.wrap=insert(parent.items,el('div','diskNode node-'+data.kind));
  wrap.style.setProperty('--depth',Math.min(node.depth,6));
  const row=insert(wrap,el('div','diskRow'));
  const btn=node.btn=insert(row,el('button','diskTarget'));
  const name=drive?data.name+' ('+data.letter+')':data.name;
  const reveal=()=>post('diskShow',node.id);
  if(!file){
    btn.setAttribute('aria-expanded','false');
    insert(btn,el('i','disclosure')).innerHTML=icon('next',14);
  }
  if(drive){
    const fraction=clamp(1-data.free/Math.max(1,data.total),0,1);
    const label=insert(btn,el('span','driveLabel'));
    insert(label,el('strong')).textContent=name;
    insert(label,el('small')).textContent=bytes(data.free)+' 可用';
    const meter=insert(label,el('i','diskMeter'));
    meter.style.setProperty('--used',(fraction*100).toFixed(1)+'%');meter.classList.toggle('low',fraction>.9);
    btn.title=name+'　'+bytes(data.free)+' 可用，共 '+bytes(data.total);
  }else{
    insert(btn,el('i','diskGlyph')).innerHTML=file?icon('file',16):'<span class="folder"><i></i></span>';
    const label=insert(btn,el('span'));label.textContent=name;
    if(data.parent!=null){
      const path=parent.letter+'\\'+(data.parent==='.'?'':data.parent);
      insert(label,el('small','drivePath')).textContent=path;
      btn.title=name+' · '+path;
    }else btn.title=file?'在资源管理器中定位 '+name:name;
  }
  btn.onclick=file?reveal:()=>toggleBranch(node);
  const arrow=insert(row,el('button','diskOpen'));arrow.innerHTML=icon('open',14);
  arrow.title=file?'在文件夹中定位':'在资源管理器中打开 '+name;arrow.onclick=reveal;
  row.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();popup(e,name,[
    ['open',file?'在文件夹中定位':'在资源管理器中打开',reveal],
    !file&&['folder',node.body?'收起文件夹':'展开文件夹',()=>toggleBranch(node)],
    !file&&node.body&&['refresh','刷新这一层',()=>{collapseBranch(node);toggleBranch(node)}]
  ])};
}
function receiveDiskRows(msg){
  const node=diskNodes.get(msg.id);
  if(!node||msg.request!==node.request||!node.items)return;
  node.items.querySelector(':scope > .diskHint')?.remove();
  if(msg.error){hint(node.items,msg.error+' · 重试',()=>readBranch(node));return}
  for(const row of msg.rows)diskRow(node,row);
  if(msg.searching)hint(node.items,'正在搜索整个盘…');
  else if(!node.children.length)hint(node.items,node.id==='root'?'未发现可用的本地磁盘':node.search?'未找到匹配的文件或文件夹':'空文件夹');
  if(msg.more)hint(node.items,'显示更多',()=>readBranch(node,true));
  if(node.search)return;
  if(node.id==='root'){positionDisks();return}
  if(!msg.offset){
    const top=node.btn.getBoundingClientRect().top,bounds=diskList.getBoundingClientRect();
    const reveal=Math.min(node.body.offsetHeight+node.btn.offsetHeight,bounds.height*.78);
    const drift=Math.min(top-bounds.top,top+reveal-bounds.bottom);
    if(drift>0)diskList.scrollBy({top:drift,behavior:reduced()?'instant':'smooth'});
  }
}
