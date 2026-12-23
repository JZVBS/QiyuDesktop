'use strict';
const builtins=[
  ['lake','落日镜湖','涟漪'],['jade','青山薄雾','云水'],['night','星夜泊舟','流星'],
  ['orbit','星环漫游','3D 轨道'],['highway','霓虹山谷','3D 飞驰'],['aurora','极光雪原','风雪'],
  ['koi','锦鲤清池','游鱼'],['drift','云海远航','热气球'],['abyss','深海微光','水母'],
  ['rain','夜雨街灯','雨景'],['silk','流彩丝绸','流光'],['dune','绯霞沙丘','风沙']
].map(([id,name,tag])=>({id,name,kind:'art',tag}));
let systemPhotos=[];
function setLibrary(files){
  systemPhotos=files.filter(f=>f.system);playlist=files.filter(f=>!f.system);
}
const wallList=()=>[...builtins,...playlist,...systemPhotos];
const current=()=>wallList().find(v=>v.id===cfg.wall)||builtins[0];
const thumbnails={};
let generation=0,sleeping=false;
function schedule(){
  clearInterval(timer);
  if(leader&&cfg.interval>0&&!sleeping)timer=setInterval(()=>{if(shade.hidden)nextWall(1)},cfg.interval*1000);
}
function pauseMotion(){
  const paused=cfg.paused||trayHidden||(cfg.smartPause&&covered);
  document.body.classList.toggle('paused',paused);
  pauseWorld(paused);
  const movie=$('#wall video');
  if(movie){if(paused)movie.pause();else movie.play().catch(()=>{})}
  const frame=$('#wall iframe');
  if(frame){
    // Isolated HTML can run timers independently. Unload it while the desktop is covered.
    const hidden=trayHidden||(cfg.smartPause&&covered);
    if(hidden&&frame.getAttribute('src'))frame.removeAttribute('src');
    if(!hidden&&!frame.getAttribute('src'))frame.src=current().url;
  }
  if(sleeping!==paused){sleeping=paused;schedule()}
}
function showWall(id,persist=true){
  disposeWorld();
  const scene=wallList().find(v=>v.id===id)||builtins[0];
  if(scene.kind==='art'||scene.system)cfg.localOnly=false;
  cfg.wall=scene.id;
  if(persist)save();
  $('#nowName').innerHTML=icon(scene.kind==='video'?'video':'wall',16)+'<span>'+esc(scene.name)+'</span>';
  const wrapper=$('#wall'),layer=el('div','scene'),serial=++generation;
  const paintFallback=()=>{if(!layer.querySelector('canvas')){const canvas=el('canvas');canvas.width=1250;canvas.height=720;landscape(canvas,'lake');layer.append(canvas)}};
  const fail=()=>{
    if(serial!==generation)return;
    layer.replaceChildren();paintFallback();
    notice('壁纸不可用，请检查文件或媒体编码');
  };
  if(scene.kind==='art')startWorld(layer,scene.id);
  else{
    const media=el(scene.kind==='video'?'video':scene.kind==='image'?'img':'iframe');
    media.onerror=fail;
    if(scene.kind==='html'){
      media.setAttribute('sandbox','allow-scripts');media.setAttribute('referrerpolicy','no-referrer');media.tabIndex=-1;
      paintFallback();
    }
    if(scene.kind==='video'){media.muted=true;media.loop=true;media.playsInline=true;media.preload='auto'}
    if(scene.kind!=='html'||!(trayHidden||(cfg.smartPause&&covered)))media.src=scene.url;
    layer.append(media);
  }
  const previous=wrapper.firstElementChild;
  wrapper.append(layer);
  if(previous){
    previous.querySelector('video')?.pause();previous.querySelector('iframe')?.remove();previous.remove();
  }
  pauseMotion();schedule();
}
function nextWall(dir){
  const all=cfg.localOnly&&playlist.length?playlist:cfg.cycle==='system'&&systemPhotos.length?systemPhotos:cfg.cycle==='art'?builtins:cfg.cycle==='all'||current().system?wallList():[...builtins,...playlist];
  const i=all.findIndex(v=>v.id===cfg.wall);
  showWall(all[i===-1?(dir>0?0:all.length-1):(i+dir+all.length)%all.length].id);
  if(!shade.hidden&&$('#choices'))gallery();
}

let libraryTab='all',libraryQuery='',coverWatch=null,previews=0,coverQueue=[],coverToken=0;
const posters=new Map();
function releaseCovers(){
  coverWatch?.disconnect();coverWatch=null;coverToken++;coverQueue=[];
  $$('#choices video').forEach(v=>{v.removeAttribute('src');v.load()});
  $$('#choices iframe').forEach(v=>v.remove());
}
function cachedPoster(thumb,src){
  let img=el('img');img.src=src;img.alt='';img.draggable=false;
  thumb.querySelector('.picture')?.replaceChildren(img);
}
async function previewMedia(thumb,scene,token){
  if(!thumb.isConnected||token!==coverToken)return;
  const video=scene.kind==='video',src=scene.url;
  const m=el(video?'video':'img');
  m.crossOrigin='anonymous';
  if(video){m.muted=true;m.playsInline=true;m.preload='auto'}
  try{
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('timeout')),9500);
      const done=()=>{clearTimeout(timeout);resolve()};
      m.onerror=()=>{clearTimeout(timeout);reject(Error('media'))};
      if(video){
        m.onloadedmetadata=()=>{if(m.duration>.16)m.currentTime=Math.min(1.5,m.duration*.13)};
        m.onseeked=done;m.onloadeddata=()=>{if(!m.seeking)done()};
      }else m.onload=done;
      m.src=src;
    });
    if(token!==coverToken)return;
    const canvas=el('canvas'),c=canvas.getContext('2d'),w=m.videoWidth||m.naturalWidth,h=m.videoHeight||m.naturalHeight;
    canvas.width=440;canvas.height=248;const fit=Math.max(440/w,248/h);
    c.drawImage(m,(440-w*fit)/2,(248-h*fit)/2,w*fit,h*fit);
    const img=canvas.toDataURL('image/jpeg',.84);
    if(posters.size>=96)posters.delete(posters.keys().next().value);
    posters.set(scene.id,img);cachedPoster(thumb,img);
  }catch{
    if(token===coverToken)thumb.querySelector('.picture').textContent='暂时无法预览';
  }finally{m.removeAttribute('src');if(video)m.load()}
}
function pump(){
  while(previews<2&&coverQueue.length){
    const [thumb,scene,token]=coverQueue.shift();
    if(!thumb.isConnected||!thumb.seen)continue;
    previews++;previewMedia(thumb,scene,token).finally(()=>{previews--;pump()});
  }
}
function attachCovers(root){
  coverWatch=new IntersectionObserver(observations=>{
    for(const obs of observations){
      const thumb=obs.target,scene=thumb.scene;
      thumb.seen=obs.isIntersecting;
      if(!obs.isIntersecting){
        if(scene.kind==='html')thumb.querySelector('iframe')?.remove();
        continue;
      }
      if(scene.kind==='art'){
        thumbnails[scene.id]??=worldPreview(scene.id);cachedPoster(thumb,thumbnails[scene.id]);coverWatch?.unobserve(thumb);
      }else if(scene.kind==='html'){
        if(thumb.querySelector('iframe'))continue;
        const live=el('iframe');live.setAttribute('sandbox','allow-scripts');live.referrerPolicy='no-referrer';
        live.tabIndex=-1;live.src=scene.url;live.title=scene.name;
        thumb.querySelector('.picture').replaceChildren(live);
      }else if(posters.has(scene.id)){
        cachedPoster(thumb,posters.get(scene.id));coverWatch?.unobserve(thumb);
      }else coverQueue.push([thumb,scene,coverToken]);
    }
    pump();
  },{root,rootMargin:'92px 0px'});
}
function wallCards(){
  const choices=$('#choices');releaseCovers();choices.replaceChildren();choices.scrollTop=0;
  attachCovers(choices);
  const word=libraryQuery.trim().toLocaleLowerCase();
  const groups=[['内置动态壁纸',builtins],['我的壁纸',playlist],['Windows 本机壁纸',systemPhotos]];
  let count=0;
  for(const [title,items] of groups){
    const filtered=items.filter(s=>{
      if(libraryTab==='local'&&s.kind==='art')return false;
      if(!['local','all'].includes(libraryTab)&&s.kind!==libraryTab)return false;
      return !word||[s.name,s.tag,title].join(' ').toLocaleLowerCase().includes(word);
    });
    if(!filtered.length)continue;
    count+=filtered.length;
    const h=insert(choices,el('h3'));h.innerHTML=esc(title)+`<small>${filtered.length}</small>`;
    for(const s of filtered){
      const active=s.id===cfg.wall,card=insert(choices,el('div','wallCard'+(active?' active':'')));
      const b=insert(card,el('button','choice'));b.title='应用「'+s.name+'」';
      const tag=s.tag||({video:'视频',image:'图片',html:'HTML'})[s.kind];
      b.innerHTML=`<div class="thumb"><div class="picture">${icon(s.kind==='video'?'video':s.kind==='html'?'code':'wall',27)}</div>
        ${active?'<span class="check">'+icon('check',17)+'</span>':''}</div>
        <div class="caption"><span>${esc(s.name)}</span><small>${tag}</small></div>`;
      const thumb=b.querySelector('.thumb');thumb.scene=s;coverWatch.observe(thumb);
      b.onclick=()=>{
        cfg.paused=false;
        if((cfg.cycle==='art'&&s.kind!=='art')||(cfg.cycle==='system'&&!s.system))cfg.cycle='';
        showWall(s.id);closePanel();
      };
      if(!s.system&&s.kind!=='art'){
        const remove=insert(card,el('button','removeWall'));remove.title='从壁纸库移除，保留原文件';
        remove.innerHTML=icon('x',17);remove.onclick=()=>{posters.delete(s.id);post('removeScene',s.id)};
      }
    }
  }
  if(!count){
    const empty=insert(choices,el('div','empty'));
    empty.innerHTML=icon('wall',36)+'<span>'+(word?'找不到匹配的壁纸':'这里还没有壁纸，可以导入文件或文件夹')+'</span>';
  }
}
function gallery(){
  const previous=$('#choices')?.scrollTop||0;
  panel('壁纸库','wall',true);article.classList.add('library');
  const head=$('h2'),search=el('label','findWall');
  search.innerHTML=icon('search',16)+'<input placeholder="搜索壁纸" maxlength="65" autocomplete="off">';
  head.insertBefore(search,head.lastElementChild);
  const input=search.querySelector('input');input.value=libraryQuery;
  input.oninput=()=>{libraryQuery=input.value;wallCards()};
  const toolbar=insert(article,el('div','worldTools'));
  const defs=[['all','全部'],['art','内置'],['local','本地'],['image','图片'],['video','视频'],['html','HTML']];
  const switcher=segment(defs.map(([id,name])=>name+' '+wallList().filter(s=>id==='all'||(id==='local'?s.kind!=='art':s.kind===id)).length),
     defs.findIndex(a=>a[0]===libraryTab),i=>{libraryTab=defs[i][0];wallCards()});
  switcher.classList.add('libTabs');toolbar.append(switcher);
  for(const [name,kind,sym] of [['导入文件夹','wallFolder','folder'],['导入文件','wall','plus']]){
    const b=insert(toolbar,el('button','btn'+(kind==='wall'?' primary':'')));b.innerHTML=icon(sym,16)+name;b.onclick=()=>post('pick',kind);
  }
  const choices=insert(article,el('div'));choices.id='choices';wallCards();choices.scrollTop=previous;
  const controls=insert(article,el('div','playback'));
  for(const [id,name,start,min,max] of [['speed','动态强度',cfg.speed??100,35,180],['look','鼠标互动',cfg.interact?cfg.look??100:0,0,150]]){
    const slot=insert(controls,el('div','effectSlider'));
    insert(slot,el('span')).textContent=name;
    slot.title='应用于内置动态壁纸';
    fineRange(slot,id,name,{min,max,step:5,value:start},v=>{
      cfg[id]=v;if(id==='look')cfg.interact=v>0;
    },save,v=>v?v+'%':'关');
  }
  const mode=insert(controls,el('select'));mode.title='轮播范围';
  const ranges=[['','默认轮播'],['all','全部壁纸'],['art','仅内置']];
  if(playlist.length)ranges.push(['mine','仅我的壁纸']);
  if(systemPhotos.length)ranges.push(['system','仅 Windows']);
  for(const [v,name] of ranges)mode.add(new Option(name,v,false,v===(cfg.localOnly?'mine':cfg.cycle||'')));
  mode.onchange=()=>{cfg.localOnly=mode.value==='mine';cfg.cycle=cfg.localOnly?'':mode.value;save();schedule()};
  choiceButton(mode,'scope','layers',ranges.map(([value])=>({all:'layers',art:'wall',mine:'folder',system:'display'})[value]||'grid'));
  const select=insert(controls,el('select'));select.title='轮播间隔';
  for(const [v,t] of [[0,'手动切换'],[15,'15 秒'],[30,'30 秒'],[60,'1 分钟'],[300,'5 分钟'],[900,'15 分钟'],[1800,'30 分钟'],[3600,'1 小时']])select.add(new Option(t,v,false,v===cfg.interval));
  select.onchange=()=>{cfg.interval=Number(select.value);cfg.paused=false;save();pauseMotion();schedule();gallery()};
  choiceButton(select,'interval','timer');
  const pause=insert(controls,el('button','btn pauseBtn'));pause.innerHTML=icon(cfg.paused?'play':'pause',14)+(cfg.paused?'继续':'暂停');
  pause.title=['image','html'].includes(current().kind)?'暂停或恢复定时轮播':'暂停或恢复动画和轮播';
  pause.onclick=()=>{cfg.paused=!cfg.paused;save();pauseMotion();gallery()};
  const done=insert(controls,el('button','btn primary'));done.textContent='完成';done.onclick=closePanel;
}
