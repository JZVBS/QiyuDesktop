'use strict';
// Native selects remain the source of options and change events. The floating
// list is outside the dialog so scrollable galleries can't cut off its edges.
const choiceList=document.getElementById('choiceList');
let openChoice=null;
function closeChoices(restore=false){
  if(!openChoice)return;
  const {button}=openChoice;openChoice=null;
  button.setAttribute('aria-expanded','false');
  choiceList.hidden=true;choiceList.replaceChildren();choiceList.removeAttribute('aria-activedescendant');
  if(restore&&button.isConnected)button.focus({preventScroll:true});
}
function positionChoices(){
  if(!openChoice)return;
  const {button}=openChoice,r=button.getBoundingClientRect();
  if(!button.isConnected||!r.width||!r.height){closeChoices();return}
  const edge=12,gap=7;
  choiceList.style.minWidth=Math.min(innerWidth-2*edge,Math.max(178,r.width))+'px';
  const above=r.top-edge-gap,below=innerHeight-r.bottom-edge-gap;
  const up=below<Math.min(choiceList.scrollHeight+2,350)&&above>below;
  choiceList.dataset.side=up?'above':'below';
  choiceList.style.maxHeight=Math.max(55,Math.min(350,up?above:below))+'px';
  const w=choiceList.offsetWidth,h=choiceList.offsetHeight;
  choiceList.style.left=clamp(r.right-w,edge,innerWidth-edge-w)+'px';
  choiceList.style.top=clamp(up?r.top-h-gap:r.bottom+gap,edge,innerHeight-edge-h)+'px';
}
function pointChoice(i,scroll=true){
  if(!openChoice)return;
  const p=openChoice,option=p.items[i];if(!option||option.disabled)return;
  p.items[p.index]?.classList.remove('focused');p.index=i;
  option.classList.add('focused');choiceList.setAttribute('aria-activedescendant',option.id);
  if(!scroll)return;
  const y=option.offsetTop,limit=y+option.offsetHeight+7;
  if(y<choiceList.scrollTop+7)choiceList.scrollTop=y-7;
  else if(limit>choiceList.scrollTop+choiceList.clientHeight)choiceList.scrollTop=limit-choiceList.clientHeight;
}
function chooseOption(index){
  const p=openChoice;
  if(!p||!p.items[index]||p.items[index].disabled)return;
  closeChoices(true);
  if(p.select.selectedIndex===index)return;
  p.select.selectedIndex=index;
  p.select.dispatchEvent(new Event('change',{bubbles:true}));
  if(!p.button.isConnected){
    const replacement=$$('.choiceButton').find(b=>b.dataset.field===p.button.dataset.field);
    replacement?.focus({preventScroll:true});
  }
}
function showChoices(button,select,title,icons){
  if(openChoice?.button===button){closeChoices(true);return}
  closeChoices();menu.hidden=true;cancelPeek();
  button.setAttribute('aria-expanded','true');
  const p=openChoice={button,select,index:-1,items:[],typed:'',at:0};
  choiceList.setAttribute('aria-label',title);choiceList.hidden=false;
  insert(choiceList,el('div','choiceTitle')).textContent=title;
  for(const [i,opt] of Array.from(select.options).entries()){
    const b=insert(choiceList,el('button','choiceOption'));
    p.items.push(b);b.id='choice-'+i;b.tabIndex=-1;b.disabled=opt.disabled;
    b.setAttribute('role','option');b.setAttribute('aria-selected',String(opt.selected));
    if(icons?.[i])b.innerHTML=icon(icons[i],16);
    insert(b,el('span')).textContent=opt.label;
    if(opt.selected)insert(b,el('i')).innerHTML=icon('check',15);
    b.onpointermove=()=>pointChoice(i,false);
    b.onpointerdown=e=>e.preventDefault();
    b.onclick=()=>chooseOption(i);
  }
  positionChoices();choiceList.scrollTop=0;
  choiceList.focus({preventScroll:true});
  const initial=select.selectedIndex;
  pointChoice(p.items[initial]?.disabled?0:initial);
  if(p.index<0)pointChoice(p.items.findIndex(b=>!b.disabled));
  // Account for the last few frames of a dialog's entrance.
  const finish=()=>{if(openChoice===p)positionChoices()};
  document.querySelector('article').getAnimations().forEach(a=>a.finished.then(finish,finish));
}
function choiceButton(select,field,glyph,icons){
  select.hidden=true;
  const button=el('button','choiceButton');select.after(button);
  const title=select.getAttribute('aria-label')||select.title;
  button.dataset.field=field;button.title=select.title;
  button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-controls','choiceList');
  button.setAttribute('aria-expanded','false');
  button.innerHTML=icon(glyph,16)+'<span></span>'+icon('down',14);
  const sync=()=>{
    const text=select.selectedOptions[0]?.label||'请选择';
    button.querySelector('span').textContent=text;
    button.setAttribute('aria-label',title+'，'+text);button.disabled=select.disabled;
  };
  sync();select.addEventListener('change',sync);
  button.onclick=()=>showChoices(button,select,title,icons);
  button.onkeydown=e=>{
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();e.stopPropagation();button.click();
    }
  };
}
choiceList.addEventListener('keydown',e=>{
  const p=openChoice;if(!p)return;
  e.stopPropagation();
  if(e.key==='Tab'){closeChoices(true);return}
  e.preventDefault();
  if(e.key==='Escape'){closeChoices(true);return}
  if(e.key==='Enter'||e.key===' '){chooseOption(p.index);return}
  const n=p.items.length;
  if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
    const step=e.key==='ArrowUp'||e.key==='End'?-1:1;
    let i=e.key==='Home'?-1:e.key==='End'?n:p.index;
    for(let j=0;j<n;j++){i=(i+step+n)%n;if(!p.items[i].disabled){pointChoice(i);break}}
  }else if(e.key.length===1&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
    const now=performance.now();p.typed=(now-p.at>650?'':p.typed)+e.key.toLowerCase();p.at=now;
    pointChoice(p.items.findIndex(b=>!b.disabled&&b.textContent.toLowerCase().startsWith(p.typed)));
  }
});
document.addEventListener('pointerdown',e=>{
  if(openChoice&&!choiceList.contains(e.target)&&!openChoice.button.contains(e.target))closeChoices();
},true);
document.addEventListener('scroll',e=>{
  if(openChoice&&e.target!==choiceList&&e.target.contains?.(openChoice.button))closeChoices();
},true);
window.addEventListener('blur',()=>closeChoices());
window.addEventListener('resize',()=>closeChoices());
