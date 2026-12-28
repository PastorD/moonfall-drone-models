import {landingMap} from './landing-map.js';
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
export function instruments(surface,site,vehicle,sim,select) {
  const map=landingMap(surface,site,vehicle,sim,select);
  const graph=$('profile').getContext('2d');
  let lastPlan,path=[],route,preview;
  function setRoute(points,index,badIndex,logs,leg,start,sink){
    preview=leg;map.setRoute(points,index,badIndex,logs,start,sink);
  }
  function planData(p) {
    lastPlan=p;
    if(!p)return;
    const points=Array.from({length:200},(_,i)=>{const a=p.D*i/199;return [a,surface.height(p.x0+a*p.u,p.y0+a*p.v)-p.z0]});
    const low=Math.min(0,...points.map(a=>a[1])),high=p.maxZ;
    const P=(d,z)=>[10+660*d/p.D,131-100*(z-low)/(high-low)];
    path=points.map(a=>P(...a));route=P;
  }
  function paint(s) {
    const p=s.stage==='ready'?preview:s.plan;
    if(p!==lastPlan)planData(p);
    map.paint(s);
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
    if(s.stage!=='ready'){
      const profileXY=a=>route((a[1]-p.x0)*p.u+(a[2]-p.y0)*p.v,a[3]-p.z0);
      stroke(graph,sim.history.map(profileXY),'#fff',2);
      dot(graph,...profileXY([0,s.x,s.y,s.z-.57]),6,'#fff');
    }
    graph.font='21px Plex,monospace';graph.fillStyle='#adbed1';
    graph.fillText('Peak '+p.maxZ.toFixed(1)+' m',12,24);
    graph.textAlign='right';graph.fillText('ΔZ '+p.dz.toFixed(1)+' m',668,24);graph.textAlign='left';
  }
  return {paint,setRoute};
}
export function trace(ctx,project,s,history,point,distance,legs=[],overview=false) {
  const p=s.plan;
  const world=(x,y,z)=>{
    if(distance<18 && Math.hypot(x-s.x,y-s.y,z+.57-s.z)<1.02)return [0,0,false];
    return project(point.set(x,y,z+.57));
  };
  // The selected leg is temporarily absent while placing a new target
  // or correcting a rejected hop. Keep the verified part of the route.
  const labels=[];
  for(const [i,leg] of legs.entries()){
    if(leg===p)continue;
    const arc=leg.samples.map(o=>world(leg.x0+o.x*leg.u,leg.y0+o.x*leg.v,leg.z0+o.z));
    stroke(ctx,arc,'#07111ccc',2.9);
    stroke(ctx,arc,'#c7e6ffeb',1.35);
    const [x,y,visible]=arc.at(-1);
    if(visible){dot(ctx,x,y,4,'#0c1826');dot(ctx,x,y,2.5,'#c7e6ff')}
    // Outbound and return paths can coincide. Tag each one partway
    // from its own start without shifting the projected trajectory.
    if(overview&&arc[0][2]&&visible){
      const [a,b]=arc[0];
      const [u,v,ok]=arc[leg.samples.findIndex(o=>o.x>=.35*leg.D)];
      if(ok&&Math.hypot(u-a,v-b)>26&&Math.hypot(u-x,v-y)>26&&
        !labels.some(l=>Math.hypot(l.x-u,l.y-v)<24))labels.push({x:u,y:v,n:i+1});
    }
  }
  if(p)for(let i=0;i<3;i++){
    const list=p.samples.filter(o=>o.ph===i);
    list.push(p.state([p.t1,p.t2,p.dur][i]));
    const points=list.map(a=>world(p.x0+a.x*p.u,p.y0+a.x*p.v,p.z0+a.z));
    stroke(ctx,points,'#07111cc9',4.4);stroke(ctx,points,phase[i],2.6,i===1?[7,4]:[]);
  }
  if(p)stroke(ctx,history.map(a=>world(a[1],a[2],a[3])),'#fff8',1.8);
  for(const {x,y,n} of labels){
    ctx.save();ctx.font='bold 11px Plex, monospace';ctx.textAlign='center';
    ctx.fillStyle='#c7e6ff';ctx.fillRect(x-.65,y-10,1.3,10);
    dot(ctx,x,y-17,10,'#101d2c');dot(ctx,x,y-17,8.5,'#c7e6ff');
    ctx.fillStyle='#101d2c';ctx.fillText(n,x,y-13.5);ctx.restore();
  }
  if(distance>=18){
    const [a,b,ok]=project(point.set(s.x,s.y,s.z));
    if(ok){
      ctx.lineWidth=2;dot(ctx,a,b,6,'#14202b');dot(ctx,a,b,6,'white',true);
      dot(ctx,a,b,3,'#60fff1');
    }
  }
  if(!p)return;
  const [x,y,visible]=world(p.east,p.north,p.z0+p.dz);
  if(visible && s.stage!=='done' && (s.stage==='ready'||Math.hypot(s.x-p.east,s.y-p.north)>2)) {
    ctx.lineWidth=1.8;dot(ctx,x,y,10,'#ffb073',true);dot(ctx,x,y,3,'#ffb073');
    const label=legs.length>1?'H'+(legs.indexOf(p)+1)+' TARGET':'TARGET';
    ctx.save();ctx.font='12px Plex, monospace';ctx.textAlign='center';
    const width=ctx.measureText(label).width+16;
    const top=overview?15:-35;
    ctx.fillStyle='#16202bdd';ctx.fillRect(x-width/2,y+top,width,19);
    ctx.fillStyle='#ffbd7d';ctx.fillText(label,x,y+top+13);ctx.restore();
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
