'use strict';
function popup(e,title,actions){
  closeChoices();
  cancelPeek();
  menu.replaceChildren();menu.hidden=false;
  menu.scrollTop=0;
  if(title)insert(menu,el('div','menuTitle')).textContent=title;
  for(const action of actions){
    if(!action)continue;
    if(action==='-'){insert(menu,el('hr'));continue}
    if(action instanceof Node){menu.append(action);continue}
    const [symbol,label,fn,marked]=action;
    const b=insert(menu,el('button'));
    b.classList.toggle('marked',!!marked);
    if(symbol==='bin'||symbol==='exit')b.classList.add('warn');
    b.innerHTML=icon(symbol,17)+`<span>${esc(label)}</span>`+(marked?icon('check',16):'');
    b.onclick=ev=>{menu.hidden=true;fn(ev)};
  }
  const trigger=e.currentTarget?.getBoundingClientRect?.();
  const x=e.clientX||trigger?.left||18,y=e.clientY||trigger?.bottom||18;
  menu.style.left=clamp(x-15,10,innerWidth-menu.offsetWidth-10)+'px';
  menu.style.top=clamp(y+7,10,innerHeight-menu.offsetHeight-10)+'px';
  menu.style.transformOrigin=(x>innerWidth*.65?'90%':'10%')+' '+(y>innerHeight*.6?'95%':'5%');
  if(!reduced())menu.animate([{opacity:0,scale:'.955'},{opacity:1,scale:'1'}],{duration:180,easing:'cubic-bezier(.18,1.36,.34,1)'});
}
function segment(labels,current,change){
  const box=el('div','segment');
  labels.forEach((label,i)=>{
    const b=insert(box,el('button',current===i?'active':''));b.textContent=label;
    b.setAttribute('aria-pressed',String(current===i));
    b.onclick=()=>{for(const n of box.children){n.classList.toggle('active',n===b);n.setAttribute('aria-pressed',String(n===b))}change(i)};
  });
  return box;
}
function desktopMenu(e){
  popup(e,'栖屿桌面',[
    ['widgets','组件管理与分类窗口',widgetManager],
    ['eye',quiet?'显示桌面图标':'专注模式',()=>setQuiet(!quiet)],
    ['refresh','刷新桌面',()=>{post('refresh');notice('正在刷新桌面')}],
    ['folder','打开桌面文件夹',()=>open('desktop')],['laptop','此电脑',()=>open('computer')],'-',
    ['wall','壁纸库',gallery],['gear','偏好设置',settings],['info','关于与许可',aboutPanel],'-',
    ['exit','退出并恢复原桌面',()=>post('exit')]
  ]);
}
function addMenu(e){
  popup(e,'添加到栖屿',[
    ['app','新建分类窗口',()=>groupEditor(null,[],true)],
    ['tag','新建分类',()=>groupEditor()],
    ...cfg.groups.map(g=>['folder',g.name,()=>choose(g.id),g.id===cfg.category]),
    activeGroup()&&['edit','管理当前分类',()=>groupEditor(activeGroup())],'-',
    ['plus','添加文件或应用',()=>post('pick','files')],['folder','添加文件夹',()=>post('pick','folder')]
  ]);
}
function layoutMenu(e){
  popup(e,'默认图标大小',[
    segment(['小','中','大','智能'],cfg.size,k=>{cfg.size=k;save();renderGrid();renderWindows()}),
    ['tune','调整图标与底栏大小',settings],
    ['refresh','统一全部图标大小',()=>{cfg.sizes={};save();renderGrid()}],'-',
    ['grid','智能排列',()=>{cfg.sort='smart';save();renderGrid()},cfg.sort==='smart'],
    ['file','按名称排列',()=>{cfg.sort='name';save();renderGrid()},cfg.sort==='name'],
    ['edit','手动排列',()=>{if(cfg.sort!=='manual')cfg.order=sorted().map(a=>a.id);cfg.sort='manual';save();renderGrid();notice('拖动图标即可调整顺序')},cfg.sort==='manual']
  ]);
}
function itemMenu(e,item,fromDock=false,owner=''){
  if(!selected.has(item.id)||fromDock){selected=new Set([item.id]);mark()}
  const ids=[...selected],multi=ids.length>1,pinned=ids.every(id=>cfg.pins?.includes(id));
  const title=multi?`已选择 ${ids.length} 项`:item.name;
  const groups=ev=>popup(ev,'加入或移出分类',[
    ...cfg.groups.map(g=>{
      let inGroup=ids.every(id=>g.items.includes(id));
      return ['tag',g.name,()=>assign(g,ids,!inGroup),inGroup];
    }),
    ['plus','新建分类并加入',()=>groupEditor(null,ids)]
  ]);
  popup(e,title,[
    fromDock&&clearAlertAction(item.id),
    !multi&&['open','打开',()=>open(item.id)],
    !multi&&['location','打开文件所在位置',()=>post('locate',item.id)],
    ['pin',pinned?'取消底栏固定':'固定到底栏',()=>pin(ids,!pinned)],
    ['tag','管理所属分类',groups],
    owner?['x','移出这个窗口',()=>assign(cfg.groups.find(g=>g.id===owner),ids,false)]:activeGroup()&&['x','移出当前分类',()=>assign(activeGroup(),ids,false)],
    !multi&&item.extra&&['bin','移除外部引用',()=>{post('removeExtra',item.id);selected.clear();notice('已移除引用，原文件仍在原处')}],'-',
    segment(['默认','小','中','大'],(cfg.sizes[item.id]??-1)+1,v=>{
      for(let id of ids){if(!v)delete cfg.sizes[id];else cfg.sizes[id]=v-1}
      save();renderGrid();renderWindows();menu.hidden=true;
    })
  ]);
}
function groupMenu(e,g){
  popup(e,g.name,[['app','在独立窗口打开',()=>openGroup(g)],['edit','编辑分类',()=>groupEditor(g)],['plus','添加文件或应用',()=>{choose(g.id);post('pick','files')}],['bin','解散分类',()=>removeGroup(g)]]);
}
function assign(group,ids,add){
  if(add)group.items=[...new Set([...group.items,...ids])];
  else group.items=group.items.filter(id=>!ids.includes(id));
  save();selected.clear();renderGrid();renderWindows();notice((add?'已加入「':'已移出「')+group.name+'」');
}
function panel(title,symbol,wide=false){
  closeChoices();
  cancelPeek();
  releaseCovers();
  menu.hidden=true;shade.hidden=false;
  article.className='frost'+(wide?' wide':'');
  article.innerHTML=`<h2>${icon(symbol,21)}<span id="panelName">${esc(title)}</span><button title="关闭" aria-label="关闭" class="small">${icon('x',17)}</button></h2>`;
  $('h2 button').onclick=closePanel;
  article.scrollTop=0;
}
function closePanel(){closeChoices();releaseCovers();shade.hidden=true;article.replaceChildren()}
function actionBar(actions){
  const div=insert(article,el('div','actions'));
  for(const [label,fn,cls,symbol] of actions.filter(Boolean)){
    const b=insert(div,el('button','btn '+(cls||'')));b.innerHTML=(symbol?icon(symbol,16):'')+esc(label);b.onclick=fn;
  }
}
function groupEditor(group=null,ids=[],floating=false){
  panel(group?'编辑分类':floating?'新建分类窗口':'新建分类',floating?'app':'tag');
  const field=insert(article,el('input'));field.id='groupName';field.placeholder='例如　创作、工作、常用工具';field.maxLength=16;
  field.value=group?.name||'';
  if(floating){
    field.placeholder='输入窗口名称，例如 AI 工具';
    insert(article,el('p','note')).textContent='从主面板拖入应用、文件或文件夹。拖动标题栏可以移动窗口。';
  }
  const submit=()=>{
    const name=field.value.trim();
    if(!name||cfg.groups.some(g=>g!==group&&g.name===name)||categories.some(c=>c[1]===name)){notice('请输入不重复的分类名称');field.focus();return}
    if(!group){group={id:'g'+Date.now(),name,items:ids};cfg.groups.push(group)}
    group.name=name;closePanel();
    if(floating){save();tabs();openGroup(group)}
    else {choose(group.id);renderWindows()}
  };
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit()};
  actionBar([group&&['解散分类',()=>removeGroup(group),'danger'],['取消',closePanel],['完成',submit,'primary']]);
  field.focus();field.select();
}
function removeGroup(g){
  panel('解散「'+g.name+'」','tag');
  insert(article,el('p','note')).textContent='分类标签将会移除，文件和应用仍会保留在「全部」中。';
  actionBar([['取消',closePanel],['解散分类',()=>{cfg.groups=cfg.groups.filter(v=>v!==g);delete space.windows[g.id];saveSpace();closePanel();choose('all');renderWindows()},'danger']]);
}
function row(title,description='',element=null){
  const line=insert(article,el('div','row'));
  line.innerHTML=`<span>${esc(title)}${description?'<small>'+esc(description)+'</small>':''}</span>`;
  if(element)line.append(element);return line;
}
function toggle(key,title,description,extra=null){
  const b=el('button','toggle');b.innerHTML='<i></i>';b.setAttribute('role','switch');b.title=title;
  const sync=()=>{b.classList.toggle('active',cfg[key]);b.setAttribute('aria-checked',String(cfg[key]))};
  sync();b.onclick=()=>{cfg[key]=!cfg[key];sync();appearance();save();extra?.()};
  row(title,description,b);
}

function fineRange(line,id,label,{min,max,step=1,value},change,commit,format=v=>v+'%'){
  const wrap=insert(line,el('div','lightRail'));
  const slider=insert(wrap,el('input'));slider.type='range';
  slider.id='scale-'+id;slider.setAttribute('aria-label',label);
  slider.min=min;slider.max=max;slider.step=step;
  const output=insert(line,el('output'));output.htmlFor=slider.id;
  const sync=v=>{
    slider.value=v;
    const n=Number(slider.value),p=(n-min)/(max-min);
    wrap.style.setProperty('--fraction',p);
    output.innerHTML=format(n);
    slider.setAttribute('aria-valuetext',output.innerText);
  };
  sync(value);
  slider.oninput=()=>{sync(slider.value);change(Number(slider.value))};
  slider.onchange=commit;
  slider.ondblclick=()=>{sync(value);change(Number(slider.value));commit()};
  return sync;
}
function aboutPanel(){
  panel('关于与许可','info');
  article.classList.add('about');
  const head=insert(article,el('div','aboutBrand'));
  head.innerHTML=`<i>${$('#brand svg').outerHTML}</i><div><strong>栖屿桌面</strong><small>作者　机智V博士</small></div><span>v${esc(appVersion)}</span>`;
  const intro=insert(article,el('p','aboutSummary'));
  intro.textContent='非商用可免费使用、修改和分享。分享时请保留署名和许可。商用前须联系作者，取得书面授权并署名「机智V博士」。';
  const contact=insert(article,el('div','aboutContact'));
  contact.innerHTML='<div><small>抖音</small>机智V博士</div><div><small>手机</small>13168875316</div>';
  const details=insert(article,el('details','aboutTerms'));
  insert(details,el('summary')).textContent='查看完整许可协议';
  insert(details,el('div')).textContent=appLicense;
  actionBar([['完成',closePanel,'primary']]);
}
function settings(){
  panel('偏好设置','gear');
  article.classList.add('sizing');
  const heading=insert(article,el('div','sizeHead'));
  heading.innerHTML='<strong>图标与底栏</strong><small>仅调整本屏</small>';
  const reset=insert(heading,el('button'));reset.innerHTML=icon('refresh',14)+'恢复默认';
  const controls=[];
  let clearHover;
  for(const [key,label,unit,min,max,step] of [
    ['icons','桌面图标','unit',50,130,5],['bar','底部 Tab 栏','dockPx',50,130,5],
    ['spacing','底栏图标间距','gap',50,170,5],['magnify','悬停放大',null,0,60,1]
  ]){
    const line=row(label),get=sizes();
    const fmt=v=>{
      const pixels=key==='icons'?v*clamp(innerHeight*.056,41,72)/100:
        key==='bar'?v*(innerHeight<=690?40:clamp(innerHeight*.056,44,69))/100:
        v*clamp(innerHeight*.0135,8,20)*sizes().bar/10000;
      return `${v}%${unit?' <small>'+Math.round(pixels)+' px</small>':''}`;
    };
    const sync=fineRange(line,key,label,{min,max,step,value:get[key]},v=>{
      space[key]=v;updateSizes();
      if(key==='magnify'){
        const items=$$('.dockitem'),b=items[Math.floor(items.length/2)];
        if(b){const r=b.getBoundingClientRect();hoverDock({clientX:r.x+r.width*.5,clientY:r.y+r.height*.5});clearTimeout(clearHover);clearHover=setTimeout(clearDock,620)}
      }else if(key==='icons'){renderGrid();renderWindows()}
      else{renderDock();if(key==='bar')controls[2]?.()}
    },saveSpace,fmt);
    controls.push(()=>sync(sizes()[key]));
  }
  reset.onclick=()=>{
    space.icons=space.bar=space.spacing=100;space.magnify=34;
    controls.forEach(s=>s());refreshView();saveSpace();
  };
  const appearanceHead=insert(article,el('div','sizeHead'));
  appearanceHead.innerHTML='<strong>桌面外观</strong><small>所有屏幕</small>';
  row('图标样式','',segment(['小','中','大','智能'],cfg.size,v=>{cfg.size=v;save();renderGrid();renderWindows()}));
  fineRange(row('面板深浅'),'glass','面板深浅',{min:15,max:85,value:cfg.glass*100},v=>{cfg.glass=v/100;appearance()},save);
  fineRange(row('壁纸遮光'),'dim','壁纸遮光',{min:0,max:65,value:cfg.shade??0},v=>{cfg.shade=v;appearance()},save);
  const manage=el('button','btn');manage.textContent='组件管理';manage.onclick=widgetManager;
  row('桌面组件','管理时钟、日历、磁盘浏览和常用侧栏的显示位置',manage);
  toggle('single','单击打开图标','关闭时双击打开。底栏始终单击或滑选打开。');
  toggle('dockPreview','底栏窗口预览','悬停查看缩略图，单击卡片切换窗口。',cancelPeek);
  toggle('dockAlerts','底栏提醒红点','根据窗口闪烁或标题中的未读数提示。部分应用仅在托盘提醒。',refreshAlerts);
  toggle('smartPause','自动节能','屏幕被最大化窗口遮住时暂停该屏的动态壁纸',pauseMotion);
  insert(article,el('p','note')).textContent='按住 Ctrl 多选图标，拖到分类或底栏即可加入。滚轮翻页，双击空白处切换专注模式。快捷方式箭头默认隐藏，原桌面文件不受影响。';
  actionBar([['关于与许可',aboutPanel,'','info'],['暂时隐藏',()=>{closePanel();post('hide')}],['壁纸库',gallery,'','wall'],['完成',closePanel,'primary']]);
}
