import {solveFlight} from './solver.js';
import {range} from './surface.js';
import {settingsOf,dryMass,solveInputs} from './parameters.js';
export {craft,dryMass} from './parameters.js';
export const maxHops=12,minHop=25;

export function landing(surface,vehicle,x,y){
  const levels=vehicle.contacts.slice(0,3).map(([,a,b])=>surface.contact(x+a,y+b));
  const z=Math.max(...levels),spread=z-Math.min(...levels);
  return {z,spread,rough:spread>.37||surface.contact(x,y)>z+.17};
}

// Position the lowest rotated contact sphere on the ground. A tilted
// vehicle cannot start or finish at the upright centre-of-mass height.
function support(surface,vehicle,x,y,u,v,theta,level){
  if(Math.abs(theta)<1e-7)return level;
  const t=theta*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  return Math.max(...vehicle.contacts.map(([,a,b,h,r])=>{
    const axial=a*u+b*v,shift=axial*(c-1)+h*s;
    return surface.contact(x+a+u*shift,y+b+v*shift)+r-h*c+axial*s-vehicle.com;
  }));
}

function solveError(plan){
  const messages={
    lift:'Thrust is below lunar weight. Increase max thrust or lower wet mass.',
    zero:'A lateral hop requires some torque. Increase max torque.',
    pitch0:'Takeoff pitch exceeds the available lift. Reduce pitch or increase thrust.',
    pitch1:'Landing pitch exceeds the available lift. Reduce pitch or increase thrust.'
  };
  if(messages[plan.issue])return messages[plan.issue];
  if(Number.isFinite(plan.ceiling))return 'No verified hop under the height limit. Raise it or shorten this hop.';
  return 'No verified hop within thrust and pitch limits. Try another point or adjust flight settings.';
}

// All coordinates are in the original site frame. The planar solver alone
// sees a relative distance and a relative change in elevation.
export function newPlan(surface,vehicle,east,north,sink=settingsOf(vehicle).sink,start={}) {
  const {x:x0=0,y:y0=0,mass=vehicle.mass}=start;
  const D=Math.hypot(east-x0,north-y0);
  if(!Number.isFinite(D)||D<minHop||D>range)return {error:'Each hop must cover 25 m to 16 km.'};
  if(Math.hypot(east,north)>range)return {error:'Stay within 16 km of the launch site.'};
  if(!surface.inside(east,north))return {error:'Outside the LOLA survey. Select a point within the mapped area.'};
  const u=(east-x0)/D,v=(north-y0)/D;
  const from=landing(surface,vehicle,x0,y0),to=landing(surface,vehicle,east,north);
  if(from.rough||to.rough)return {error:'Rough landing site. Move the '+(from.rough?'previous stop':'target')+' to more level ground.'};
  const available=mass-dryMass(vehicle),cfg=settingsOf(vehicle);
  if(available<=0)return {error:'No propellant remaining.'};
  const input=solveInputs(vehicle,mass,sink);
  const launch=theta=>support(surface,vehicle,x0,y0,u,v,theta,from.z)+
    ((x0||y0||Math.abs(theta)>1e-7) ? .02 : 0);
  const land=theta=>support(surface,vehicle,east,north,u,v,theta,to.z);
  let z0=launch(cfg.mode0==='fixed'?cfg.pitch0:0);
  let dz=land(cfg.mode1==='fixed'?cfg.pitch1:0)-z0,plan;
  // With free or bounded pitch the optimized attitude also determines
  // the two support heights. Iterate to millimetre agreement.
  for(let i=0;i<6;i++){
    if(input.ceiling<=Math.max(0,dz))return {error:'Height limit too low for this landing. Raise it or choose a lower site.'};
    plan=solveFlight({...input,D,dz});
    if(plan.issue)return {error:solveError(plan)};
    if(!plan.ok)return {error:'Insufficient propellant. Need '+plan.mp.toFixed(2)+' kg with '+available.toFixed(2)+' kg left.'};
    z0=launch(plan.start.theta);
    const actual=land(plan.end.theta)-z0;
    if(Math.abs(dz-actual)<.001)break;
    if(i===5)return {error:'Pitch and ground contact did not converge. Try fixed endpoint angles.'};
    dz=actual;
  }
  let minClearance=Infinity;
  // Screen all five collision proxies along the optimized path at
  // sub-metre spacing near the ground. MuJoCo makes the final contact test.
  const steps=Math.max(240,Math.ceil(D*1.5));
  for(let i=1;i<steps;i++){
    const p=plan.state(plan.dur*i/steps),x=x0+p.x*u,y=y0+p.x*v,z=z0+p.z+vehicle.com;
    const th=p.theta*Math.PI/180,c=Math.cos(th),s=Math.sin(th);
    if(cfg.heightMode==='sensor'){
      // Sample the stabilized nadir camera at its rotated mounting point.
      const offset=vehicle.frames.nadir[2];
      const cameraAGL=z+offset*c-surface.height(x+u*offset*s,y+v*offset*s);
      if(cameraAGL>input.ceiling+vehicle.com+1e-5)
        return {error:'Camera resolution limit exceeded over terrain. Shorten this hop or relax the sampling limit.'};
    }
    if(z-surface.height(x,y)>12)continue;
    for(const [,a,b,h,r] of vehicle.contacts) {
      const axial=a*u+b*v, shift=axial*(c-1)+h*s;
      const d=z+h*c-axial*s-r-surface.contact(x+a+u*shift,y+b+v*shift);
      if(i/steps>.02 && i/steps<.98) minClearance=Math.min(minClearance,d);
      if(d<-.015) return {error:'Terrain intersects this hop. Choose another landing site.'};
    }
  }
  return Object.assign(plan,{u,v,x0,y0,z0,east,north,spread:to.spread,minClearance,settings:cfg});
}

// Fly the specified order. A failed leg invalidates the dependent suffix.
// Reuse unchanged legs during editing so adding a waypoint costs one solve.
export function planRoute(surface,vehicle,targets,sink=settingsOf(vehicle).sink,start={},previous=[]){
  let {x=0,y=0,mass=vehicle.mass}=start;
  const legs=[];
  let distance=0,time=0,fuel=0,error=null;
  for(const [east,north] of targets){
    if(legs.length===maxHops){error='At most '+maxHops+' hops per route.';break}
    const old=previous[legs.length];
    const p=old&&old.settings===settingsOf(vehicle)&&old.x0===x&&old.y0===y&&old.east===east&&old.north===north&&old.M===mass&&old.terminalVz===-sink?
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
