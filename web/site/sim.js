import * as T from 'three';
import {makeSurface} from './surface.js';
import {newPlan} from './plan.js';
import {createFlight} from './flight.js';
import {makeMoon} from './moon.js';
import {setDownCamera} from './camera.js';
import {instruments,trace,downSight} from './charts.js';

const $=id=>document.getElementById(id);
const show=(id,text)=>{$(id).textContent=text};
const fixed=(n,k=2)=>n.toFixed(k);
const signed=(v,k=2)=>(v>0?'+':'')+fixed(v,k);

export async function mount(view,drone,vehicle) {
  const {pivot,controls,camera,dirty}=view;
  const [mj,xml,site]=await Promise.all([
    import('./vendor/mujoco.js').then(o=>o.default()),
    fetch('flight.xml').then(r=>r.text()),
    fetch('mons-mouton.json').then(r=>r.json())]);
  const surface=makeSurface(site);
  const moon=await makeMoon(view,site,surface);
  const sim=createFlight(mj,xml,surface,vehicle);
  const plot=instruments(surface,sim,select);
  const pressed=new Set(),point=new T.Vector3(),prior=new T.Vector3();
  const cameraModes=['Follow','Chase','Route','Overhead','Downward','Body down'];
  for(const name of cameraModes)$('angle').add(new Option(name,name));
  const preset=new URLSearchParams(location.search).get('camera');
  if(preset==='down'||preset==='body')$('angle').value=preset==='down'?'Downward':'Body down';
  const onboard=()=>['Downward','Body down'].includes($('angle').value);
  let plan=null,mode='auto',power,paused=false,acc=0,last=0;
  let previousState='ready',lastHud=-1;
  function cameraReset(){
    const a=plan?.u??1,b=plan?.v??0,D=plan?.D??100;
    const pos=pivot.position,down=onboard();
    camera.fov=down?66:38;
    camera.near=down ? .018 : .075;
    camera.updateProjectionMatrix();
    controls.enabled=!down;
    pivot.visible=!down;
    $('scene').classList.toggle('onboard',down);
    $('angle').title=down?($('angle').value==='Downward'?'Stabilized, north up':'Fixed to the drone, looking along body −Z'):'View angle';
    if(down){dirty();return}
    if($('angle').value==='Route'){
      const d=(.88/Math.min(1,camera.aspect)+.43)*D;
      view.orient(d*b,-d*a,d*.42,new T.Vector3(D*a/2,D*b/2,plan?plan.maxZ*.45:0));
    }else if($('angle').value==='Chase')view.orient(-4.4*a+1.6*b,-4.4*b-1.6*a,2.2);
    else if($('angle').value==='Overhead')view.orient(0,-.015,15);
    else view.orient(3.94,1.34,1.47);
    prior.copy(pos);
  }
  $('angle').onchange=$('center').onclick=cameraReset;
  $('show-path').onchange=dirty;
  function sunlight(){
    const h=$('hour').valueAsNumber,s=moon.illuminate(h,$('fill').checked);
    show('solar-time',String(Math.floor(h)).padStart(2,'0')+':'+String(Math.round((h%1)*60)).padStart(2,'0'));
    show('angles','Az '+fixed(s.azimuth,1)+'° · Elev '+signed(s.elevation,1)+'°');
  }
  $('hour').oninput=$('fill').onchange=sunlight;sunlight();
  const ready=()=>sim.state().stage==='ready';
  function select(east,north){
    if(!ready())return;
    if(!Number.isFinite(east)||!Number.isFinite(north)){invalidate('Enter numeric east and north offsets.');return}
    $('east').value=east;$('north').value=north;
    const p=newPlan(surface,vehicle,east,north,Number($('sink').value));
    if(p.error){invalidate(p.error);return}
    plot.fit(east,north);plan=p;sim.reset(plan);
    show('message','Tap the map to replan. Contact at '+fixed(p.terminalVz)+' m/s.');
    $('message').classList.remove('error');
    show('range',fixed(p.D,1)+' m');show('duration',fixed(p.dur,1)+' s');show('opt-fuel',fixed(p.mp,3)+' kg');
    $('open-solve').href='?view=optimizer&distance='+fixed(p.D,2);
    const a=100*p.t1/p.dur,b=100*p.t2/p.dur;
    document.querySelector('.timeline').style.background='linear-gradient(to right,#ffa953 '+a+'%,#61d8e1 '+a+'% '+b+'%,#c4a4ff '+b+'%)';
    if(['Chase','Route'].includes($('angle').value))cameraReset();
    refresh();drawHud(sim.state());
  }
  function invalidate(why){
    plan=null;sim.reset();show('message',why);$('message').classList.add('error');
    for(const id of ['range','duration','opt-fuel'])show(id,'—');
    document.querySelector('.timeline').style.background='#59606d';
    $('open-solve').href='?view=optimizer';
    refresh();drawHud(sim.state());
  }
  function refresh(){
    const {stage}=sim.state(),fly=stage==='flying',r=stage==='ready',done=stage==='done';
    const pilot=mode==='manual';
    $('auto').setAttribute('aria-pressed',String(!pilot));$('manual').setAttribute('aria-pressed',String(pilot));
    $('auto').disabled=!r;$('manual').disabled=!r&&(!fly||pilot);
    show('manual',fly&&!pilot?'Take over':'Manual');
    $('pilot').hidden=!pilot||(!fly&&!r);$('pad').hidden=!pilot||!fly||paused;
    $('launch').disabled=!r&&!done||r&&!pilot&&!plan;
    show('launch',done?'Flight report':fly?(pilot?'Manual flight':'Tracking'):(stage==='settling'?'Settling':pilot?'Launch manual':'Fly trajectory'));
    $('pause').disabled=!fly;show('pause',paused?'Resume':'Pause');
    $('map').classList.toggle('locked',!r);
    for(const el of $('target').elements)el.disabled=!r;
    $('sink').disabled=!r;
    dirty();
  }
  function manual(enable){
    if(!ready()){
      if(!enable||!sim.takeOver())return;
      power=null;
      $('throttle').value=sim.state().throttle/12;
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
  function formPlan(){select($('east').valueAsNumber,$('north').valueAsNumber)}
  $('target').onsubmit=e=>{e.preventDefault();formPlan()};
  for(const id of ['east','north'])$(id).oninput=()=>invalidate('Select Plan hop to update the trajectory.');
  $('sink').onchange=formPlan;
  $('launch').onclick=()=>{
    if(sim.state().stage==='done'){report(sim.state().summary);return}
    if(!sim.start(mode))return;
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
    $('report').close();sim.reset(plan);paused=false;power=null;acc=0;
    previousState='ready';pressed.clear();$('throttle').value=100;
    pivot.position.set(0,0,vehicle.com);pivot.quaternion.identity();drone.exhaust(0,0);
    cameraReset();refresh();drawHud(sim.state());
  }
  $('restart').onclick=$('again').onclick=reset;
  $('dismiss').onclick=()=>$('report').close();
  $('export').onclick=()=>{
    const csv=['time_s,east_m,north_m,body_origin_above_launch_m,ve_m_s,vn_m_s,vz_m_s,propellant_kg,thrust_N,roll_Nm,pitch_Nm,yaw_Nm,mode,ref_along_m,ref_z_m,goal_east_m,goal_north_m,optimal_fuel_kg'];
    for(const h of sim.history)csv.push([...h,plan?.east,plan?.north,plan?.mp].map(v=>typeof v==='number'?v.toFixed(7):v??'').join(','));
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
    $('results').replaceChildren();
    for(const [label,value] of entries){
      const row=document.createElement('div'),k=document.createElement('dt'),v=document.createElement('dd');
      k.textContent=label;v.textContent=value;row.append(k,v);$('results').append(row);
    }
    show('caution',r.miss===null?'No target was planned. Select one before launch for a fuel comparison.':
      !r.success?'Outside the landing tolerances. The fuel difference is shown for reference only.':
      'Soft landing within 2 m. The reference is a local two-burn optimum. Touchdown and settling tolerances can give a slightly lower actual burn.');
    $('report').showModal();
  }
  const keys=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','KeyX','Space','KeyH'];
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea')||$('report').open)return;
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
    const p=s.plan;
    const phase=s.stage==='done'?'Ended':s.stage==='settling'?'Settling':s.stage==='ready'?'Ready':
      paused?'Paused':s.mode==='manual'?'Manual':s.t<p.t1?'Boost':s.t<p.t2?'Coast':s.t<p.dur?'Brake':'Descent';
    show('stage',s.stage==='done'?s.summary.why:phase);
    show('phase',s.stage==='done'?'End':phase);show('time',fixed(s.t)+' s');show('power',fixed(s.throttle,0)+' N');
    show('tilt',fixed(s.tilt,1)+'°');show('alt',fixed(s.agl,s.agl>99?1:2)+' m');show('speed',fixed(Math.hypot(s.vx,s.vy))+' m/s');
    show('vz',signed(s.vz)+' m/s');show('remaining',p?fixed(Math.hypot(s.x-p.east,s.y-p.north),1)+' m':'—');
    show('fuel',fixed(s.prop,2)+' kg');
    if(s.stage!=='ready'&&power==null)$('throttle').value=s.throttle/12;
    show('throttle-read',fixed($('throttle').valueAsNumber,1)+'%');
    $('playhead').style.left=(p?Math.min(100,100*s.t/p.dur):0)+'%';
    plot.paint(s);lastHud=s.t;
  }
  const overlay=(ctx,project,w,h)=>{
    if(onboard())return downSight(ctx,project,w,h,sim.state(),surface,point,$('show-path').checked);
    if($('show-path').checked)trace(ctx,project,sim.state(),sim.history,point,camera.position.distanceTo(pivot.position));
  };
  function frame(now){
    const start=sim.state();
    if((start.stage==='flying'||start.stage==='settling')&&!paused){
      acc+=Math.min(.2,Math.max(0,(now-last)/1000))*Number($('rate').value);
      while(acc>=sim.dt){sim.step(control());acc-=sim.dt}
      dirty();
    }
    last=now;
    const s=sim.state();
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
  show('context','Mons Mouton · 85.4209° S · 31.6218° E');
  select(150,60);cameraReset();requestAnimationFrame(frame);
}
