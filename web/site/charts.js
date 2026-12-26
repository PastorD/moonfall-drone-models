const $=id=>document.getElementById(id);
const phase=['#ffac59','#61d8e1','#c4a4ff'];
const pi=Math.PI;
function dot(ctx,x,y,r,color,outline=false){
  ctx.beginPath();ctx.arc(x,y,r,0,pi*2);ctx.strokeStyle=ctx.fillStyle=color;
  if(outline)ctx.stroke();else ctx.fill();
}
function stroke(ctx,xy,color,width,dash=[]){
  ctx.beginPath();let start=true;
  for(const [x,y,ok] of xy){
    if(ok===false){start=true;continue}
    if(start){ctx.moveTo(x,y);start=false}else ctx.lineTo(x,y);
  }
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
}
export function instruments(surface,sim,select) {
  const map=$('map'),profile=$('profile'),ctx=map.getContext('2d'),graph=profile.getContext('2d');
  const W=map.width,H=map.height,base=document.createElement('canvas'),b=base.getContext('2d');
  base.width=W/2;base.height=H/2;
  let scale,lastPlan,path=[],route;
  const origin=[W/2,H/2];
  const xy=(x,y)=>[origin[0]+x*scale,origin[1]-y*scale];
  function rebuild(){
    const n=base.width,m=base.height,im=b.createImageData(n,m);
    const radius=Number($('zoom').value);
    scale=(radius===4096?H-40:W)/(2*radius);
    const heights=new Float32Array(n*m),d=2/scale;
    for(let j=0,k=0;j<m;j++)for(let i=0;i<n;i++)heights[k++]=surface.height(d*(i-n/2),d*(m/2-j),d*.4);
    for(let j=0,k=0;j<m;j++)for(let i=0;i<n;i++,k++){
      const h=heights[k],dx=heights[k+(i<n-1?1:0)]-h,dy=heights[k+(j<m-1?n:0)]-h;
      const contour=Math.abs((h/d/6+20)%1-.5)<.021;
      const f=72+Math.min(79,Math.max(-46,(dx-dy)*194/d))+(contour?23:0);
      im.data.set([.83*f,f,1.1*f,255],4*k);
    }
    b.putImageData(im,0,0);
    if(radius===4096){
      b.beginPath();b.rect(0,0,n,m);b.arc(n/2,m/2,radius*scale/2,0,2*pi);
      b.fillStyle='#10151bdd';b.fill('evenodd');
    }
  }
  function planData(p) {
    lastPlan=p;
    if(!p)return;
    const points=Array.from({length:200},(_,i)=>{const a=p.D*i/199;return [a,surface.height(a*p.u,a*p.v)]});
    const low=Math.min(0,...points.map(a=>a[1])),high=p.maxZ;
    const P=(d,z)=>[10+660*d/p.D,131-100*(z-low)/(high-low)];
    path=points.map(a=>P(...a));route=P;
  }
  function paint(s) {
    const p=s.plan;
    if(p!==lastPlan)planData(p);
    ctx.drawImage(base,0,0,W,H);
    ctx.strokeStyle='#e7f2ff24';ctx.lineWidth=1.2;
    for(let i=-4;i<=4;i++) {
      const a=i*W/8;
      stroke(ctx,[[W/2+a,0],[W/2+a,H]],'#e7f2ff28',1.2);
      stroke(ctx,[[0,H/2+a],[W,H/2+a]],'#e7f2ff28',1.2);
    }
    if(p){
      const end=xy(p.east,p.north);
      stroke(ctx,[origin,end],'#ffb468',4,[10,6]);
      ctx.lineWidth=4;dot(ctx,...end,14,'#ffc180',true);dot(ctx,...end,4,'#ffc180');
      ctx.fillStyle='#fff5e3';ctx.font='bold 22px Grotesk, sans-serif';
      ctx.textAlign=end[0]>W*.75?'right':'left';ctx.fillText('Target',end[0]+(end[0]>W*.75?-21:21),end[1]>40?end[1]-9:end[1]+24);
    }
    stroke(ctx,sim.history.map(a=>xy(a[1],a[2])),'#6bf1ed',3.3);
    dot(ctx,...origin,8,'#eaeef0');dot(ctx,...origin,4,'#34414e');
    dot(ctx,...xy(s.x,s.y),7,'#60fff1');
    ctx.fillStyle='white';ctx.textAlign='left';ctx.font='bold 20px Plex,monospace';
    ctx.fillText('N',26,37);stroke(ctx,[[25,63],[32,46],[39,63]],'#fff',3);
    const bar=Number($('zoom').value)===4096?1000:Math.round(Number($('zoom').value)/4);
    stroke(ctx,[[22,H-20],[22+bar*scale,H-20]],'#eff6ff',4);
    ctx.fillText(bar+' m',22,H-32);
    ctx.textAlign='right';ctx.fillText('E '+s.x.toFixed(0)+'   N '+s.y.toFixed(0)+' m',W-17,H-18);
    graph.clearRect(0,0,680,144);
    if(!p)return;
    graph.beginPath();graph.moveTo(10,140);for(const pt of path)graph.lineTo(...pt);
    graph.lineTo(670,140);graph.fillStyle='#374652';graph.fill();
    stroke(graph,path,'#798995',2);
    for(let i=0;i<3;i++){
      const xs=[0,p.t1,p.t2,p.dur];
      stroke(graph,Array.from({length:65},(_,j)=>{
        const a=p.state(xs[i]+j/64*(xs[i+1]-xs[i]));return route(a.x,a.z);
      }),phase[i],4,i===1?[10,6]:[]);
    }
    const profileXY=a=>route(a[1]*p.u+a[2]*p.v,a[3]);
    stroke(graph,sim.history.map(profileXY),'#fff',2);
    dot(graph,...route(s.x*p.u+s.y*p.v,s.z-.57),6,'#fff');
    graph.font='21px Plex,monospace';graph.fillStyle='#adbed1';
    graph.fillText('Peak '+p.maxZ.toFixed(1)+' m',12,24);
    graph.textAlign='right';graph.fillText('ΔZ '+p.dz.toFixed(1)+' m',668,24);graph.textAlign='left';
  }
  map.onclick=ev=>{
    if(sim.state().stage!=='ready')return;
    const r=map.getBoundingClientRect();
    select(Math.round(((ev.clientX-r.left)/r.width-.5)*W/scale),Math.round((.5-(ev.clientY-r.top)/r.height)*H/scale));
  };
  $('zoom').onchange=()=>{rebuild();paint(sim.state())};
  rebuild();
  function fit(e,n){
    const need=Math.max(Math.abs(e),Math.abs(n)*W/H);
    if(need<=Number($('zoom').value)||$('zoom').value==='4096')return;
    $('zoom').value=String(need<=250?250:need<=1000?1000:4096);
    rebuild();
  }
  return {paint,fit};
}
export function trace(ctx,project,s,history,point,distance) {
  const p=s.plan;
  if(!p)return;
  const world=(x,y,z)=>{
    if(distance<18 && Math.hypot(x-s.x,y-s.y,z+.57-s.z)<1.02)return [0,0,false];
    return project(point.set(x,y,z+.57));
  };
  for(let i=0;i<3;i++){
    const list=p.samples.filter(o=>o.ph===i);
    list.push(p.state([p.t1,p.t2,p.dur][i]));
    const points=list.map(a=>world(a.x*p.u,a.x*p.v,a.z));
    stroke(ctx,points,'#0007',4);stroke(ctx,points,phase[i],2.2,i===1?[6,5]:[]);
  }
  stroke(ctx,history.map(a=>world(a[1],a[2],a[3])),'#fff8',1.8);
  if(distance>=18){
    const [a,b,ok]=project(point.set(s.x,s.y,s.z));
    if(ok){
      ctx.lineWidth=2;dot(ctx,a,b,6,'#14202b');dot(ctx,a,b,6,'white',true);
      dot(ctx,a,b,3,'#60fff1');
    }
  }
  const [x,y,visible]=world(p.east,p.north,p.dz);
  if(visible && s.stage!=='done' && Math.hypot(s.x-p.east,s.y-p.north)>2) {
    ctx.lineWidth=1.8;dot(ctx,x,y,10,'#ffb073',true);dot(ctx,x,y,3,'#ffb073');
    ctx.font='12px Plex, monospace';ctx.fillStyle='#16202bdd';ctx.fillRect(x-35,y-33,70,19);
    ctx.fillStyle='#ffbd7d';ctx.fillText('TARGET',x-21,y-20);
  }
}

// Keep the optical axis clear. The small amber circle marks the ground at
// the landing coordinates, even if the attitude makes it move off centre.
export function downSight(ctx,project,w,h,state,surface,point,target) {
  const x=w/2,y=h/2;
  const lines=[[[-17,0],[-6,0]],[[17,0],[6,0]],[[0,-17],[0,-6]],[[0,17],[0,6]]];
  ctx.save();ctx.translate(x,y);
  for(const [color,width] of [['#080e16d0',3],['#f5fcff',1.25]]){
    for(const line of lines)stroke(ctx,line,color,width);
  }
  ctx.restore();
  const p=state.plan;
  if(!target||!p)return;
  const [a,b,ok]=project(point.set(p.east,p.north,surface.contact(p.east,p.north)));
  if(ok&&a>0&&a<w&&b>0&&b<h){
    ctx.lineWidth=4;dot(ctx,a,b,11,'#1a0e00a8',true);
    ctx.lineWidth=2;dot(ctx,a,b,11,'#ffb073',true);
    dot(ctx,a,b,2,'#ffb073');
  }
}
