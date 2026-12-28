import {makeSurface} from './surface.js';
import {fuelDistance,estimateCurve,checkedTargets} from './reach.js';

let surface,vehicle;
const curves=new Map();
onmessage=({data})=>{
  if(data.site){
    surface=makeSurface(data.site);
    vehicle=data.vehicle;
    return;
  }
  const {id,start,sink}=data,key=[start.mass,sink].join('/');
  let curve=curves.get(key);
  if(!curve){
    const flat=fuelDistance(vehicle,start.mass,sink);
    postMessage({id,curve:[flat]});
    curve=estimateCurve(vehicle,start.mass,sink,flat);
    if(curves.size===32)curves.delete(curves.keys().next().value);
    curves.set(key,curve);
  }
  postMessage({id,curve});
  const pins=checkedTargets(surface,vehicle,start,sink,curve);
  postMessage({id,pins});
};
