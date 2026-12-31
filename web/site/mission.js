import {departure} from './reach.js';
import {planRoute,replanRemaining,maxHops,dryMass,nearby} from './plan.js';
import {setupAtlas} from './atlas.js';
import {sites,validSite} from './polar.js';
import {range} from './surface.js';
import {craft,readSettings,writeSettings} from './parameters.js';
import {flightSettings} from './settings.js';

const $=id=>document.getElementById(id);
const show=(id,text)=>{$(id).textContent=text};
const digits=x=>Number(x.toFixed(2));
const failIndex=r=>r.error?r.legs.length:-1;

export function readMission(query){
  const a=Number(query.get('lat')),b=Number(query.get('lon'));
  const position=validSite(a,b)?[a,b]:sites[0].slice(1);
  const pts=query.get('route')?.split('~').map(pair=>pair.split(',').map(Number));
  const targets=pts?.length<=maxHops&&pts.every(pt=>pt.length===2&&pt.every(x=>Number.isFinite(x)&&Math.abs(x)<=range))?pts:[[150,60]];
  return {position,targets,settings:readSettings(query)};
}

export function missionEditor(site,surface,vehicle,sim,plot,initial,update){
  const targets=initial.targets,logs=[];
  const ready=()=>sim.state().stage==='ready';
  const tank=()=>vehicle.mass-dryMass(vehicle);
  let route={legs:[]},index=0,adding=false,pending=false,stopReason='',exactTarget;
  const sink=()=>vehicle.settings.sink;
  function urlFor(place){
    const u=new URL(location.href);
    const q=u.searchParams;
    q.set('view','mujoco');q.set('lat',place.latitude);q.set('lon',place.longitude);
    q.set('route',targets.map(x=>x.join(',')).join('~'));writeSettings(q,vehicle.settings);
    q.delete('atlas');q.delete('settings');
    const camera=$('angle').value;
    if(camera==='Follow'&&targets.length===1)q.delete('camera');
    else q.set('camera',camera==='Downward'?'down':camera==='Body down'?'body':camera.toLowerCase());
    return u.href;
  }
  setupAtlas(site,place=>location.assign(urlFor(place)));
  $('share').onclick=async()=>{
    const url=urlFor(site);
    try{
      await navigator.clipboard.writeText(url);
      show('share','Copied');setTimeout(()=>show('share','Copy link'),1600);
    }catch{window.prompt('Copy this mission link',url)}
  };
  function message(text,error=false){
    show('message',text);$('message').classList.toggle('error',error);
  }
  function displayPlan(p){
    show('range',p?p.D.toFixed(1)+' m':'—');
    show('duration',p?p.dur.toFixed(1)+' s':'—');
    show('opt-fuel',p?p.mp.toFixed(3)+' kg':'—');
    const cfg=vehicle.settings;
    const comparison=new URLSearchParams({view:'optimizer'});
    if(p)comparison.set('distance',p.D.toFixed(3));
    const inputs=Object.fromEntries(Object.keys(craft).map(k=>[k,cfg[k]]));
    if(p){inputs.M=Number(p.M.toFixed(5));inputs.p=Number(p.p.toFixed(5))}
    writeSettings(comparison,inputs);
    $('open-solve').href='?'+comparison;
    $('open-solve').title='Compare the same vehicle and range on flat ground, from rest to rest without a height limit.';
    const details=[];
    if(p){
      if(cfg.mode0!=='fixed'||cfg.mode1!=='fixed'||cfg.pitch0||cfg.pitch1)
        details.push('Pitch '+p.start.theta.toFixed(1)+'° → '+p.end.theta.toFixed(1)+'°');
      if(Math.abs(p.end.theta)>=15)details.push('Above soft landing tilt limit');
      if(Number.isFinite(p.ceiling))details.push('Rise limit '+p.ceiling.toFixed(1)+' m');
    }
    show('flight-conditions',details.join(' · '));
    const line=document.querySelector('.timeline');
    if(!p){line.style.background='#59606d';return}
    const a=100*p.t1/p.dur,b=100*p.t2/p.dur;
    line.style.background='linear-gradient(to right,#ffa953 '+a+'%,#61d8e1 '+a+'% '+b+'%,#c4a4ff '+b+'%)';
  }
  function render(){
    const edit=ready(),bad=failIndex(route),n=targets.length;
    const active=adding?n:index;
    const p=route.legs[active];
    const start=edit?departure(route.legs,active,vehicle):
      p?{x:p.x0,y:p.y0,mass:p.M}:null;
    plot.setRoute(targets,active,bad,logs,p,start,sink());
    setCoordinates(targets[active]);
    updateDistance();
    $('stops').replaceChildren();
    targets.forEach(([x,y],i)=>{
      const row=document.createElement('div'),select=document.createElement('button');
      const num=document.createElement('b'),coords=document.createElement('span'),info=document.createElement('span');
      num.textContent='H'+(i+1);
      coords.textContent=x||y?'E '+digits(x)+'  N '+digits(y):'Home';
      const leg=route.legs[i],r=logs[i]?.result;
      if(r?.success)row.className='complete';
      if(i===bad||r&&!r.success)row.className='problem';
      info.textContent=r?(r.success?'✓ '+r.used.toFixed(2)+' kg':r.why):i===bad?'Check':leg?leg.mp.toFixed(2)+' kg':'Waiting';
      select.append(num,coords,info);
      select.setAttribute('aria-pressed',String(i===active));
      select.setAttribute('aria-label','Inspect hop '+(i+1)+', east '+digits(x)+', north '+digits(y));
      select.disabled=!edit;
      select.onclick=()=>{index=i;adding=pending=false;render()};
      row.append(select);
      if(edit&&n>1){
        const remove=document.createElement('button');
        remove.textContent='×';remove.className='remove';remove.setAttribute('aria-label','Remove hop '+(i+1));
        remove.onclick=()=>{targets.splice(i,1);index=Math.min(i,n-2);solve()};
        row.append(remove);
      }
      $('stops').append(row);
    });
    $('choose-site').disabled=!edit;
    $('append').disabled=!edit||n>=maxHops||!!route.error;
    $('append').setAttribute('aria-pressed',String(adding));
    show('append',adding?'Cancel':'+ Add hop');
    $('home').disabled=!edit||n>=maxHops||!!route.error||Math.hypot(...targets[n-1])<25;
    $('share').disabled=pending||adding;
    $('map').classList.toggle('adding',adding);
    $('map').classList.toggle('locked',!edit);
    for(const el of $('target').elements)el.disabled=!edit;
    $('edit-flight').disabled=!edit;
    $('nearby').hidden=!edit||!route.error||!/Rough landing|Terrain intersects/.test(route.error);
    show('nearby','Find nearby target for hop '+(bad+1));
    if(route.error)message('Hop '+(bad+1)+' · '+route.error,true);
    else if(adding)message('Choose a white dot or tap the map for hop '+(n+1)+'. Coordinates are relative to launch.');
    else if(edit)message('Tap to move hop '+(index+1)+'. Drag to pan. E and N are metres from launch.');
    else message('Hop '+(index+1)+' of '+n+' · Contact at −'+sink().toFixed(2)+' m/s.');
    $('totals').hidden=n<2||!!route.error;
    show('route-count',n+' hops');
    show('route-distance',route.distance.toFixed(0)+' m · '+route.time.toFixed(1)+' s flight');
    show('route-fuel',route.fuel.toFixed(2)+' kg planned');
    show('reserve',route.reserve.toFixed(2)+' kg left');
    $('fuel-bar').style.width=(tank()?Math.min(100,100*route.fuel/tank()):0)+'%';
    displayPlan(p);
    update();
  }
  function solve(keepAdding=false){
    adding=keepAdding;pending=false;
    route=planRoute(surface,vehicle,targets,sink(),{},route.legs);
    if(route.error){index=failIndex(route);adding=false}
    sim.reset(route.error?null:route.legs[0]);
    render();
  }
  function select(east,north){
    if(!ready())return;
    if(!Number.isFinite(east)||!Number.isFinite(north)){message('Enter east and north in metres.',true);return}
    if(!surface.inside(east,north)){
      message('Select a mapped point within 16 km of launch.',true);return;
    }
    if(adding)index=targets.length;
    targets[index]=[east,north];solve();
  }
  $('nearby').onclick=()=>{
    const i=failIndex(route),old=targets[i];
    const leg=nearby(surface,vehicle,route,old,sink());
    if(!leg){message('No nearby alternative passed the checks. Try another part of the map.',true);return}
    route.legs.push(leg);
    index=i;select(leg.east,leg.north);
    if(!route.error)message('Hop '+(i+1)+' moved '+Math.hypot(leg.east-old[0],leg.north-old[1]).toFixed(1)+' m to pass the terrain checks.');
  };
  $('append').onclick=()=>{adding=!adding;pending=false;render()};
  $('home').onclick=()=>{adding=true;select(0,0)};
  $('target').onsubmit=e=>{e.preventDefault();select(...coordinates())};
  // The target stays in site coordinates. Distance is always relative to
  // this hop's departure point, including while adding a waypoint.
  const origin=()=>targets[(adding?targets.length:index)-1]??[0,0];
  // Display centimetres in the narrow inputs, keeping the actual target
  // for precise bearings and the inclusive distance limits.
  const coordinates=()=>exactTarget??[$('east').valueAsNumber,$('north').valueAsNumber];
  function setCoordinates(target){
    exactTarget=target;
    $('east').value=target?digits(target[0]):'';
    $('north').value=target?digits(target[1]):'';
  }
  function updateDistance(){
    const [x,y]=origin(),[east,north]=coordinates(),d=Math.hypot(east-x,north-y);
    $('distance').value=Number.isFinite(d)?digits(d):'';
  }
  function markPending(){
    pending=true;$('nearby').hidden=true;message('Select Plan hop to update the trajectory.');
    $('share').disabled=true;update();
  }
  for(const id of ['east','north'])$(id).oninput=()=>{exactTarget=null;updateDistance();markPending()};
  $('distance').oninput=()=>{
    const [x,y]=origin(),d=$('distance').valueAsNumber;
    const [east,north]=coordinates(),e=east-x,n=north-y;
    const a=Number.isFinite(e+n)?Math.atan2(n,e):0;
    if(Number.isFinite(d)&&d>=25&&d<=range){
      // Rounding projected coordinates must not push an endpoint just
      // beyond the inclusive 25 m and 16 km bounds.
      const span=Math.max(25+1e-8,Math.min(range-1e-8,d));
      setCoordinates([x+span*Math.cos(a),y+span*Math.sin(a)]);
    }
    markPending();
  };
  flightSettings(vehicle,()=>{
    const draft=pending&&[$('east').value,$('north').value,$('distance').value,exactTarget];
    const current=adding?targets.length:index;
    solve(adding);
    // Keep applied parameters when the user returns from a comparison.
    history.replaceState(history.state,'',urlFor(site));
    if(draft&&current===(adding?targets.length:index)){
      [$('east').value,$('north').value,$('distance').value,exactTarget]=draft;
      markPending();
    }
  });
  function reset(){
    logs.length=0;stopReason='';index=0;
    solve();
  }
  function begin(mode){
    if(adding||pending||!sim.start(mode))return false;
    index=0;render();return true;
  }
  function arrive(s){
    const result=s.summary;
    logs.push({result,plan:s.plan,history:sim.history,elapsed:s.t});
    if(index+1<targets.length&&result.success&&result.mode==='auto'){
      const next=replanRemaining(surface,vehicle,targets.slice(index+1),sink(),s);
      if(next.error)stopReason='Stopped before relaunch. Hop '+(index+2+next.legs.length)+' · '+next.error;
      else{
        const flown=logs.reduce((sum,log)=>sum+log.result.used,0);
        const legs=[...route.legs.slice(0,index+1),...next.legs];
        route={...next,legs,fuel:flown+next.fuel,distance:legs.reduce((s,p)=>s+p.D,0),time:legs.reduce((s,p)=>s+p.dur,0)};
        index++;sim.reset(legs[index]);sim.start('auto');render();return true;
      }
    }
    if(index+1<targets.length&&!stopReason)stopReason=result.success?'Manual control ended the route at this stop.':'The route stopped after an unsuccessful landing.';
    render();return false;
  }
  return {select,reset,begin,arrive,logs,targets,
    get planningHops(){return targets.length+Number(adding)},
    get index(){return index},get legs(){return route.legs},get blocked(){return adding||pending},
    get preview(){return ready()?route.legs[adding?targets.length:index]:sim.state().plan},
    get reason(){return stopReason}};
}
