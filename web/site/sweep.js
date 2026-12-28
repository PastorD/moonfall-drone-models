import {craft,dryMass,maxHops,minHop} from './plan.js';
import {solveFlight} from './solver.js';
// Equal spacing on level ground. Propellant is carried through all stops.
export function sweep(D,H,notify) {
  const constraints={...craft,terminalVz:-.35},dry=dryMass({mass:craft.M});
  function leg(d,m,cap){
    const p=solveFlight({...constraints,D:d,M:m,p:100*(m-dry)/m,ceiling:cap});
    if(p.issue||!p.state)return {issue:'No solve'};
    if(!p.ok||m-p.mp<dry-1e-7)return {issue:'Fuel'};
    if(!(p.maxZ<=cap+1e-6))return {issue:'Height'};
    // Worst radial foot projection across arbitrary azimuths.
    if(!p.samples.every(s=>s.z+.496*(1-Math.cos(s.theta*Math.PI/180))-.858*Math.abs(Math.sin(s.theta*Math.PI/180))>=-1e-5))return {issue:'Feet'};
    return {kg:p.mp,time:p.dur,z:p.maxZ,t1:p.t1,t2:p.t2,apex:p.apex,profile:Array.from({length:101},(_,i)=>{
      const s=p.state(p.dur*i/100);return [s.x,s.z];
    })};
  }
  function test(n){
    let m=craft.M,free=true,peak=0,time=0;
    const steps=[];
    for (let i=0;i<n;i++){
      const d=D/n;
      let p=leg(d,m,Infinity);
      if(p.issue||p.z>H+1e-6){
        free=false;
        p=leg(d,m,H);
      }
      if(p.issue)return {n,issue:p.issue,free:false,at:i+1};
      peak=Math.max(peak,p.z);m-=p.kg;time+=p.time;steps.push(p);
    }
    return {n,kg:craft.M-m,peak,free,steps,time};
  }
  const maxN=Math.min(maxHops,Math.floor(D/minHop));
  const results=[];
  for(let n=1;n<=maxN;n++){
    const r=test(n);results.push(r);if(notify)notify(n,maxN);
  }
  return results;
}
