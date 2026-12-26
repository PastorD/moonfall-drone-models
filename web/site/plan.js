import {solveFlight} from './solver.js';
import {range} from './surface.js';

export const craft={M:250,F:1200,p:15,I:220,Q:20,J:60,pitch0:0,pitch1:0,mode0:'fixed',mode1:'fixed'};
export function newPlan(surface,vehicle,east,north,sink=.35) {
  const D=Math.hypot(east,north);
  if(!Number.isFinite(D)||D<25||D>range)return {error:'Choose a point 25–4,096 m from launch.'};
  const u=east/D,v=north/D;
  // Hold a fixed north-up heading. Tilt about (-north, east, 0) to fly
  // directly along the selected azimuth without a preliminary yaw turn.
  const feet=vehicle.contacts.slice(0,3);
  const levels=feet.map(([,x,y])=>surface.contact(east+x,north+y));
  const dz=Math.max(...levels);
  const spread=dz-Math.min(...levels);
  if(spread>.37 || surface.contact(east,north)>dz+.17) {
    return {error:'Rough landing site. Choose a nearby point with less relief under the three feet.'};
  }
  const plan=solveFlight({...craft,D,dz,terminalVz:-sink});
  if(plan.issue||!plan.ok)return {error:'No verified hop within the thrust, pitch and fuel limits. Try a closer target.'};
  let minClearance=Infinity;
  // Screen all five collision proxies along the optimized path at
  // sub-metre spacing near the ground. MuJoCo makes the final contact test.
  const steps=Math.max(240,Math.ceil(D*1.5));
  for(let i=1;i<steps;i++){
    const p=plan.state(plan.dur*i/steps),x=p.x*u,y=p.x*v,z=p.z+vehicle.com;
    if(z-surface.height(x,y)>12)continue;
    const th=p.theta*Math.PI/180,c=Math.cos(th),s=Math.sin(th);
    for(const [,a,b,h,r] of vehicle.contacts) {
      const axial=a*u+b*v, shift=axial*(c-1)+h*s;
      const d=z+h*c-axial*s-r-surface.contact(x+a+u*shift,y+b+v*shift);
      if(i/steps>.02 && i/steps<.98) minClearance=Math.min(minClearance,d);
      if(d<-.015) return {error:'Terrain intersects this hop. Choose another landing site.'};
    }
  }
  return Object.assign(plan,{u,v,east,north,spread,minClearance});
}
