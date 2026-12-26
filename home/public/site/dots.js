// Liquid dots, node letters, the mountain and the year spiral. Canvas only, no DOM writes.
const TAU=Math.PI*2, clamp=(v,a,b)=>v<a?a:v>b?b:v;
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Liquid: a pool of dots on springs. Linked dots fuse with concave bridges. */
class Liquid{
  constructor(cv){this.cv=cv;this.c=cv.getContext('2d');this.d=[];this.L=new Map();this.want=new Set();this.ptr={x:0,y:0,on:false,R:120,F:5200};this.dust=[];this.cal=[];this.K=95;this.C=13.5;this.raf=0;this.size()}
  size(){const r=Math.max(2,devicePixelRatio||1);this.W=this.cv.clientWidth;this.H=this.cv.clientHeight;this.cv.width=this.W*r;this.cv.height=this.H*r;this.c.setTransform(r,0,0,r,0,0)}
  /* shape: {dots:[[x,y,r]],links:[[i,j]]}. Extra dots double up on a target, so words split and merge like drops */
  to(shape,o={}){
    const n=shape.dots.length,d=this.d,snap=o.snap||calm();
    if(!d.length)for(let i=0;i<n;i++){const s=o.from?o.from(i):shape.dots[i];d.push({x:s[0],y:s[1],r:s[2],vx:0,vy:0,tx:s[0],ty:s[1],tr:s[2],w:0})}
    for(let i=d.length,m=i;i<n;i++)d.push({...d[Math.floor(i*m/n)%m],n:null});
    const N=d.length,by=(a,b)=>a[1]-b[1]||a[2]-b[2];
    const pi=d.map((p,i)=>[i,Math.round(p.x/6),p.y]).sort(by),ti=shape.dots.map((p,i)=>[i,Math.round(p[0]/6),p[1]]).sort(by),rep=new Array(n);
    pi.forEach(([k],q)=>{const j=ti[Math.floor(q*n/N)][0],t=shape.dots[j],p=d[k];if(rep[j]===undefined)rep[j]=k;
      p.n=t;p.w=snap?0:(o.wait?o.wait(t,p,j):0);if(snap){[p.x,p.y,p.r]=t;[p.tx,p.ty,p.tr]=t;p.vx=p.vy=0;p.n=null}});
    this.want=new Set(shape.links.map(([a,b])=>{const i=rep[a],j=rep[b];return i<j?i*4096+j:j*4096+i}));
    if(snap){this.L.clear();for(const k of this.want)this.L.set(k,1)}
    this.swirl=o.swirl??2.6;this.wake()}
  /* loose grains: they fly to the strokes of a shape, then sink into it */
  gather(shape,wait){const L=shape.links.map(([a,b])=>[shape.dots[a],shape.dots[b]]).sort((a,b)=>a[0][0]+a[1][0]-b[0][0]-b[1][0]),D=this.dust.sort((a,b)=>a.x-b.x),N=D.length;
    D.forEach((p,i)=>{const[a,b]=L[clamp(Math.floor((i+(Math.random()-.5)*N*.05)/N*L.length),0,L.length-1)],t=Math.random(),o=Math.random()*TAU,m=a[2]*.6*Math.sqrt(Math.random());p.n=[a[0]+(b[0]-a[0])*t+m*Math.cos(o),a[1]+(b[1]-a[1])*t+m*Math.sin(o),p.r];p.w=wait?wait(p):Math.random()*.1;p.go=1;p.cell=null})}
  step(dt){let hot=0;const P=this.ptr,d=this.d;this.pre&&(this.pre(dt),hot=1);
    if(this.dust.length){hot=1;for(const p of this.dust){if(p.n){p.w-=dt;if(p.w<=0){const[x,y]=p.n,dx=x-p.x,dy=y-p.y,s=p.go?4+p.z*3.2:0;p.vx-=dy*s;p.vy+=dx*s;p.tx=x;p.ty=y;p.n=null;p.fly=p.go}}
      const k=p.fly?135:230,c=p.fly?17:22;let ax=k*(p.tx-p.x)-c*p.vx,ay=k*(p.ty-p.y)-c*p.vy;if(P.on){const dx=p.x-P.x,dy=p.y-P.y,q=Math.hypot(dx,dy)||1;if(q<P.R){const f=(1-q/P.R)**2*P.F;ax+=dx/q*f;ay+=dy/q*f}}
      p.vx+=ax*dt;p.vy+=ay*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.fly&&(p.age=(p.age||0)+dt)>.36)p.tr=0;p.r+=(p.tr-p.r)*(1-Math.exp(-(p.fly?9:16)*dt))}
      if(this.dust.some(p=>p.fly&&p.r<.25))this.dust=this.dust.filter(p=>!(p.fly&&p.r<.25))}
    /* the year: one dot a day, each on its own spring */
    const M=this.day;for(const p of this.cal){if(p.n){p.w-=dt;hot=1;if(p.w>0)continue;const[x,y,r]=p.n,s=p.sw||0;p.vx-=(y-p.y)*s;p.vy+=(x-p.x)*s;p.tx=x;p.ty=y;p.tr=r;p.n=null}
      let r=p.tr;if(M&&r){const D=Math.hypot(p.tx-M.tx,p.ty-M.ty)/this.calP;r=p===M?this.calP*.62:D<4?r+(1-D/4)**2*this.calP*.2:r}
      p.vx+=(120*(p.tx-p.x)-16*p.vx)*dt;p.vy+=(120*(p.ty-p.y)-16*p.vy)*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=(r-p.r)*(1-Math.exp(-12*dt));if(Math.abs(p.vx)+Math.abs(p.vy)>.6||Math.abs(r-p.r)>.04)hot=1}
    for(const p of d){
      if(p.n){p.w-=dt;if(p.w<=0){const[x,y,r]=p.n,dx=x-p.x,dy=y-p.y;p.vx+=-dy*this.swirl;p.vy+=dx*this.swirl;p.tx=x;p.ty=y;p.tr=r;p.n=null}hot=1}
      let ax=this.K*(p.tx-p.x)-this.C*p.vx,ay=this.K*(p.ty-p.y)-this.C*p.vy;
      if(P.on){const dx=p.x-P.x,dy=p.y-P.y,q=Math.hypot(dx,dy)||1;if(q<P.R){const f=(1-q/P.R)**2*P.F;ax+=dx/q*f;ay+=dy/q*f}}
      p.vx+=ax*dt;p.vy+=ay*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=(p.tr-p.r)*(1-Math.exp(-9*dt));
      if(Math.abs(p.vx)+Math.abs(p.vy)>.6||Math.abs(p.tr-p.r)>.05)hot=1}
    for(const k of this.want)if(!this.L.has(k))this.L.set(k,0);
    for(const[k,s]of this.L){const w=this.want.has(k),q=s+((w?1:0)-s)*(1-Math.exp(-(w?6:15)*dt));if(!w&&q<.02)this.L.delete(k);else{this.L.set(k,q);if(Math.abs(q-(w?1:0))>.01)hot=1}}
    return hot}
  bridge(a,b,s){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),m=Math.min(a.r,b.r);if(d<1||m<.4)return;
    const far=d/(a.r+b.r),e=far<1.38?1:far<1.8?1-(far-1.38)*.68:.7*(1-(far-1.8)/1.5);let n=m*s*(this.neck?this.neck(far):e);if(n<.4)return;const c=this.c,ux=dx/d,uy=dy/d;
    if(n>m*.985){c.beginPath();c.moveTo(a.x-uy*a.r,a.y+ux*a.r);c.lineTo(b.x-uy*b.r,b.y+ux*b.r);c.lineTo(b.x+uy*b.r,b.y-ux*b.r);c.lineTo(a.x+uy*a.r,a.y-ux*a.r);c.fill();return}
    if(d<a.r+b.r){const h=(d*d+a.r*a.r-b.r*b.r)/(2*d),q=Math.sqrt(Math.max(0,a.r*a.r-h*h));n=Math.min(m*.984,Math.max(n,q+.05))}
    let lo=1e-3,hi=2e4,R,h,t;for(let i=0;i<34;i++){R=Math.sqrt(lo*hi);h=n+R;t=Math.sqrt(Math.max((a.r+R)**2-h*h,0));(t+Math.sqrt(Math.max((b.r+R)**2-h*h,0))<d)?lo=R:hi=R}
    c.beginPath();
    for(const g of[1,-1]){const nx=-uy*g,ny=ux*g,cx=a.x+ux*t+nx*h,cy=a.y+uy*t+ny*h,f=a.r/(a.r+R),e=b.r/(b.r+R);
      let a1=Math.atan2(a.y+(cy-a.y)*f-cy,a.x+(cx-a.x)*f-cx),a2=Math.atan2(b.y+(cy-b.y)*e-cy,b.x+(cx-b.x)*e-cx);if(g<0)[a1,a2]=[a2,a1];
      let q=a2-a1;while(q>Math.PI)q-=TAU;while(q<-Math.PI)q+=TAU;c.arc(cx,cy,R,a1,a2,q<0)}
    c.closePath();c.fill()}
  draw(){const c=this.c,d=this.d;c.clearRect(0,0,this.W,this.H);c.fillStyle=getComputedStyle(this.cv).color;
    c.beginPath();for(const p of this.cal){if(p.r<.2)continue;c.moveTo(p.x+p.r,p.y);c.arc(p.x,p.y,p.r,0,TAU)}for(const p of this.dust){if(p.r<.2)continue;c.moveTo(p.x+p.r,p.y);c.arc(p.x,p.y,p.r,0,TAU)}for(const p of d){if(p.r<.2)continue;c.moveTo(p.x+p.r,p.y);c.arc(p.x,p.y,p.r,0,TAU)}c.fill();
    for(const[k,s]of this.L)this.bridge(d[Math.floor(k/4096)],d[k%4096],s);this.after&&this.after()}
  wake(){if(!this.raf){this.t=performance.now();this.raf=requestAnimationFrame(this.tick)}}
  tick=t=>{let dt=Math.min(.04,(t-this.t)/1000);this.t=t;let hot=0;for(let i=0;i<4;i++)hot=this.step(dt/4);this.draw();this.raf=hot||this.ptr.on?requestAnimationFrame(this.tick):0}
  stop(){cancelAnimationFrame(this.raf);this.raf=0}
}
/* node letters, 3 wide and 5 tall, written as strokes */
const col=x=>[0,1,2,3,4].map(y=>[x,y]);
const GL={G:[[[2,0],[1,0],[0,1],[0,2],[0,3],[1,4],[2,4],[2,3],[2,2]]],H:[col(0),[[0,2],[1,2],[2,2]],col(2)],E:[[[2,0],[1,0],[0,0],...col(0).slice(1),[1,4],[2,4]],[[0,2],[1,2]]],A:[[[0,4],[0,3],[0,2],[0,1],[1,0],[2,1],[2,2],[2,3],[2,4]],[[0,2],[1,2],[2,2]]],T:[[[0,0],[1,0],[2,0]],[[1,0],[1,1],[1,2],[1,3],[1,4]]],
W:[[...col(0),[1,3],[2,4],[2,3],[2,2],[2,1],[2,0]]],O:[[[1,0],[0,1],[0,2],[0,3],[1,4],[2,3],[2,2],[2,1],[1,0]]],R:[[...col(0)],[[0,0],[1,0],[2,1],[1,2],[0,2]],[[1,2],[2,3],[2,4]]],K:[col(0),[[0,2],[1,2],[2,1],[2,0]],[[1,2],[2,3],[2,4]]],B:[col(0),[[0,0],[1,0],[2,1],[1,2],[0,2]],[[1,2],[2,3],[1,4],[0,4]]],U:[[[0,0],[0,1],[0,2],[0,3],[1,4],[2,3],[2,2],[2,1],[2,0]]],
X:[[[0,0],[0,1],[1,2],[2,3],[2,4]],[[2,0],[2,1],[1,2],[0,3],[0,4]]],P:[col(0),[[0,0],[1,0],[2,1],[1,2],[0,2]]],I:[col(0)],N:[[[0,4],[0,3],[0,2],[0,1],[0,0]],[[0,1],[1,2],[2,3]],col(2)],C:[[[2,0],[1,0],[0,1],[0,2],[0,3],[1,4],[2,4]]],S:[[[2,0],[1,0],[0,1],[1,2],[2,3],[1,4],[0,4]]],M:[[[0,4],[0,3],[0,2],[0,1],[0,0],[1,1],[2,0],[2,1],[2,2],[2,3],[2,4]]],L:[[...col(0),[1,4],[2,4]]],F:[[[2,0],[1,0],[0,0],...col(0).slice(1)],[[0,2],[1,2]]],V:[[[0,0],[0,1],[0,2],[.45,3],[1,4],[1.55,3],[2,2],[2,1],[2,0]]],Z:[[[0,0],[1,0],[2,0],[2,1],[1,2],[0,3],[0,4],[1,4],[2,4]]],D:[[...col(0)],[[0,0],[1,0],[2,1],[2,2],[2,3],[1,4],[0,4]]],Y:[[[0,0],[0,1],[1,2],[2,1],[2,0]],[[1,2],[1,3],[1,4]]]};
function word(w,cx,cy,maxW,maxG,left){let x=0;const D=[],L=[],G=1.75;for(const ch of w){const m=new Map();for(const s of GL[ch]){let p=-1;for(const[a,b]of s){const k=a+','+b;let i=m.get(k);if(i===undefined){i=D.length;m.set(k,i);D.push([x+a,b])}if(p>=0)L.push([p,i]);p=i}}x+=(ch==='I'?0:2)+G}
  x-=G;const g=Math.min(maxG,maxW/(x+.8)),r=g*.4,ox=left?cx+r:cx-x*g/2,oy=cy-2*g;return{dots:D.map(([a,b])=>[ox+a*g,oy+b*g,r]),links:L,g,w:x*g+2*r}}
/* a mountain range in a dot screen. u runs -1 to 1, v is height 0 to 1, L is where the light comes from */
const PEAKS=[[-.47,.43,.55],[.45,.5,.66],[.77,.22,.31],[-.79,.2,.25],[-.03,.64,1]];
function ridge(u,v,L){for(const[c,w,h]of PEAKS){const a=Math.abs(u-c)/w;if(a>=1)continue;const top=h*(1-a)+(1-a)*a*(.09*Math.sin(u*19+c*9)+.05*Math.sin(u*43+c*3));if(v>top)continue;
    const s=(1-v/h),x=c+s*(.075*Math.sin(v*11+c*7)+.035*Math.sin(v*27+c)),side=clamp((u-x)/.035,-1,1),snow=v>h*(.6+.09*Math.sin(u*34+c*5)+.05*Math.sin(u*67)),
      fold=.5+.5*Math.sin((u-x)*(side>0?46:-38)+v*(side>0?26:22)+c*11);let k=.5+.5*side*L;k=snow?.17+.38*k*k:.33+.67*k-(.2*fold*(.35+.65*(1-Math.abs(k-.5)*2))+.12*fold);
    const f=clamp(v/.2,0,1);return Math.max(.17,k*(.3+.74*f*f*(3-2*f)))}return 0}
/* a year of GitHub coiled up like the icon: one dot a day, first day in the middle, today on the rim */
class Year{
  constructor(cv,cap,CAL){this.cv=cv;this.cap=cap;this.g=cv.getContext('2d');this.idle=cap?cap.textContent:'';const n=CAL.n.length,mx=Math.max(...CAL.n),so=[...CAL.n].sort((a,b)=>a-b),t0=+new Date(CAL.from+'T12:00:00Z'),P=1/Math.sqrt(n/Math.PI)*.965;let th=Math.PI*1.2;
    this.P=P;this.D=CAL.n.map((v,i)=>{const r=P*th/(Math.PI*2),d={v,th,r,k:.17+.35*(.45*Math.sqrt(v/mx)+.55*(so.indexOf(v)/n)**1.7),q:0,s:0,b:0,u:0,l:0,date:new Date(t0+i*864e5)};th+=P/Math.max(r,P*.6);return d});this.m=null;this.raf=0;
    const mv=e=>{const b=cv.getBoundingClientRect();this.at(e.clientX-b.left,e.clientY-b.top)};cv.addEventListener('pointermove',mv);cv.addEventListener('pointerdown',mv);cv.addEventListener('pointerleave',()=>{this.m=null;this.say();this.wake()});
    this.ro=new ResizeObserver(()=>{const was=this.W;if(cv.clientWidth===was)return;this.size();if(!was&&this.W)this.play();else this.wake()});this.ro.observe(cv)}
  size(){const c=this.cv,r=Math.max(2,window.devicePixelRatio||1);this.W=c.clientWidth;if(!this.W)return;c.width=c.height=this.W*r;this.g.setTransform(r,0,0,r,0,0);this.R=this.W/2-4;this.D.forEach(d=>{d.x=this.W/2+d.r*this.R*Math.cos(d.th);d.y=this.W/2+d.r*this.R*Math.sin(d.th)})}
  play(){this.still=matchMedia('(prefers-reduced-motion: reduce)').matches;this.D.forEach((d,i)=>{d.q=this.still?1:0;d.s=0;d.l=this.still?0:.1+i*.0036});this.wake()}
  say(){if(!this.cap)return;const k=this.m;this.cap.textContent=k?k.v.toLocaleString('en-US')+' on '+k.date.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'}):this.idle}
  at(x,y){let k=null,b=(this.P*this.R*1.1)**2;for(const d of this.D){const q=(d.x-x)**2+(d.y-y)**2;if(q<b){b=q;k=d}}if(k!==this.m){this.m=k;this.say();this.wake()}}
  wake(){if(!this.raf&&this.W){this.t=performance.now();this.raf=requestAnimationFrame(this.tick)}}
  tick=t=>{const dt=Math.min(.033,(t-this.t)/1000);this.t=t;let hot=0;const g=this.g,m=this.m,p=this.P*this.R,c=this.W/2;g.clearRect(0,0,this.W,this.W);g.fillStyle=getComputedStyle(this.cv).color;g.beginPath();
    for(const d of this.D){if(d.l>0){d.l-=dt;hot=1;continue}
      let f=0;if(m){const D=Math.hypot(d.x-m.x,d.y-m.y)/p;f=d===m?1:D<4.5?(1-D/4.5)**2*.45:0}
      if(this.still){d.q=1;d.b=f}else for(let i=0;i<2;i++){d.s+=(70*(1-d.q)-13.5*d.s)*dt/2;d.q+=d.s*dt/2;d.u+=(230*(f-d.b)-17*d.u)*dt/2;d.b+=d.u*dt/2}
      if(Math.abs(1-d.q)>.002||Math.abs(d.s)>.004||Math.abs(f-d.b)>.004||Math.abs(d.u)>.01)hot=1;
      const a=d.th-(1-d.q)*2.4,R=d.r*this.R*d.q,x=c+R*Math.cos(a),y=c+R*Math.sin(a),r=Math.max(0,p*(d.k+(.62-d.k)*Math.max(0,d.b))*Math.min(1,d.q*1.4));g.moveTo(x+r,y);g.arc(x,y,r,0,Math.PI*2)}
    g.fill();this.raf=hot?requestAnimationFrame(this.tick):0}
  stop(){cancelAnimationFrame(this.raf);this.ro.disconnect()}
}
export{Liquid,Year,word,ridge,clamp,calm};
