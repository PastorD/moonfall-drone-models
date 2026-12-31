import * as T from 'three';
import {makeSurface} from './surface.js';
import {missionEditor,readMission} from './mission.js';
import {loadSite} from './polar.js';
import {coord} from './atlas.js';
import {configure,dryMass} from './parameters.js';
import {createFlight} from './flight.js';
import {makeMoon} from './moon.js';
import {setDownCamera,routeFrame} from './camera.js';
import {instruments,trace,downSight} from './charts.js';

const $=id=>document.getElementById(id);
const show=(id,text)=>{$(id).textContent=text};
const fixed=(n,k=2)=>n.toFixed(k);
const signed=(v,k=2)=>(v>0?'+':'')+fixed(v,k);

export async function mount(view,drone,vehicle) {
  const {pivot,controls,camera,dirty}=view;
  const query=new URLSearchParams(location.search),initial=readMission(query);
  configure(vehicle,initial.settings);
  show('loading','Loading lunar terrain…');
  const [mj,xml,site]=await Promise.all([
    import('./vendor/mujoco.js').then(o=>o.default()),
    fetch('flight.xml').then(r=>r.text()),
    loadSite(...initial.position)]);
  const surface=makeSurface(site);
  const moon=await makeMoon(view,site,surface);
  const sim=createFlight(mj,xml,surface,vehicle);
  const plot=instruments(surface,site,vehicle,sim,(e,n)=>mission.select(e,n));
  const pressed=new Set(),point=new T.Vector3(),prior=new T.Vector3();
  const cameraModes={follow:'Follow',chase:'Chase',route:'Route',overhead:'Overhead',down:'Downward',body:'Body down'};
  for(const name of Object.values(cameraModes))$('angle').add(new Option(name,name));
  const preset=query.get('camera');
  let automaticCamera=!Object.hasOwn(cameraModes,preset),framedLegs;
  if(!automaticCamera)$('angle').value=cameraModes[preset];
  const onboard=()=>['Downward','Body down'].includes($('angle').value);
  let mode='auto',power,paused=false,acc=0,last=0;
  let previousState='ready',lastHud=-1;
  const mission=missionEditor(site,surface,vehicle,sim,plot,initial,()=>{
    const previous=$('angle').value;
    if(automaticCamera)$('angle').value=mission.planningHops>1?'Route':'Follow';
    const current=$('angle').value;
    // Selecting a different hop should change its emphasis without losing
    // a user's orbit or zoom. Reframe when the actual route changes.
    if(previous!==current||onboard()||current==='Chase'||(current==='Route'&&framedLegs!==mission.legs))cameraReset();
    refresh();drawHud(sim.state());
  });
  function cameraReset(){
    const plan=mission.preview;
    const a=plan?.u??1,b=plan?.v??0;
    const pos=pivot.position,down=onboard();
    const cfg=vehicle.settings;
    camera.fov=down?(cfg.heightMode==='sensor'?cfg.fov:66):38;
    camera.near=down ? .018 : .075;
    camera.updateProjectionMatrix();
    controls.enabled=!down;
    pivot.visible=!down;
    $('scene').classList.toggle('onboard',down);
    $('angle').title=down?($('angle').value==='Downward'?'Stabilized, north up':'Fixed to the drone, looking along body −Z'):'View angle';
    if(down){dirty();return}
    if($('angle').value==='Route'){
      framedLegs=mission.legs;
      if(framedLegs.length){
        const hud=$('flightHud'),height=$('viewport').clientHeight;
        const margin=Math.max(hud.offsetTop+hud.offsetHeight+12,height-$('fbar').offsetTop+12);
        const vertical=Math.max(.35,Math.min(.78,1-2*margin/height));
        const frame=routeFrame(framedLegs,camera.aspect,camera.fov,vertical,vehicle.com);
        view.orient(...frame.offset,new T.Vector3(...frame.target));
      }else view.orient(0,-110,50);
    }else if($('angle').value==='Chase')view.orient(-4.4*a+1.6*b,-4.4*b-1.6*a,2.2);
    else if($('angle').value==='Overhead')view.orient(0,-.015,15);
    else view.orient(3.94,1.34,1.47);
    prior.copy(pos);
  }
  $('angle').onchange=()=>{automaticCamera=false;cameraReset()};
  $('center').onclick=cameraReset;
  new ResizeObserver(()=>{
    if($('angle').value==='Route')cameraReset();
  }).observe($('viewport'));
  $('show-path').onchange=dirty;
  function sunlight(){
    const h=$('hour').valueAsNumber,s=moon.illuminate(h,$('fill').checked);
    show('solar-time',String(Math.floor(h)).padStart(2,'0')+':'+String(Math.round((h%1)*60)).padStart(2,'0'));
    show('angles','Az '+fixed(s.azimuth,1)+'° · Elev '+signed(s.elevation,1)+'°');
  }
  $('hour').oninput=$('fill').onchange=sunlight;sunlight();
  const ready=()=>sim.state().stage==='ready';
  function refresh(){
    const {stage}=sim.state(),fly=stage==='flying',r=stage==='ready',done=stage==='done';
    const pilot=mode==='manual';
    $('auto').setAttribute('aria-pressed',String(!pilot));$('manual').setAttribute('aria-pressed',String(pilot));
    $('auto').disabled=!r;$('manual').disabled=!r&&(!fly||pilot);
    show('manual',fly&&!pilot?'Take over':'Manual');
    $('pilot').hidden=!pilot||(!fly&&!r);$('pad').hidden=!pilot||!fly||paused;
    $('launch').disabled=!r&&!done||r&&(mission.blocked||!pilot&&!sim.state().plan);
    show('launch',done?'Flight report':fly?(pilot?'Manual flight':'Tracking'):(stage==='settling'?'Settling':pilot?'Launch manual':mission.targets.length>1?'Fly '+mission.targets.length+' hops':'Fly trajectory'));
    $('pause').disabled=!fly;show('pause',paused?'Resume':'Pause');
    dirty();
  }
  function manual(enable){
    if(!ready()){
      if(!enable||!sim.takeOver())return;
      power=null;
      $('throttle').value=sim.state().throttle*100/vehicle.settings.F;
    }else{
      $('throttle').value=100;power=null;
    }
    mode=enable?'manual':'auto';$('rate').value=enable?'1':'2';refresh();drawHud(sim.state());
  }
  $('manual').onclick=()=>manual(true);$('auto').onclick=()=>manual(false);
  $('throttle').oninput=()=>{power=$('throttle').valueAsNumber/100;show('throttle-read',fixed(power*100,1)+'%')};
  for(const id of ['throttle','rate','hour','angle','zoom']){
    $(id).addEventListener('pointerup',()=>$(id).blur());
  }
  $('launch').onclick=()=>{
    if(sim.state().stage==='done'){report(sim.state().summary);return}
    if(!mission.begin(mode))return;
    pressed.clear();last=performance.now();acc=0;lastHud=-1;
    if(mode==='manual')power=$('throttle').valueAsNumber/100;
    previousState='flying';refresh();$('scene').focus({preventScroll:true});
  };
  $('pause').onclick=()=>{
    if(sim.state().stage!=='flying')return;
    paused=!paused;pressed.clear();last=performance.now();refresh();drawHud(sim.state());
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&sim.state().stage==='flying'&&!paused)$('pause').click();
  });
  function reset(){
    $('report').close();paused=false;power=null;acc=0;
    previousState='ready';pressed.clear();$('throttle').value=100;
    pivot.position.set(0,0,vehicle.com);pivot.quaternion.identity();drone.exhaust(0,0);
    mission.reset();cameraReset();
  }
  $('restart').onclick=$('again').onclick=reset;
  $('dismiss').onclick=()=>$('report').close();
  $('export').onclick=()=>{
    const cfg=vehicle.settings;
    const inputs=[cfg.M,cfg.p,cfg.F,cfg.I,cfg.Q,cfg.J,cfg.mode0,cfg.pitch0,cfg.mode1,cfg.pitch1,cfg.sink,
      cfg.heightMode,cfg.H,cfg.gsd,cfg.pix,cfg.fov,cfg.margin];
    const csv=['hop,mission_s,hop_s,east_m,north_m,body_origin_above_launch_m,ve_m_s,vn_m_s,vz_m_s,hop_fuel_used_kg,thrust_N,roll_Nm,pitch_Nm,yaw_Nm,mode,ref_along_m,ref_z_above_hop_start_m,goal_east_m,goal_north_m,optimal_fuel_kg,propellant_remaining_kg,launch_lat_deg,launch_lon_deg,wet_mass_kg,propellant_percent,max_thrust_N,isp_s,max_torque_Nm,pitch_inertia_kgm2,takeoff_mode,takeoff_pitch_deg,landing_mode,landing_pitch_deg,touchdown_speed_mps,height_mode,max_rise_input_m,target_cm_px,vertical_pixels,vertical_fov_deg,margin_m'];
    let elapsed=0;
    for(const [i,{history,plan,elapsed:duration}] of mission.logs.entries()){
      for(const h of history)csv.push([i+1,elapsed+h[0],...h,plan?.east,plan?.north,plan?.mp,
        (plan?.prop??vehicle.mass-dryMass(vehicle))-h[7],site.latitude,site.longitude,...inputs].map(v=>typeof v==='number'?v.toFixed(7):v??'').join(','));
      elapsed+=duration;
    }
    const a=document.createElement('a');a.download='MoonFall-flight.csv';
    a.href=URL.createObjectURL(new Blob([csv.join('\r\n')],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  };
  function report(r){
    const flown=r.mode==='manual'?(r.handover?'Manual takeover at '+fixed(r.handover)+' s':'Manual flight'):'Automatic flight';
    show('outcome',r.why);show('evaluation',flown+' · '+fixed(r.time)+' s');
    const entries=[['Vertical speed',signed(r.speed)+' m/s'],['Ground speed',fixed(r.lateral)+' m/s'],['Pitch / roll tilt',fixed(r.impactTilt,1)+'°'],['Propellant used',fixed(r.used,4)+' kg']];
    if(r.miss!==null){
      entries.unshift(['Final target error',fixed(r.miss,3)+' m'],['3D path RMS error',fixed(r.rmse,3)+' m']);
      entries.push(['Optimal reference',fixed(r.reference,4)+' kg'],['Fuel difference',signed(r.delta,4)+' kg'],['Relative difference',signed(r.percent,2)+'%']);
    }
    $('leg-results').replaceChildren();
    if(mission.targets.length>1){
      let used=0,optimal=0,total=0;
      const n=mission.logs.length;
      for(const [i,{result:leg,elapsed}] of mission.logs.entries()){
        used+=leg.used;optimal+=leg.reference??0;total+=elapsed;
        const row=document.createElement('div');row.className='row'+(leg.success?'':' failed');
        for(const value of ['H'+(i+1),leg.why,leg.miss===null?'—':fixed(leg.miss)+' m',fixed(leg.used,3)+' kg']){
          const item=document.createElement('span');item.textContent=value;row.append(item);
        }
        $('leg-results').append(row);
      }
      show('outcome',mission.reason||!r.success?'Route stopped':'Route complete');
      show('evaluation',n+' of '+mission.targets.length+' hops flown · '+fixed(total,1)+' s including settling');
      entries.unshift(['Route propellant used',fixed(used,3)+' kg'],['Fuel remaining',fixed(sim.state().prop,3)+' kg'],['Last hop',flown]);
      if(r.miss!==null)entries.splice(0,0,['Planned fuel for flown hops',fixed(optimal,3)+' kg']);
    }
    $('results').replaceChildren();
    for(const [label,value] of entries){
      const row=document.createElement('div'),k=document.createElement('dt'),v=document.createElement('dd');
      k.textContent=label;v.textContent=value;row.append(k,v);$('results').append(row);
    }
    show('caution',r.miss===null?'No target was planned. Select one before launch for a fuel comparison.':
      !r.success?'Outside the landing tolerances. The fuel difference is shown for reference only.':
      'Soft landing within 2 m. The reference is a local two-burn optimum. Touchdown and settling tolerances can give a slightly lower actual burn.');
    if(mission.reason)show('caution',mission.reason+' '+$('caution').textContent);
    $('report').showModal();
  }
  const keys=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','KeyX','Space','KeyH'];
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea')||document.querySelector('dialog[open]'))return;
    if(e.code==='KeyP'&&!e.repeat)$('pause').click();
    if(mode==='manual'&&sim.state().stage==='flying'&&keys.includes(e.code)){
      e.preventDefault();if(!paused)pressed.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>pressed.delete(e.code));window.addEventListener('blur',()=>pressed.clear());
  for(const button of document.querySelectorAll('[data-key]')){
    button.onpointerdown=e=>{
      e.preventDefault();button.setPointerCapture(e.pointerId);pressed.add(button.dataset.key);button.classList.add('active');
    };
    button.onlostpointercapture=()=>{button.classList.remove('active');pressed.delete(button.dataset.key)};
  }
  function control(){
    const on=key=>Number(pressed.has(key));
    const input={north:on('KeyW')-on('KeyS'),east:on('KeyD')-on('KeyA'),trim:on('ArrowUp')-on('ArrowDown'),
      power,full:on('Space'),cut:on('KeyX'),hover:on('KeyH')};
    power=null;
    return input;
  }
  function drawHud(s){
    const p=s.stage==='ready'?mission.preview:s.plan;
    const phase=s.stage==='done'?'Ended':s.stage==='settling'?'Settling':s.stage==='ready'?'Ready':
      paused?'Paused':s.mode==='manual'?'Manual':s.t<p.t1?'Boost':s.t<p.t2?'Coast':s.t<p.dur?'Brake':'Descent';
    const count=mission.targets.length;
    show('stage',(count>1?(mission.index+1)+'/'+count+' · ':'')+(s.stage==='done'?s.summary.why:phase));
    show('phase',s.stage==='done'?'End':phase);show('time',fixed(s.t)+' s');show('power',fixed(s.throttle,0)+' N');
    show('tilt',fixed(s.tilt,1)+'°');show('alt',fixed(s.agl,s.agl>99?1:2)+' m');show('speed',fixed(Math.hypot(s.vx,s.vy))+' m/s');
    show('vz',signed(s.vz)+' m/s');show('remaining',p?fixed(s.stage==='ready'?p.D:Math.hypot(s.x-p.east,s.y-p.north),1)+' m':'—');
    show('fuel',fixed(s.prop,2)+' kg');
    if(s.stage!=='ready'&&power==null)$('throttle').value=s.throttle*100/vehicle.settings.F;
    show('throttle-read',fixed($('throttle').valueAsNumber,1)+'%');
    $('playhead').style.left=(p?Math.min(100,100*s.t/p.dur):0)+'%';
    plot.paint(s);lastHud=s.t;
  }
  const overlay=(ctx,project,w,h)=>{
    const s=sim.state();
    if(s.stage==='ready')s.plan=mission.preview;
    if(onboard())return downSight(ctx,project,w,h,s,surface,point,$('show-path').checked);
    if($('show-path').checked)trace(ctx,project,s,sim.history,point,
      camera.position.distanceTo(pivot.position),mission.legs,$('angle').value==='Route');
  };
  function frame(now){
    const start=sim.state();
    if((start.stage==='flying'||start.stage==='settling')&&!paused){
      acc+=Math.min(.2,Math.max(0,(now-last)/1000))*Number($('rate').value);
      while(acc>=sim.dt){sim.step(control());acc-=sim.dt}
      dirty();
    }
    last=now;
    let s=sim.state();
    if(s.stage==='done'&&previousState!=='done'&&mission.arrive(s)){
      s=sim.state();acc=0;last=performance.now();lastHud=-1;
    }
    if(previousState!==s.stage){
      previousState=s.stage;refresh();drawHud(s);
      if(s.stage==='done')report(s.summary);
    }
    if(view.changed){
      const pos=pivot.position;pos.set(s.x,s.y,s.z);
      pivot.quaternion.set(s.q[1],s.q[2],s.q[3],s.q[0]);
      drone.exhaust(s.t,s.throttle);
      if(onboard()){
        setDownCamera(camera,pivot,vehicle.frames.nadir,$('angle').value==='Downward');
      }else{
        if($('angle').value!=='Route'){
          camera.position.add(point.subVectors(pos,prior));
          controls.target.copy(pos);
          camera.position.z=Math.max(camera.position.z,surface.height(camera.position.x,camera.position.y)+.3);
        }else{
          // Retain depth precision across kilometre-scale routes as well as close zoom.
          const near=Math.max(.075,camera.position.distanceTo(controls.target)/6000);
          if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix()}
        }
        controls.update();
      }
      prior.copy(pos);
      const lod=moon.update(pos,s.agl);
      show('detail',lod.tiles+' tiles · '+lod.rocks+' rocks · 240 Hz');
      if(s.t-lastHud>=.055)drawHud(s);
      view.render(overlay);
    }
    requestAnimationFrame(frame);
  }
  show('context',site.name+' · '+coord(site.latitude,site.longitude)+' · LOLA '+Math.round(site.datum)+' m');
  mission.reset();cameraReset();requestAnimationFrame(frame);
  if(query.has('atlas'))$('choose-site').click();
  else if(query.get('settings')==='1')$('edit-flight').click();
}
