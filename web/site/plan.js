import {solveFlight} from './solver.js';
import {range} from './surface.js';

export const craft={M:250,F:1200,p:15,I:220,Q:20,J:60,pitch0:0,pitch1:0,mode0:'fixed',mode1:'fixed'};
export const maxHops=12,minHop=25;
export const dryMass=vehicle=>vehicle.mass*(1-craft.p/100);

export function landing(surface,vehicle,x,y){
  const levels=vehicle.contacts.slice(0,3).map(([,a,b])=>surface.contact(x+a,y+b));
  const z=Math.max(...levels),spread=z-Math.min(...levels);
  return {z,spread,rough:spread>.37||surface.contact(x,y)>z+.17};
}

// All coordinates are in the original site frame. The planar solver alone
// sees a relative distance and a relative change in elevation.
export function newPlan(surface,vehicle,east,north,sink=.35,start={}) {
  const {x:x0=0,y:y0=0,mass=vehicle.mass}=start;
  const D=Math.hypot(east-x0,north-y0);
  if(!Number.isFinite(D)||D<minHop||D>range)return {error:'Each hop must cover 25 m to 16 km.'};
  if(Math.hypot(east,north)>range)return {error:'Stay within 16 km of the launch site.'};
  if(!surface.inside(east,north))return {error:'Outside the LOLA survey. Select a point within the mapped area.'};
  const u=(east-x0)/D,v=(north-y0)/D;
  const from=landing(surface,vehicle,x0,y0),to=landing(surface,vehicle,east,north);
  if(from.rough||to.rough)return {error:'Rough landing site. Move the '+(from.rough?'previous stop':'target')+' to more level ground.'};
  // Leveled struts give the spherical foot proxies 2 cm of clearance
  // above sloping facets when lifting off again on unprepared ground.
  const z0=from.z+((x0||y0) ? .02 : 0),dz=to.z-z0,available=mass-dryMass(vehicle);
  if(available<=0)return {error:'No propellant remaining.'};
  const plan=solveFlight({...craft,M:mass,p:100*available/mass,D,dz,terminalVz:-sink});
  if(plan.issue)return {error:'No verified hop within thrust and pitch limits. Try another point.'};
  if(!plan.ok)return {error:'Insufficient propellant. Need '+plan.mp.toFixed(2)+' kg with '+available.toFixed(2)+' kg left.'};
  let minClearance=Infinity;
  // Screen all five collision proxies along the optimized path at
  // sub-metre spacing near the ground. MuJoCo makes the final contact test.
  const steps=Math.max(240,Math.ceil(D*1.5));
  for(let i=1;i<steps;i++){
    const p=plan.state(plan.dur*i/steps),x=x0+p.x*u,y=y0+p.x*v,z=z0+p.z+vehicle.com;
    if(z-surface.height(x,y)>12)continue;
    const th=p.theta*Math.PI/180,c=Math.cos(th),s=Math.sin(th);
    for(const [,a,b,h,r] of vehicle.contacts) {
      const axial=a*u+b*v, shift=axial*(c-1)+h*s;
      const d=z+h*c-axial*s-r-surface.contact(x+a+u*shift,y+b+v*shift);
      if(i/steps>.02 && i/steps<.98) minClearance=Math.min(minClearance,d);
      if(d<-.015) return {error:'Terrain intersects this hop. Choose another landing site.'};
    }
  }
  return Object.assign(plan,{u,v,x0,y0,z0,east,north,spread:to.spread,minClearance});
}

// Fly the specified order. A failed leg invalidates the dependent suffix.
// Reuse unchanged legs during editing so adding a waypoint costs one solve.
export function planRoute(surface,vehicle,targets,sink=.35,start={},previous=[]){
  let {x=0,y=0,mass=vehicle.mass}=start;
  const legs=[];
  let distance=0,time=0,fuel=0,error=null;
  for(const [east,north] of targets){
    if(legs.length===maxHops){error='At most '+maxHops+' hops per route.';break}
    const old=previous[legs.length];
    const p=old&&old.x0===x&&old.y0===y&&old.east===east&&old.north===north&&old.M===mass&&old.terminalVz===-sink?
      old:newPlan(surface,vehicle,east,north,sink,{x,y,mass});
    if(p.error){error=p.error;break}
    legs.push(p);
    distance+=p.D;time+=p.dur;fuel+=p.mp;
    mass-=p.mp;x=east;y=north;
  }
  return {legs,distance,time,fuel,reserve:mass-dryMass(vehicle),error};
}

// Each new launch is solved from the settled position and measured
// propellant. A consecutive hop never inherits a fresh tank.
export function replanRemaining(surface,vehicle,targets,sink,state){
  if(!state.summary?.success)return {error:'A successful landing is required.'};
  return planRoute(surface,vehicle,targets,sink,
    {x:state.x,y:state.y,mass:dryMass(vehicle)+state.prop});
}

// Search outward on a small spiral. Rank the sampled foot sites by relief
// and distance, then perform full trajectory checks on a bounded shortlist.
export function nearby(surface,vehicle,route,point,sink){
  const prev=route.legs.at(-1),x=prev?.east??0,y=prev?.north??0;
  const start={x,y,mass:dryMass(vehicle)+route.reserve},candidates=[];
  for(let i=1;i<=128;i++){
    const d=i**.72,a=2.399963*i;
    const e=Math.round(point[0]+d*Math.cos(a)),n=Math.round(point[1]+d*Math.sin(a));
    const distance=Math.hypot(e-x,n);
    if(distance<minHop||distance>range||!surface.inside(e,n))continue;
    const h=landing(surface,vehicle,e,n);
    if(!h.rough)candidates.push({e,n,score:d+h.spread*42});
  }
  for(const {e,n} of candidates.sort((a,b)=>a.score-b.score).slice(0,4)){
    const plan=newPlan(surface,vehicle,e,n,sink,start);
    if(!plan.error)return plan;
  }
}
