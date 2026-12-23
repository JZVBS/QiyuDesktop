// Paint distant ridges and foreground trees into separate textures, once per scene.
const palettes = {
  lake: {
    sky: ['#244b83','#6297c5','#c3c8d9','#ffb794','#ffeab4'], halo:'#ffbb6c',sun:'#fffbd4',
    water:['#ffd7aa','#daa4a1','#59769b','#1c4167'], glint:'#fff5c3', mist:'#ffceae',
    ridges:['#cb8d92','#af7989','#835e7d','#6b5676','#3c4b6c','#273c5b','#172f4b','#0d2135'],
    snow:['#ffcfac','#e49a91','#ffd6b2','#be8293'], cloud:['#ffcdc1','#ffad9b','#fff5cb']
  },
  jade: {
    sky:['#206687','#65afbf','#c0ddd0','#ffe1a1','#fff9d3'], halo:'#ffdc87',sun:'#fffcdc',
    water:['#f3edc5','#9ccaba','#38868a','#125264'], glint:'#fffcde',mist:'#ffe9b1',
    ridges:['#aac8b7','#8aafa9','#598f95','#427780','#31626a','#114952','#11373f','#092834'],
    snow:['#ffefcc','#b8d3c7','#fcffd9','#80aaa9'], cloud:['#ffefc5','#ffdab6','#fffde1']
  },
  night: {
    sky:['#090f31','#212f67','#52538d','#976da0','#ef9ead'], halo:'#caf0ff',sun:'#e8f7ff',
    water:['#b583a9','#624e8e','#303364','#0e1433'], glint:'#e7e4ff',mist:'#a778a5',
    ridges:['#7e639d','#5f548a','#434577','#393867','#242c56','#171d46','#141637','#0a0d25'],
    snow:['#b7accf','#68659c','#f8bfde','#565386'],cloud:['#7974bb','#ae89ca','#ffbbbb']
  }
};
function landscape(canvas,key,planes=null) {
  const p=palettes[key], night=key==='night';
  const W=canvas.width,H=canvas.height,c=canvas.getContext('2d',{alpha:!!planes});
  const X=W*.673,Y=H*.456,L=Math.round(H*.618),R=H*.052;
  let state=958173;
  function rnd(){state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
  const table=Array.from({length:4096},()=>rnd()-.5);
  function noise(v) {let i=Math.floor(v),t=v-i;return table[i&4095]*(1-t)+table[(i+1)&4095]*t}
  function fb(x,seed=0){
    let y=0,a=1;
    for(let i=0;i<8;i++){ y+=noise(x+seed+i*234.1)*a; x*=2.08; a*=.53 }
    return y;
  }
  function grad(top,end,colors,stops) {
    const g=c.createLinearGradient(0,top,0,end);
    colors.forEach((v,i)=>g.addColorStop(stops?stops[i]:i/(colors.length-1),v));return g
  }
  function ellipse(x,y,w,h,color,alpha=1){
    c.globalAlpha=alpha;c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill();c.globalAlpha=1;
  }
  function halo(x,y,r,color,opacity){
    const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color+'00');
    c.globalAlpha=opacity;c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.globalAlpha=1
  }
  function polygon(points,fill,alpha=1) {
    c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();c.fillStyle=fill;c.globalAlpha=alpha;c.fill();c.globalAlpha=1;
  }
  c.fillStyle=grad(0,L,p.sky,[0,.34,.62,.814,1]); c.fillRect(0,0,W,L+1);
  halo(X,Y,H*.42,p.halo,night?.13:.63);
  if(night){
    for(let i=0;i<W*1.1;i++){
      let x=rnd()*W,y=rnd()*H*.49,r=(.18+Math.pow(rnd(),8)*1.15)*H/1050;
      ellipse(x,y,r,r,'#fff',rnd()*(1-y/H*2));
      if(r>1.12)halo(x,y,5*r,'#b6dfff',.36);
    }
  }
  // Streaks of vapor, with warmer edges toward the horizon.
  for(let i=0;i<155;i++){
    let x=rnd()*W,y=(.12+Math.sqrt(rnd())*.411)*H;
    if(Math.abs(x-X)<W*.124&&y<Y+.02*H)continue;
    let length=H*(.035+rnd()*.29), height=(rnd()**3*.033+.001)*H,slant=(x-X)/W*.11;
    let shape=[],low=[];
    for(let a=-1;a<=1.005;a+=.012){
      let n=fb(a*3,75+i*21),f=Math.pow(1-a*a,.64),xx=x+length*a,yy=y+slant*length*a;
      shape.push([xx,yy-height*(.55+n)*f]);
      low.unshift([xx,yy+height*(.21+fb(a*4,210+i*32)*.26)*f]);
    }
    let intensity=Math.max(.05,(y/H-.08)*1.35)*rnd()*(night?.52:1);
    polygon(shape.concat(low),grad(y-height,y+.34*height,p.cloud,[0,.7,1]),intensity);
  }
  halo(X,Y,H*.19,p.halo,night?.31:.85);
  halo(X,Y,R*2,p.sun,.8);ellipse(X,Y,R,R,p.sun);
  // Pine silhouettes use irregular tiers, the smaller ones form the forest edge.
  function fir(x,y,h,fill){
    let points=[[x,y-h]],w=h*(.117+rnd()*.085),lean=(rnd()-.5)*h*.08;
    let count=Math.max(4,Math.floor(Math.min(h*.36,32)));
    for(let side of [1,-1]){
      let branch=[];
      for(let j=0;j<count;j++){
        let a=(j+rnd()*.6)/count,b=h*a,dir=x+lean*a;
        branch.push([dir+side*a*w*(.2+rnd()*.46), y-h+b]);
        branch.push([dir+side*w*(a*(.42+rnd()*.74)+.044), y-h+b+.045*h]);
      }
      if(side===1)points.push(...branch,[x+lean,y]);else points.push(...branch.reverse());
    }
    polygon(points,fill);
  }
  function ridge(idx,profile,rough,forested=false){
    const z=p.ridges[idx],line=[];
    let j=0;
    for(let x=0;x<=W;x++){
      const u=x/W;
      while(profile[j+1][0]<u)j++;
      const [a,b]=profile[j],[d,f]=profile[j+1];
      const y=H*(b+(f-b)*(u-a)/(d-a)+rough*(fb(x/H*12,idx*70)+.14*fb(x/H*72,idx*241)));
      line.push([x,Math.min(L,y)]);
    }
    polygon([[0,L+1],...line,[W,L+1]],grad(H*.32,L,[z,z,p.mist],[0,.63,1]));
    c.save();c.clip();
    polygon([[0,L+1],...line,[W,L+1]],z,idx<3?.4:.86);
    if(idx===1||idx===2) {
      // Broken snowfields and triangular shadows follow the slope of each crest.
      for(let x=0;x<W;x++){
        const y=line[x][1],q=x/W,dx=q<.66?1:-1;
        const slope=line[Math.min(W,x+6)][1]-line[Math.max(x-6,0)][1];
        const light=slope*dx>0,depth=H*Math.max(0,.494-y/H+.059*fb(x/H*8,99));
        const len=depth*(.45+.59*fb(x/H*34,28)+rnd()*.16);
        const d=dx*(.26+fb(x/H*7,2))+.2*fb(x/H*50,88);
        polygon([[x,y-1],[x+2,y-1],[x+len*d*.38+2,y+len*.45],[x+len*(d+.18),y+len],[x+len*d*.4-1,y+len*.4]],
          p.snow[light?0:3],light?.68:.35);
        if(light && rnd()>.47)polygon([[x,y],[x+5,y],[x+len*.6*dx,y+len*.75]],p.snow[2],.18);
      }
    }
    if(idx<5) {
      c.fillStyle=grad(H*.43,L,[p.mist+'00',p.mist+(idx<3?'9c':'55')]);c.fillRect(0,0,W,L);
    }
    c.restore();
    if(forested) for(let x=0;x<W;x+=1+Math.floor(rnd()*2)){
      const y=line[x][1];if (y>=L-1)continue;
      const h=H*(.002+.003*(idx-3))*(.27+rnd()**1.3);
      fir(x,y+1,h,z);
    }
  }
  ridge(0,[[0,.35],[.31,.32],[.58,.52],[.69,.55],[.85,.4],[1,.31]],.033);
  ridge(1,[[0,.38],[.24,.42],[.38,.298],[.48,.411],[.54,.388],[.645,.532],[.713,.529],[.778,.427],[.855,.303],[.88,.336],[.922,.251],[1,.358]],.047);
  ridge(2,[[0,.32],[.16,.25],[.25,.314],[.35,.41],[.415,.334],[.439,.359],[.47,.327],[.536,.446],[.563,.45],[.647,.55],[.705,.587],[.813,.421],[.85,.395],[.88,.419],[.954,.343],[1,.28]],.039);
  ridge(3,[[0,.38],[.2,.369],[.342,.459],[.432,.444],[.52,.476],[.632,.566],[.72,.582],[.814,.498],[.915,.422],[1,.39]],.022);
  ridge(4,[[0,.465],[.24,.431],[.38,.505],[.445,.498],[.632,.585],[.71,.622],[.81,.555],[.932,.482],[1,.475]],.014,true);
  ridge(5,[[0,.395],[.204,.425],[.365,.492],[.5,.557],[.633,.622],[.724,.632],[.87,.547],[.939,.532],[1,.482]],.014,true);
  ridge(6,[[0,.467],[.14,.468],[.339,.537],[.511,.612],[.55,.65],[.774,.66],[.875,.586],[.95,.564],[1,.526]],.011,true);
  halo(X,Y,H*.235,p.halo,night?.13:.45);
  // Mirror the actual skyline in the lake, disturbing each strip at a different scale.
  c.fillStyle=grad(L,H,p.water,[0,.18,.59,1]);c.fillRect(0,L,W,H-L);
  let mirror=document.createElement('canvas');mirror.width=W;mirror.height=L;
  mirror.getContext('2d').drawImage(canvas,0,0);
  for(let y=L;y<H;y++){
    const a=(y-L)/(H-L),xx=Math.round((noise(y*.18)*12+12*rnd()-5)*(.23+3*a));
    c.globalAlpha=(1-a)*.64;
    c.drawImage(mirror,Math.max(0,xx),Math.max(0,Math.round(L-2-(y-L)*.78-rnd()*a*18)),W-Math.abs(xx),1,Math.max(0,-xx),y,W-Math.abs(xx),1);
  }
  c.globalAlpha=1;mirror.width=1;
  for(let i=0;i<W*6;i++){
    let a=rnd(),y=L+a*(H-L),x=rnd()*W;
    ellipse(x,y,(.001+rnd()**3*.027)*W,(.18+rnd()*.74)*(1+a),rnd()>.56?p.glint:p.ridges[6],.035+rnd()*.118);
  }
  for(let i=0;i<1500;i++){
    let a=rnd()**1.42,x=X+(rnd()+rnd()+rnd()-1.5)*(.021+.078*a)*W,y=L+a*H*.282;
    ellipse(x,y,(.0004+rnd()**3*.008)*W,.32+rnd()*.95,p.glint,rnd()*.83*(1-a));
  }
  if(planes){
    planes.back=document.createElement('canvas');planes.back.width=W;planes.back.height=H;
    planes.back.getContext('2d').drawImage(canvas,0,0);c.clearRect(0,0,W,H);
  }else{
  // A distant sailboat and its reflection.
  const B=H*.061,bx=X+H*.191,by=L+H*.087;
  c.save();c.translate(bx,by);c.scale(B,B);
  for(let i=0;i<38;i++)ellipse((rnd()-.6)*.25,rnd()*.64,rnd()*.16,.009,p.glint,rnd()*.44);
  polygon([[-.45,-.065],[.338,-.065],[.255,0],[-.31,0]],p.ridges[7]);
  polygon([[0,-1.03],[.015,-.06],[-.36,-.095]],p.glint);
  polygon([[.036,-.88],[.26,-.12],[.04,-.093]],p.cloud[1]);
  polygon([[.005,-1.07],[.023,-1.07],[.023,-.065],[.005,-.065]],p.ridges[6]);
  c.restore();
  }
  // Forested promontories frame the open water.
  for(let side of [0,1]){
    c.save();if(side){c.translate(W,0);c.scale(-1,1)}
    for (let i=0;i<3;i++){
      let len=W*(side?[.118,.174,.231][i]:[.342,.44,.51][i]);
      const base=H*[.693,.845,1.05][i],color=[p.ridges[5],p.ridges[6],p.ridges[7]][i],line=[];
      for(let x=0;x<=len;x++){
        let f=1-x/len;const y=base-H*f*(.098+i*.043+fb(x/H*6,34+i)*.052);
        line.push([x,y]);
        if(rnd()>.42)fir(x,y+1,(.01+.072*i*rnd()**2)*H*Math.sqrt(f),color);
      }
      polygon([[0,base],...line,[len,base]],color);
      if(i<2){
        for(let s=0;s<250;s++){
          let x=rnd()*len;ellipse(x,base+rnd()*.046*H*(1-x/len),rnd()*W*.025,rnd()*2,color,.25);
        }
      }
    }
    for(let i=0;i<36;i++){
      let f=rnd();fir(f*H*.21,H*1.04,H*(.24+.31*rnd())*(1-f*.67),p.ridges[7]);
    }
    c.restore();
  }
  if(planes){planes.front=canvas;return}
  // Soft grain prevents banding on wide displays.
  const grain=document.createElement('canvas');grain.width=grain.height=200;
  const ctx=grain.getContext('2d'),pixels=ctx.createImageData(200,200);
  for(let i=0;i<pixels.data.length;i+=4){const v=rnd()*255;pixels.data.set([v,v,v,255],i)}
  ctx.putImageData(pixels,0,0);c.globalAlpha=.039;c.fillStyle=c.createPattern(grain,'repeat');c.fillRect(0,0,W,H);c.globalAlpha=1;
}
