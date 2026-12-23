'use strict';
// Scenes use a 1000-unit high stage. Cache the painted layers and reuse them across frames.
function paintWorld(canvas,key){
  const c=canvas.getContext('2d',{alpha:false}),H=1000,W=H*canvas.width/canvas.height;
  const {sin,cos,PI,abs,sqrt}=Math,tau=PI*2;
  let seed=349702;
  function rnd(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  const particles=Array.from({length:400},()=>[rnd(),rnd(),rnd(),rnd()]);
  function fill(g,x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
  function circle(g,x,y,r,color,ry=r,angle=0){
    g.fillStyle=color;g.beginPath();g.ellipse(x,y,r,ry,angle,0,tau);g.fill();
  }
  function grad(g,x,y,u,v,...colors){
    const r=g.createLinearGradient(x,y,u,v);colors.forEach((a,i)=>r.addColorStop(i/(colors.length-1),a));return r
  }
  function glow(g,x,y,r,col){
    const d=g.createRadialGradient(x,y,0,x,y,r);d.addColorStop(0,col);d.addColorStop(1,col.slice(0,7)+'00');fill(g,x-r,y-r,2*r,2*r,d);
  }
  function stroke(g,color,width){g.strokeStyle=color;g.lineWidth=width;g.stroke()}
  function flat(g,color){g.fillStyle=color;g.fill()}
  function sky(g,...colors){fill(g,-100,-100,W+200,H+200,grad(g,0,0,0,H,...colors))}
  function card(draw,w=W+180,h=H+180){
    const tex=el('canvas');tex.width=Math.ceil(w);tex.height=Math.ceil(h);
    const g=tex.getContext('2d');g.translate(90,90);draw(g);return tex;
  }
  function put(tex,m,d=1){c.drawImage(tex,-90-m.x*d,-90-m.y*d*.55)}
  function sprite(g,x,y,scale,angle,fn){
    g.save();g.translate(x,y);g.scale(scale,scale);g.rotate(angle);fn(g);g.restore();
  }
  function wrap(x,span){return (x%span+span)%span}
  function dust(m,count,drift,color,dir=1){
    for(let i=0;i<count;i++){
      const [a,b,d,f]=particles[i];
      const x=wrap(a*(W+100)+sin(b*55+m.t*.7)*52+m.t*drift*(d+.33)-m.x*85*f,W+100)-50;
      const y=wrap(b*1060+dir*m.t*(12+37*d)-m.y*42*f,1060)-30;
      c.globalAlpha=.14+f*.72;circle(c,x,y,.6+2.9*f,color);
    }
    c.globalAlpha=1;
  }
  function pond(){
    const stone=card(g=>{
      sky(g,'#0c3845','#15747a','#248477','#12545d');
      for(let i=0;i<420;i++){
        const x=rnd()*W,y=rnd()*H,r=12+rnd()*40;
        circle(g,x,y,r,'#032c381c',r*.8,rnd()*5);
        circle(g,x-3,y-5,r*.79,'#89d9b40c',r*.65);
      }
      for(let i=0;i<30;i++)glow(g,rnd()*W,rnd()*H,60+rnd()*300,'#a3ffc525');
    });
    const leaves=card(g=>{
      for(let i=0;i<85;i++){
        const x=rnd()**1.6*W*.32,y=rnd()*1160-80,r=26+rnd()*69;
        sprite(g,i%2?x:W-x*.75,y,r,5*rnd(),g=>{
          circle(g,.11,.17,1.02,'#00212669');
          g.beginPath();g.moveTo(0,0);g.arc(0,0,1,.26,tau-.09);g.closePath();
          flat(g,grad(g,-.9,-.78,.53,1,'#afd780','#578e4c','#207865'));
          stroke(g,'#cdf8908c',.016);
          for(let a=.28;a<6.1;a+=.293){g.beginPath();g.moveTo(0,0);g.lineTo(.94*cos(a),.94*sin(a));stroke(g,'#e6f58947',.012)}
          circle(g,0,0,.047,'#e0f9a9');
        });
      }
      for(const [x,y,r]of [[.145,.78,55],[.94,.19,68],[.83,.8,52],[.28,.16,41],[.87,.29,37]]){
        sprite(g,x*W,y*H,r,0,g=>{
          glow(g,0,0,1.68,'#fff1d970');
          for(let n=0;n<3;n++)for(let j=0;j<10;j++){
            const a=(j+n*.5)*PI/5,l=1-.215*n;
            g.save();g.rotate(a);g.beginPath();g.moveTo(0,.06);
            g.bezierCurveTo(-.28,-.22,-.16,-l*.73,0,-l);g.bezierCurveTo(.15,-l*.73,.27,-.22,0,.06);
            flat(g,grad(g,0,0,0,-l,'#ffbe68','#fff8e8','#ffb2c2'));g.restore();
          }
          circle(g,0,0,.15,'#ffcb52');
        });
      }
    });
    const coats=[['#fff9ec','#e74a21','#272832'],['#fff5d1','#ed8724','#ffac37'],['#fff9e8','#111626','#e74625'],['#ed5224','#fff6dc','#edb44d']];
    function fish(x,y,a,s,t,i){
      sprite(c,x,y,s,a,g=>{
        const bend=u=>sin(t*4.4-u*4.4)*33*u*u;
        const body=new Path2D();
        for(let side of [1,-1]){
          for(let n=0;n<=28;n++){
            const u=(side>0?n:28-n)/28;
            const radius=Math.sqrt(Math.max(0,1-(2*u-1)**2))*(51-47*u);
            body.lineTo(78-159*u,bend(u)+side*radius);
          }
        }
        body.closePath();
        g.save();g.translate(15,22);g.fillStyle='#012a3570';g.fill(body);g.restore();
        const wave=bend(1);
        for(let sign of [-1,1]){
          g.beginPath();g.moveTo(-68,wave*.82);
          g.quadraticCurveTo(-99,wave*1.7+sign*12,-125,wave*1.55+sign*31);
          g.quadraticCurveTo(-94,wave*1.13+sign*24,-68,wave*.82);flat(g,'#fff8e3b8');
          g.beginPath();g.moveTo(38,sign*17);g.quadraticCurveTo(24,sign*57,1,sign*(41+5*sin(4*t)));g.lineTo(22,sign*19);flat(g,'#fff5dcbd');
        }
        const colors=coats[i%4];g.save();g.clip(body);fill(g,-86,-55,172,110,colors[0]);
        for(let j=0;j<11;j++){
          let [r,l,k]=particles[i*16+j];
          circle(g,135*r-58,55*l-24,7+k*21,colors[1+(j%4===0?1:0)],14+k*12,r*4);
        }
        fill(g,-86,-53,172,105,grad(g,0,-37,0,37,'#323d487a','#fffbf742','#15304484'));g.restore();
        for(let sign of [-1,1]){circle(g,59,15*sign,3.6,'#202435');circle(g,60,15*sign-1,1,'#fff')}
        g.beginPath();g.moveTo(37,-2);g.quadraticCurveTo(2,1,-36,bend(.8));stroke(g,'#fffce576',2);
      });
    }
    return m=>{
      put(stone,m,8);
      for(let i=0;i<11;i++){
        const t=m.t*(.19+i%4*.034)+i*4.39,h=cos(t),v=sin(1.23*t+i*3.7);
        const x=W*(.54+(.17+i*.018)*h)-m.x*33,y=526+320*v-m.y*34;
        const dx=m.cx*W-x,dy=m.cy*H-y,k=.22*m.age*Math.exp(-m.age*1.15);
        fish(x+dx*k,y+dy*k,Math.atan2(394*cos(1.23*t+i*3.7),-W*(.17+i*.018)*sin(t)),.59+.46*particles[i][2],m.t+i*7,i);
      }
      c.globalCompositeOperation='screen';
      for(let i=0;i<25;i++){
        c.beginPath();
        for(let j=0;j<=58;j++){
          const x=W*j/58;let y=44*i+14*cos(x*.012+m.t+i)+16*sin(x*.023-m.t+i*.3);
          c.lineTo(x,y);
        }
        stroke(c,'#baffe516',1.8+i%4);
      }
      c.globalCompositeOperation='source-over';
      put(leaves,m,56);dust(m,65,17,'#ffd99a');
      for(let i=0;i<9;i++){
        const [u,v]=particles[i],k=wrap(m.t*.32+i*.363,1);
        c.beginPath();c.ellipse(W*u,H*v,122*k,86*k,0,0,tau);c.globalAlpha=(1-k)*.36;stroke(c,'#c9ffff',1.4);c.globalAlpha=1;
      }
    }
  }
  function balloons(){
    const back=card(g=>{
      sky(g,'#276cc2','#65c7f3','#ffe8be','#b8dbdc');glow(g,W*.72,463,275,'#fffccaee');
      circle(g,W*.72,463,66,'#fffce5');
      for(let n=0;n<5;n++){
        g.beginPath();g.moveTo(-90,1100);
        for(let x=-95;x<W+96;x+=4)g.lineTo(x,650+72*n+75*sin(.006*x+4*n)+26*cos(x*.029+2*n)+rnd()*12);
        g.lineTo(W+96,1100);flat(g,['#b1c5d8','#95b6ca','#6998ba','#5576a6','#31558d'][n]);
      }
    });
    const clouds=Array.from({length:6},()=>card(g=>{
      for(let i=0;i<145;i++){
        const x=rnd()*402,y=72-71*sin(x/402*PI)*rnd(),r=9+rnd()*46;
        circle(g,x,y,r*1.4,grad(g,0,y-r,0,y+r,'#fffefaef','#ffe8dacb','#b4cce5cd'),r*.9);
      }
    },590,320));
    function cloudRow(m,n){
      for(let i=0;i<10;i++){
        const [v,w,d]=particles[n*22+i],s=(.54+.18*n+d*.79);
        const x=wrap(v*(W+850)+m.t*(7+7*n+d*13)-m.x*(20+n*21),W+850)-600,y=215+n*290+w*157-m.y*18*n;
        c.globalAlpha=.43+.16*n;
        c.drawImage(clouds[i%6],x-90*s,y-90*s,590*s,320*s);
      }
      c.globalAlpha=1;
    }
    function balloon(x,y,s,a,i){
      const palette=[['#c02e2e','#ff7048','#ffe9a8'],['#11589c','#2ca9ce','#fff4ca'],['#ce6430','#ffb543','#fbe4aa'],['#8d3561','#e16186','#fee4ba']][i%4];
      sprite(c,x,y,s,a,g=>{
        for(let u of [-1,1]){g.beginPath();g.moveTo(26*u,84);g.lineTo(13*u,135);stroke(g,'#4b4552',2)}
        for(let j=0;j<8;j++){
          const x1=100*sin((j/8-.5)*PI),x2=100*sin(((j+1)/8-.5)*PI);
          g.beginPath();g.moveTo(0,-105);g.bezierCurveTo(x1*1.27,-101,x1*1.36,11,x1*.2,101);g.lineTo(x2*.2,101);
          g.bezierCurveTo(x2*1.36,11,x2*1.27,-101,0,-105);g.closePath();
          flat(g,j%2?grad(g,-87,-65,59,105,palette[2],'#ffe6ac','#b6755f'):grad(g,-90,0,76,20,palette[0],palette[1],palette[0]));
        }
        fill(g,-19,99,38,7,'#604249');fill(g,-16,130,32,22,grad(g,-15,0,17,0,'#845136','#f0ac67','#58312f'));fill(g,-18,128,36,5,'#492e32');
      });
    }
    return m=>{
      put(back,m,10);cloudRow(m,0);cloudRow(m,1);
      for(let i=0;i<8;i++){
        const [v,w,d]=particles[i+45],near=i===7;
        let x=near?W*.62+sin(m.t*.21)*86:wrap(v*(W+400)+m.t*(20+w*8),W+400)-200;
        const u=near?1.05:w*.54+.16;
        balloon(x-m.x*89*u,(near?508:320+d*349)+49*sin(m.t*.42+i)-m.y*70*u+20*Math.exp(-m.age)*sin(m.age*7),u,sin(m.t*.61+i)*.058,i);
      }
      cloudRow(m,2);
    }
  }
  function ocean(){
    const back=card(g=>{sky(g,'#116b94','#074673','#082050','#0b0f35');glow(g,W*.68,0,840,'#43f1ff68')});
    function jelly(x,y,s,t,pink){
      sprite(c,x,y,s,.16*sin(t*.72),g=>{
        const k=.92+.14*sin(t*2.5),col=pink?'#ff7cb9':'#73f9ff',dark=pink?'#d244b7':'#5c89ea';
        glow(g,0,-28,195,col+'56');
        for(let i=-10;i<=10;i++){
          const len=112+164*particles[i+20][1];g.beginPath();
          for(let j=0;j<=24;j++){
            const u=j/24;
            g.lineTo(i*7.2*k*(1.12-.47*u)+u*26*sin(t*2.2-u*8+i*.26)+u*26*sin(u*4+t+i*.54),u*len+8*sin(t*3+i));
          }
          stroke(g,grad(g,0,0,0,len,col+'e8',dark+'88',dark+'00'),i%4===0?5:1.55);
        }
        g.scale(k,2-k);
        g.beginPath();g.moveTo(-93,1);g.bezierCurveTo(-97,-127,97,-127,93,1);
        for(let j=0;j<12;j++)g.quadraticCurveTo(85-j*15.5,20+3*sin(t*3+j),77.5-j*15.5,1);
        flat(g,grad(g,0,-99,0,5,'#f9ffffd9',col+'bb',dark+'b8',col+'90'));stroke(g,col+'c8',2);
        for(let j=-4;j<=4;j++){
          g.beginPath();g.moveTo(0,-94);g.quadraticCurveTo(j*23,-75,j*18,3);stroke(g,'#ffffff55',1.75);
        }
        circle(g,0,0,90,col+'78',9);circle(g,-21,-69,24,'#ffffff87',5,-.38);
      });
    }
    return m=>{
      put(back,m);c.globalCompositeOperation='screen';
      for(let n=0;n<13;n++){
        const x=W*(n/10-.12)+48*sin(n+m.t*.57);
        c.beginPath();c.moveTo(x,0);c.lineTo(x+38,0);c.lineTo(x-270,790);c.lineTo(x-510,790);
        flat(c,grad(c,0,0,0,790,'#6ccfff22','#7fcfff00'));
      }
      for(let i=0;i<12;i++){
        const [a,b,d]=particles[i+62],main=i===11,s=main?1.32:.27+b*.63;
        const x=W*(main?.627:a)+sin(m.t*.32+i*6)*92-m.x*108*s;
        const y=(main?480+68*sin(.53*m.t):wrap(d*1540-m.t*44*s,1540)-320)+16*sin(2.5*m.t+i)-m.y*s*54;
        jelly(x,y,s,m.t+i,i%2===0);
      }
      dust(m,260,3,'#9deeff',-1);c.globalCompositeOperation='source-over';
    }
  }
  function rain(){
    const back=card(g=>{
      sky(g,'#0f1535','#37376b','#fe7b92','#302759');glow(g,W*.66,458,329,'#ed527acc');
      for(let j=0;j<3;j++)for(let x=-90;x<W+95;){
        const w=40+rnd()*98,y=289+j*126+rnd()*262;
        fill(g,x,y,w,1200-y,['#3a4271','#242c56','#101a39'][j]);
        if(rnd()>.66)fill(g,x+w*.32,y-53,3,53,'#35365f');
        for(let f=x+7;f<x+w-5;f+=12)for(let l=y+9;l<980;l+=19){
          if(rnd()<.48)fill(g,f,l,6,9,rnd()<.49?'#ffb47794':'#94edff69');
        }
        if(rnd()>.6)fill(g,x+w-7,y+8,3,130,rnd()>.5?'#ff5b92':'#00dcee');
        x+=w+4;
      }
      for(let i=0;i<20;i++)glow(g,W*rnd(),650+320*rnd(),30+90*rnd(),i%2?'#df3da654':'#1db5f675');
    });
    const city=card(g=>{g.filter='blur(3px)';g.drawImage(back,-90,-90);g.filter='none'});
    return m=>{
      put(city,m,12);
      for(let i=0;i<43;i++){
        const [a,b,d]=particles[i],x=wrap(a*W+m.t*(i%2?-91:78),W);
        const y=824+97*b;
        glow(c,x,y,15+d*26,i%2?'#ff395cb9':'#ffebbece');
        circle(c,x,y,4+5*d,i%2?'#ff94a5':'#ffebd3');
      }
      c.lineWidth=1.1;
      for(let i=0;i<360;i++){
        const [a,b,d,f]=particles[i],x=wrap(a*W-m.t*102-m.x*d*55,W),y=wrap(b*1100+m.t*(481+d*997),1100)-50;
        c.beginPath();c.moveTo(x,y);c.lineTo(x-5-f*3,y+27+d*48);stroke(c,'#c3e5ff44',.6+d*1.3);
        if(i<135){
          let dx=x-m.x*66,dy=wrap(b*1200+m.t*(32*f+8),1200)-90;
          circle(c,dx,dy,1.6+4*d,'#08153775',3+f*10,.09);
          circle(c,dx,dy+4,1+d*1.9,'#c6e8ff90',1.1);
        }
      }
    }
  }
  function silk(){
    return m=>{
      sky(c,'#160d3e','#101744','#29114d');
      glow(c,W*(.56+.21*m.x),450+m.y*149,733,'#7048f7a2');
      c.globalCompositeOperation='screen';
      for(let r=0;r<5;r++){
        const x0=W*(.46+m.x*.15);
        const gradient=grad(c,0,0,W,H,['#2676f6','#14bde0','#854cfb','#fa4db0','#fc944b'][r],'#79dffe','#ff69b2');
        for(let i=0;i<54;i++){
          const f=i/54,k=m.t*.55+r*.87+f*.9;
          c.globalAlpha=.014+.14*Math.pow(1-f,5);
          c.beginPath();c.moveTo(-10,430+221*sin(k+f*2.5)+r*13);
          c.bezierCurveTo(x0*.7,1210+408*sin(k*.7)+80*f,x0*1.2,-480+525*cos(k)+m.y*305,W+20,510+226*cos(k)+205*f);
          stroke(c,gradient,2+8*f);
        }
      }
      c.globalAlpha=1;dust(m,55,25,'#feadff',-1);c.globalCompositeOperation='source-over';
    }
  }
  function dunes(){
    const layers=[];
    for(let i=0;i<7;i++){
      layers.push(card(g=>{
        const y=459+i*83;
        g.beginPath();g.moveTo(-100,H+100);
        for(let x=-100;x<=W+102;x+=3)g.lineTo(x,y+sin(x*.005+i*5)*83+sin(x*.012+i*.3)*26);
        g.lineTo(W+100,H+100);
        flat(g,grad(g,0,y-79,0,y+130,['#f5a885','#ed835e','#eb8653','#da5633','#ae412d','#7c2a2c','#411c35'][i],['#fcd7a7','#f8a371','#bd4855','#78243d','#572041','#2f143a','#220f2f'][i]));
        stroke(g,'#ffcc93b0',2.4);
      }));
    }
    return m=>{
      sky(c,'#423180','#df6388','#ffbf71','#fc887b');
      const x=W*.62-m.x*17;
      glow(c,x,421,375,'#ffbd66');circle(c,x,421,139,'#fff1af');
      for(let i=0;i<7;i++)put(layers[i],m,i*13);
      for(let i=0;i<248;i++){
        const [a,b,d]=particles[i],x=wrap(W*a+m.t*(80+d*244),W),y=392+b*620+19*sin(m.t*1.64+b*152);
        c.globalAlpha=.18+d*.57;fill(c,x,y,d*9+1,1.3,'#ffdc9f');
      }
      c.globalAlpha=1;
      for(let i=0;i<8;i++){
        const x=wrap(W*.61+i*33-m.t*32,W),y=278+i*13+19*sin(m.t*.95+i*.48);
        c.beginPath();c.moveTo(x-12,y+6*sin(m.t*4+i));c.quadraticCurveTo(x-7,y-4,x,y+1);c.quadraticCurveTo(x+7,y-5,x+12,y+6*sin(m.t*4+i));stroke(c,'#511a35',2.64);
      }
    };
  }
  const draw=({koi:pond,drift:balloons,abyss:ocean,rain,silk,dune:dunes})[key]();
  return m=>{
    c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);draw(m);
    if(m.age<1.45){
      const v=m.age/1.45,px=m.cx*W,py=m.cy*H;
      c.globalAlpha=(1-v)**2;
      for(let i=0;i<3;i++){
        const r=355*v-i*46;if(r<=0)continue;
        c.beginPath();c.ellipse(px,py,r,r*(key==='koi'?.68:1),0,0,tau);stroke(c,'#edffffc9',3-1.4*v);
      }
      for(let i=0;i<19;i++){
        const [x,y]=particles[i];
        circle(c,px+cos(x*tau)*v*310*y,py+sin(x*tau)*v*305*y-v*60,1+4*y,'#e8ffff');
      }
      c.globalAlpha=1;
    }
  };
}
