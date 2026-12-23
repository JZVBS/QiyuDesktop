'use strict';
// Fullscreen WebGL2 programs. Time is local to each desktop and does not advance while suspended.
const vertexSource=`#version 300 es
out vec2 coord;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  coord=vec2(p.x,1.-p.y);
  gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const commonSource=`#version 300 es
precision highp float;
in vec2 coord;
out vec4 color;
uniform vec2 res,aim;
uniform float t,force;
uniform vec3 clickAt;
uniform sampler2D photo,pines;
uniform int variant;
#define AR (res.x/res.y)
#define PI 3.14159265
#define sat(v) clamp(v,0.,1.)
float hash(vec2 p){
 vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float noise(vec2 uv){
 vec2 i=floor(uv),f=fract(uv);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fb(vec2 p){
 float v=0.,a=.52;
 for(int i=0;i<4;i++){v+=a*noise(p);p=mat2(1.64,1.18,-1.18,1.64)*p+13.1;a*=.49;}
 return v;
}
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float line(float d,float w){return 1.-smoothstep(0.,w,abs(d));}
float stars(vec2 p,float k){
 vec2 a=p*k,cell=floor(a),u=fract(a)-.5;
 float s=hash(cell);if(s<.82)return 0.;
 vec2 off=vec2(hash(cell+8.),hash(cell-19.))*.64-.32;
 float d=length(u-off);
 float pulse=.67+.33*sin(t*(.92+s*1.8)+s*918.);
 return pulse*pow(s,8.)*(line(d,.041+.058*s)+.155*line(d,.23));
}
float age(){return clickAt.z;}
float impulse(){return exp(-age()*2.8)*sin(age()*7.5);}
vec2 relative(vec2 p){return (p-clickAt.xy)*vec2(AR,1.);}
float ripple(vec2 p){
 float r=length(relative(p))-.31*age();
 return sin(r*141.)*exp(-abs(r)*24.-age()*1.43);
}
float meteor(vec2 p,float seed){
 float phase=mod(t+seed,5.7),rnd=hash(vec2(floor((t+seed)/5.7),seed));
 vec2 start=vec2(.46+rnd*.59,-.045+.12*rnd);
 float x=(p.x-start.x)*AR+.69*phase,y=p.y-start.y-.34*phase;
 float d=abs(y+.493*x);
 return (1.-smoothstep(.55,1.25,phase))*smoothstep(0.,.07,phase)*(
  (line(d,.002)+.15*line(d,.012))*smoothstep(-.003,0.,x)*(1.-smoothstep(0.,.39,x))
  +.85*line(length(vec2(x,y)),.008));
}
`;
const lakeSource=`
vec3 scene(vec2 uv){
 bool night=variant==2;
 float w=ripple(uv);
 vec2 a=aim*vec2(.010,.008);
 vec2 p=(uv-.5)*.975+.5+a;
 vec3 sun=night?vec3(.70,.84,1.):vec3(1.,.91,.60);
 float d=max(0.,(p.y-.618)/.382);
 vec3 col;
 if(d>0.){
   // Wave bands get longer and taller in the foreground. Sample the reflection along their normals.
   float z=sqrt(d+.01),x=(p.x-.673)*AR;
   vec2 pos=vec2(x*16./(.48+z),z*68.);
   float h=noise(pos+vec2(-t*.56,1.42*t))+.48*noise(pos*2.43+vec2(t*1.15,-2.4*t))-.74;
   float b=sin(z*184.-t*2.74+x*3.6+3.9*h)*.42+.31*sin(t*3.14+z*315.+x*24.+h);
   float height=(h+b)*(.35+z)*smoothstep(0.,.06,d);
   vec2 delta=vec2(height*.0055,(height+.6*h)*.0082)*(.53+.72*force);
   delta+=normalize(relative(uv)+.0001)*w*.019;
   col=texture(photo,p+delta).rgb;
   float spread=.038+.117*z;
   float reflectLight=exp(-abs(x+.046*h+.018*b)/spread);
   float twinkle=smoothstep(.34,.78,h+.68*b+.23*noise(pos*5.-t));
   col+=sun*(.061*b+.103*h+.051*w)*(.5+.44*force);
   col+=sun*twinkle*(.75*reflectLight+.052)*(1.-.65*d);
   col+=sun*.065*line(fract(z*23.-t*.55+h*.26)-.5,.06)*(.2+reflectLight);
   col+=vec3(.26,.62,.85)*max(0.,w)*.54;
 }else{
   col=texture(photo,p).rgb;
   float clouds=fb(vec2(p.x*AR*2.9-t*.073,p.y*10.5)+vec2(a.x*3.,.32*sin(t*.18)));
   float high=fb(vec2(p.x*AR*5.-t*.142,p.y*18.-.022*t));
   float mist=smoothstep(.41,.80,clouds*.8+.34*high)*smoothstep(.01,.25,p.y)*(1.-smoothstep(.32,.49,p.y));
   col=mix(col,night?vec3(.50,.52,.87):vec3(1.,.89,.83),mist*(night?.21:.38));
   if(night){
     col+=(stars(vec2(p.x*AR,p.y),52.)*.64+meteor(p,1.)+meteor(p,4.1)*.68)
        *vec3(.72,.84,1.)*(1.-smoothstep(.25,.43,p.y));
   }
   float glow=exp(-length((p-vec2(.673,.456))*vec2(AR,1.))*8.);
   col+=sun*glow*(.066*sin(t*.78)+.14*impulse());
   col+=sun*.03*sin(p.x*17.+t*.56+clouds)*smoothstep(.2,.56,p.y);
 }
 vec2 treeUV=(uv-.5)*.940+.5+aim*vec2(.027,.021);
 vec4 tree=texture(pines,treeUV);
 col=mix(col,tree.rgb,tree.a);
 return col;
}`;
const orbitSource=`
// Analytic ray intersections with an oblate-looking banded world, orbital plane and a small moon.
float ball(vec3 o,vec3 d,float r){
 float b=dot(o,d),h=b*b-dot(o,o)+r*r;
 return h<0.?1e4:-b-sqrt(h);
}
float rings(float r){
 float grain=.43+.17*sin(r*241.)+.12*sin(r*424.)+.13*sin(r*67.);
 return (smoothstep(1.13,1.20,r)*(1.-smoothstep(1.96,2.03,r))*
 (.54+.52*grain)*(.26+.74*smoothstep(.012,.025,abs(r-1.7)))*
 (.52+.48*smoothstep(.002,.011,abs(r-1.86))))+.18*line(r-2.10,.026);
}
vec3 scene(vec2 uv){
 vec2 pix=(uv-vec2(.635,.534))*vec2(AR,-1.);
 vec2 st=pix+aim*.016;
 float n=fb(st*3.7+vec2(.021*t,0.));
 float cloud=pow(sat(1.-abs(st.y-.35*st.x+.35*sin(st.x*2.3)+n*.26)*1.58),3.);
 vec3 col=vec3(.014,.021,.069)+mix(vec3(.094,.29,.52),vec3(.44,.12,.39),n)*cloud*(.25+1.6*n*n);
 col+=vec3(.91,.91,1.)*(.54*stars(st+vec2(.0015*t,0.),65.)+.77*stars(st+aim*.018,28.));
 col+=vec3(.29,.28,.46)*meteor(uv,3.);
 float spin=.071*sin(t*.22)+aim.x*.245+.086*impulse();
 vec3 eye=vec3(0.,0.,4.58-.12*impulse());
 vec3 ray=normalize(vec3(pix+aim*vec2(.047,-.033),-1.16));
 eye.xz=rot(spin)*eye.xz;ray.xz=rot(spin)*ray.xz;
 eye.yz=rot(aim.y*.16-.034*sin(t*.3))*eye.yz;ray.yz=rot(aim.y*.16-.034*sin(t*.3))*ray.yz;
 vec3 axis=normalize(vec3(-.31,.89,.32));
 vec3 sun=normalize(vec3(-.92,.70,.27));
 float near=ball(eye,ray,.87),rd=-dot(eye,axis)/dot(ray,axis);
 vec3 ring=eye+rd*ray;float radius=length(ring);
 float ang=t*.29+.44*aim.x+.55+impulse()*.25;
 vec3 moon=vec3(2.25*cos(ang),.71*cos(ang)-.28*sin(ang),1.87*sin(ang));
 float m=ball(eye-moon,ray,.119);
 float edge=length(cross(eye,ray));
 col+=vec3(.31,.61,.94)*exp(-abs(edge-.875)*12.)*.6;
 if(near<100.){
   vec3 pos=eye+near*ray,normal=pos/.87;
   float mu=dot(normal,sun),lat=dot(normal,axis);
   vec3 spinPos=normal;spinPos.xz=rot(t*.128)*spinPos.xz;
   float turb=fb(spinPos.xz*4.1+vec2(t*.035,lat*7.));
   float lat2=lat+.028*turb+.015*sin(lat*19.+spinPos.z*4.+t*.23);
   float v=.50+.18*sin(19.*lat2)+.21*sin(lat2*32.+1.6)+.065*sin(184.*lat2)+.045*sin(340.*lat2)+.17*turb;
   vec3 body=mix(vec3(.18,.32,.53),vec3(.83,.45,.27),smoothstep(.16,.62,v));
   body=mix(body,vec3(1.,.90,.68),smoothstep(.54,.93,v));
   float shadowD=-dot(pos,axis)/dot(sun,axis);
   float shade=shadowD>0.?1.-.77*rings(length(pos+sun*shadowD)):1.;
   float rim=pow(1.-max(0.,dot(normal,-ray)),2.7);
   col=body*(.062+1.23*pow(max(mu,0.),.67)*shade)+vec3(.027,.049,.114)*(1.-max(0.,mu));
   col+=vec3(.54,.84,1.)*rim*(.34+.76*max(0.,mu));
 }
 if(rd>0. && rd<near && radius<2.2){
   float lit=ball(ring,sun,.867)<100. && dot(sun,-ring)>0.? .17 : 1.;
   vec3 rc=mix(vec3(.5,.65,.92),vec3(1.,.78,.54),smoothstep(1.87,1.2+1.,2.7-radius*.46));
   rc*=lit*(.88+.15*sin(radius*286.)+.095*sin(radius*114.-t*.5));
   col=mix(col,rc,rings(radius));
 }
 if(m<min(near,rd>0.&&rings(radius)>.5?rd:1e4)){
  vec3 norm=normalize(eye+ray*m-moon);
  col=vec3(.68,.74,.91)*(.13+max(0.,dot(norm,sun)))*(.72+.37*fb(norm.xy*7.));
 }
 float dust=stars(st*1.1+vec2(-t*.013,.003*t)+aim*.115,14.);
 return col+vec3(.69,.85,1.)*dust*.62;
}`;
const highwaySource=`
vec3 scene(vec2 uv){
 vec2 p=(uv-vec2(.61,.552))*vec2(AR,1.);
 p=rot(-.04*aim.x)*p;
 p.x+=.084*aim.x+.027*sin(t*.33);
 p.y-=aim.y*.056;
 vec2 c=p-vec2(0,-.117);
 float radius=length(c);
 vec3 sun=mix(vec3(1.,.23,.43),vec3(1.,.97,.49),sat(.49-3.6*c.y));
 vec3 col=mix(vec3(.073,.025,.22),vec3(.84,.13,.51),pow(sat(1.+p.y*1.84),2.8));
 col+=vec3(.7,.26,.094)*exp(-4.6*radius);
 col+=stars(p+aim*.011,43.)*vec3(.40,.53,.90)*smoothstep(.14,.42,-p.y);
 float slice=smoothstep(.06,.09,fract((c.y+t*.007)*43.)-.44*smoothstep(-.1,.16,c.y));
 col=mix(col,sun,(1.-smoothstep(.175,.177,radius))*max(slice,1.-smoothstep(-.067,-.064,c.y)));
 for(int i=0;i<5;i++){
   float k=float(i),x=p.x+.006*k*aim.x+sin(t*.29)*.011*k;
   float hill=abs(x)*.45*fb(vec2(x*8.,k*31.))+.16*noise(vec2(x*12.+k*53.,k+5.))-.031*k;
   hill*=smoothstep(.002,.255,abs(x));
   float d=p.y+hill-.002*k;
   if(d>0.)col=mix(vec3(.51,.088,.48),vec3(.045,.038,.17),.16+.165*k)
     +vec3(.29,.12,.52)*exp(-d*105.)+vec3(.1,.02,.26)*max(0.,sin(81.*x+29.*d));
 }
 if(p.y>.0){
   float y=p.y,z=.32/max(.0005,y);
   float travel=t*2.7+impulse()*.7;
   float x=(p.x+.096*aim.x*y)*z;
   float fog=1.-exp(-y*21.);
   float strip=abs(x),side=smoothstep(.36,.365,strip);
   float lane=fract((z-travel)*1.6);
   vec2 b=vec2(x*5.,(z-travel)*1.4);
   vec2 g=abs(fract(b+.5)-.5)/max(vec2(.001),fwidth(b));
   float grid=1.-smoothstep(0.,1.48,min(g.x,g.y));
   vec3 road=vec3(.058,.035,.15)+vec3(.59,.13,.31)*exp(-abs(p.x)*13.-y*9.);
   road+=vec3(.20,.42,1.)*side*grid*(.65+.28*cos(z*.93));
   road+=vec3(1.,.10,.54)*(.79*line(strip-.36,.008)+.43*exp(-52.*abs(strip-.36)));
   road+=vec3(.27,.86,1.)*line(strip-.325,.006);
   road+=vec3(.97,.65,.96)*line(strip-.117,.007)*smoothstep(.34,.44,lane)*fog;
   road+=vec3(.21,.10,.34)*side*line(fract(x*18.)-.5,.04);
   road+=vec3(.42,.08,.35)*.32*noise(vec2(p.x*125.,z*4.-travel*18.));
   col=mix(vec3(1.,.46,.43),road,fog);
 }
 // Rows of lamp posts in perspective, travelling past the camera.
 for(int i=0;i<17;i++){
   float z=.35+mod(float(i)*1.06-t*2.7-impulse()*.7,18.02);
   float x=.62/z,h=.32/z;
   vec2 b=vec2(abs(p.x+.096*aim.x*h)-x,p.y-h);
   vec3 neon=mix(vec3(.18,.87,1.),vec3(1.,.11,.48),step(0.,p.x));
   float d=length(vec2(b.x,b.y-clamp(b.y,-.51/z,0.)));
   col+=neon*min(1.,4./z)*(.52*line(d,.006/z+.0007)+.35*exp(-d*z*88.));
   col+=neon*.33*exp(-length(vec2(b.x,b.y+.51/z))*z*42.);
 }
 return col;
}`;
const auroraSource=`
vec3 scene(vec2 uv){
 vec2 p=(uv-.5)*vec2(AR,1.)+aim*.029;
 vec2 sky=vec2(p.x,p.y);
 float low=uv.y-.729;
 if(low>0.){
    sky.y=.229-low*.84+.012*sin(low*210.+t*2.)+.027*noise(vec2(p.x*12.,low*162.-t*1.6));
    sky.x+=.035*sin(low*145.+t*2.5)+.017*ripple(uv);
 }
 vec3 col=mix(vec3(.009,.021,.113),vec3(.079,.35,.49),smoothstep(-.43,.24,sky.y));
 col+=vec3(.71,.83,1.)*stars(sky,52.);
 col+=vec3(.81,1.,1.)*meteor(uv,1.8);
 for(int i=0;i<3;i++){
   float k=float(i);
   float x=sky.x+.136*sin(t*.47+k*.68)+aim.x*(.04+.02*k);
   float l=.074*sin(x*6.+.71*t+k*2.)+.061*sin(x*3.1-t*.48+k)+.019*sin(x*20.+t*.93);
   float y=sky.y+.06+.086*k+l+.032*noise(vec2(x*21.,t*.41+k));
   float fold=.38+.7*noise(vec2(38.*x+l*8.,t*.73))+.24*sin(x*362.+l*195.+t*1.4);
   float light=exp(-abs(y)*(y>0.?46.:7.1))*fold*(.8+.34*sin(6.*x+t*.84));
   col+=light*mix(vec3(.025,.88,.51),vec3(.46,.19,.95),smoothstep(.0,2.4,k-y*5.));
 }
 for(int i=0;i<4;i++){
    float k=float(i);
    float x=sky.x+aim.x*.016*k;
    float altitude=fb(vec2(x*(3.5+k*.7)+k*31.,k*37.));
    float h=sky.y-.195+(altitude*.32-.06)*(1.-.19*k);
    float shade=fb(vec2(x*41.,sky.y*6.7+k*23.));
    if(h>0.)col=mix(vec3(.20,.33,.51),vec3(.011,.054,.145),.26*k+.18)
           +vec3(.38,.66,.74)*smoothstep(.29,.76,shade)*exp(-h*22.)*(1.-k*.22);
 }
 if(low>0.)col=col*.54+vec3(.041,.082,.17);
 if(low>-.2+.18*(1.-min(1.,abs(p.x)))+.09*noise(vec2(p.x*3.5,47.)))
   col=mix(col,vec3(.031,.098,.186),smoothstep(.38,.86,abs(p.x)));
 for(int i=0;i<3;i++){
  float k=float(i),scale=17.+k*12.;
  vec2 s=(p+aim*(.08-.022*k))*scale;
  s+=vec2(.6*sin(t*.72+k)+t*.83,-t*(1.60+k*.35));
  vec2 cell=floor(s),v=fract(s)-.5;
  vec2 offset=vec2(hash(cell),hash(cell+2.))-.5;
  float d=length(v-offset*.74);
  col+=vec3(.82,.94,1.)*line(d,.08-k*.023)*(.17+hash(cell+7.)*.69)*step(.65,hash(cell+3.));
 }
 return col;
}`;
const fragEnd=`
void main(){
 vec2 p=coord;
 vec3 rgb=scene(p);
 float ring=ripple(p);
 rgb+=vec3(.36,.64,.94)*max(0.,ring)*.72;
 rgb+=.24*vec3(.68,.91,1.)*exp(-length(relative(p))*9.-age()*3.);
 rgb+=(hash(gl_FragCoord.xy)-.5)*.012;
 color=vec4(rgb,1.);
}`;
