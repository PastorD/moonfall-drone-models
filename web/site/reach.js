// The map is a fuel estimate, not the pointwise collision test. Use exactly
// the same torque, pointing, sink, specific impulse and wet mass as newPlan.
import {landing,minHop,newPlan} from './plan.js';
import {dryMass,solveInputs} from './parameters.js';
import {solveFlight} from './solver.js';
import {range} from './surface.js';

export function departure(legs,index,vehicle){
  if(index===0)return {x:0,y:0,mass:vehicle.mass};
  const previous=legs[index-1];
  if(!previous)return null; // unresolved predecessor
  return {x:previous.east,y:previous.north,mass:previous.M-previous.mp};
}

// For a fixed grade solve mp(D, grade * D) = available. Work in sqrt(D),
// where fuel is nearly linear. Retain the feasible bracket on a failed solve.
export function fuelDistance(vehicle,mass,sink,grade=0,seed){
  const fuel=mass-dryMass(vehicle);
  if(fuel<=0)return 0;
  const input=solveInputs(vehicle,mass,sink);
  if(!input.Q||input.F<mass*1.62||input.ceiling<=0)return 0;
  const ideal=(input.I*9.80665*Math.log(mass/dryMass(vehicle)))**2/(4*1.62);
  const upper=Math.min(range,grade>0?input.ceiling/grade:Infinity);
  if(upper<minHop)return 0;
  let lo=0,hi=Math.sqrt(upper),last;
  let x=Math.sqrt(Math.min(upper,Math.max(minHop,seed??Math.min(ideal*.8,4*input.ceiling))));
  const min=Math.sqrt(minHop);
  for(let i=0;i<(Number.isFinite(input.ceiling)?14:10);i++){
    const D=Math.max(minHop,Math.min(range,x*x));
    const r=solveFlight({...input,D,dz:D*grade});
    const v=r.issue?NaN:r.mp-fuel;
    if(v<=0){
      lo=x;
      if(D>=upper-.001||v>-.0002)break;
    }else{
      hi=x;
      if(x<=min+1e-8)break;
    }
    if(lo&&hi*hi-lo*lo<.25)break;
    // The target is just inside the boundary, to avoid an extra iteration
    // when the solver converges to the over-budget side.
    const slope=last&&(v-last.v)/(x-last.x);
    const trial=x-(v+.0001)/(slope>0?slope:r.mp/x);
    if(Number.isFinite(v))last={x,v};
    x=trial>lo&&trial<hi?Math.max(min,trial):lo?(lo+hi)/2:min;
  }
  return Math.min(range,lo*lo);
}

export function estimateCurve(vehicle,mass,sink,flat=fuelDistance(vehicle,mass,sink)){
  if(!flat)return [0];
  return [-.45,-.3,-.15,0,.15,.3,.45].map(grade=>
    grade===0?flat:fuelDistance(vehicle,mass,sink,grade,flat));
}
export function reachAt(curve,grade){
  if(curve.length===1)return curve[0];
  const t=Math.max(0,Math.min(curve.length-1,grade/.15+3));
  const i=Math.min(curve.length-2,Math.floor(t));
  return curve[i]+(curve[i+1]-curve[i])*(t-i);
}

// The eight optional pins are real targets. Check all feet, propellant and
// clearance along the full trajectory before offering a coordinate. The
// main planner checks it again with the current prefix on selection.
export function checkedTargets(surface,vehicle,start,sink,curve){
  const pins=[],flat=reachAt(curve,0);
  if(flat<minHop)return pins;
  const z=landing(surface,vehicle,start.x,start.y).z;
  for(let k=0;k<8;k++){
    const bearing=(k+.5)*Math.PI/4;
    for(let j=0;j<4;j++){
      const a=bearing+[0,.085,-.085,.14][j];
      const d=Math.max(minHop+1,flat*((k%2 ? .88 : .57)-.095*j));
      const x=Math.round(start.x+d*Math.cos(a)),y=Math.round(start.y+d*Math.sin(a));
      const D=Math.hypot(x-start.x,y-start.y);
      if(!surface.inside(x,y)||D<minHop||D>reachAt(curve,(surface.dem(x,y)-z)/D))continue;
      if(pins.some(p=>Math.hypot(x-p.x,y-p.y)<flat*.12))continue;
      const p=newPlan(surface,vehicle,x,y,sink,start);
      if(!p.error){pins.push({x,y,fuel:p.mp});break}
    }
  }
  return pins;
}
