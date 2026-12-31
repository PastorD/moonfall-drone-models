// Test the built site with the same WebAssembly and XML loaded by the UI.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import load from '../.build-pages/vendor/mujoco.js';
import {makeSurface,range} from '../.build-pages/surface.js';
import {partition,tileData} from '../.build-pages/tiles.js';
import {sunPosition} from '../.build-pages/solar.js';
import {craft,newPlan,planRoute,replanRemaining} from '../.build-pages/plan.js';
import {configure,defaults,dryMass,maxRise,readSettings,writeSettings} from '../.build-pages/parameters.js';
import {fuelDistance} from '../.build-pages/reach.js';
import {solveFlight} from '../.build-pages/solver.js';
import {createFlight} from '../.build-pages/flight.js';

const read=file=>readFileSync(new URL('../.build-pages/'+file,import.meta.url),'utf8');
const site=JSON.parse(read('mons-mouton.json')),v=JSON.parse(read('vehicle.json'));
const s=makeSurface(site),mj=await load(),sim=createFlight(mj,read('flight.xml'),s,v);
const near=(x,y,tol=1e-6)=>assert(Math.abs(x-y)<=tol,x+' != '+y);
function fly(input,limit=52000) {
  while(!sim.state().summary && --limit) {
    sim.step(input);
    const a=sim.state();
    assert(a.throttle>=0 && a.throttle<=(v.settings??craft).F && Math.hypot(...a.command)<=(v.settings??craft).Q+1e-8);
    assert(a.prop>=-1e-8);
  }
  assert(limit>0,'Flight timed out');
  return sim.state().summary;
}

try {
  assert(sunPosition(site.latitude,12).up>0 && sunPosition(site.latitude,0).up<0);
  const close=partition(0,0,0),far=partition(0,0,600);
  assert(close.jobs.size>far.jobs.size && close.jobs.size<600);
  const cell={x:12,y:-4,w:2,n:16},snapshot=tileData(s,cell),rocks=s.blocks(-1,1,1);
  const another=tileData(s,{...cell,x:14});
  for(let i=0;i<17;i++) near(snapshot.p[3*(17*i+16)+2],another.p[3*17*i+2]);
  for(const patch of partition(2900,-1500,3).roots)tileData(s,patch);
  assert.deepEqual(tileData(s,cell),snapshot);
  assert.deepEqual(rocks,s.blocks(-1,1,1));
  assert(newPlan(s,v,0,0).error && newPlan(s,v,range+1,0).error);
  assert(!newPlan(s,v,4097,0).error);
  assert.match(newPlan(s,v,15000,0).error,/propellant|Rough landing/);
  const flat=solveFlight({...craft,D:1000});
  assert(flat.ok && flat.mp>10 && flat.mp<11 && flat.bound.lower<=flat.mp);
  near(flat.end.vz,0);near(flat.end.x,1000,1e-5);
  let count=0,rejected=0,worst=0;
  function check(x,y,sink=.35,allowReject=false) {
    const p=newPlan(s,v,x,y,sink);
    if(allowReject && p.error && /Rough landing site|Terrain intersects/.test(p.error)){rejected++;return}
    assert(!p.error,p.error);
    near(p.end.x,Math.hypot(x,y),1e-5);near(p.end.z,p.dz,1e-5);
    near(p.end.vx,0);near(p.end.vz,-sink);near(p.end.theta,0);near(p.end.omega,0);
    assert(p.t1>0 && p.t2>p.t1 && p.dur>p.t2 && p.peakTorque<=20.000001);
    sim.reset(p);assert(sim.start('auto'));
    const r=fly();
    assert(r.success && r.settled && r.soft,JSON.stringify({x,y,r}));
    near(r.speed,-sink,.2);
    assert(r.miss<.6 && Math.abs(r.percent)<1,JSON.stringify({x,y,r}));
    near(r.used-r.reference,r.delta);
    worst=Math.max(worst,r.miss);count++;
  }
  for(const [x,y] of [[150,60],[25,0],[100,0],[0,200],[220,-120],[300,120],[-500,300],[1000,0],[2100,-850],[4000,0]])check(x,y);
  console.log(count+' reference landings. Largest final error '+worst.toFixed(3)+' m.');
  if(process.argv.includes('--extended')){
    for(let i=0;i<80;i++){
      const a=i*2.399963,d=26+i*83%1850;
      check(Math.round(d*Math.cos(a)),Math.round(d*Math.sin(a)),[.2,.35,.60][i%3],true);
    }
    console.log(count+' soft landings in total, '+rejected+' screened out, worst miss '+worst.toFixed(3)+' m.');
  }
  const p=newPlan(s,v,150,60);
  sim.reset(p);assert(sim.start('auto'));
  for(let i=0;i<240;i++)sim.step();
  assert(sim.takeOver());assert(!sim.takeOver());
  const r=fly({cut:true});
  assert(!r.success && r.mode==='manual' && r.miss>100 && r.delta<0 && r.rmse>0);
  near(r.handover,1);near(r.reference,p.mp);
  near(r.percent,100*(r.used/p.mp-1));
  sim.reset(p);assert(sim.start('manual'));
  for(let i=0;i<420;i++)sim.step({power:.8,east:1});
  assert(sim.state().vx>0 && sim.state().tilt>1);
  const manual=fly({cut:true});
  assert(!manual.success && manual.handover===0 && manual.reference===p.mp);
  sim.reset();assert(!sim.start('auto'));assert(sim.start('manual'));
  const missed=fly({cut:true});
  assert(missed.why==='No liftoff' && !missed.success && missed.miss===null);
  console.log('Terrain, solar angle, optimizer, takeover, manual control and unplanned flight tests passed.');

  // Reuse a single MuJoCo instance across edits, including an Isp-only
  // change that leaves the departure coordinates and wet mass untouched.
  const path=[[150,60],[-80,85],[0,0]];
  const base=planRoute(s,v,path);
  configure(v,{I:120});
  const low=planRoute(s,v,path,.35,{},base.legs);
  assert(!low.error&&low.legs[0]!==base.legs[0]);
  assert(low.fuel>base.fuel*1.7);
  near(fuelDistance(v,v.mass,.35),4213,3);
  configure(v,{I:330});
  const high=planRoute(s,v,path,.35,{},low.legs);
  assert(!high.error&&high.fuel<base.fuel*.7);
  near(high.legs[1].M,250-high.legs[0].mp);
  near(high.reserve,37.5-high.fuel);
  for(const plan of [low,high]){
    configure(v,plan.legs[0].settings);sim.reset(plan.legs[0]);assert(sim.start('auto'));
    const r=fly();
    assert(r.success);near(r.used,r.reference,.01);
    const next=replanRemaining(s,v,path.slice(1),.35,sim.state());
    assert(!next.error);near(next.legs[0].M,250-r.used);
    near(next.legs[0].I,v.settings.I);near(next.reserve,37.5-r.used-next.fuel);
  }
  const custom={...defaults,M:320,p:22,F:1900,I:310,J:88,Q:42,sink:.42,pitch0:5,pitch1:-3};
  const link=writeSettings(new URLSearchParams('route=150,60&isp=100'),custom);
  assert.deepEqual(readSettings(link),custom);
  assert.equal(writeSettings(link,defaults).toString(),'route=150%2C60');
  assert.deepEqual(readSettings(new URLSearchParams('isp=0&mass=-1&fuel=NaN&mode1=bad&sink=3&pix=12.4')),defaults);
  configure(v,custom);
  const tilted=newPlan(s,v,150,60);
  assert(!tilted.error,tilted.error);near(tilted.terminalVz,-.42);near(tilted.end.theta,-3);
  near(dryMass(v),249.6);sim.reset(tilted);near(sim.state().tilt,5);near(sim.state().prop,70.4);
  assert.deepEqual(Array.from(sim.model.actuator_ctrlrange),[0,1900,-42,42,-42,42,-42,42]);
  near(sim.model.body_inertia[3],88);near(sim.model.body_inertia[4],88);near(sim.model.body_inertia[5],105.6);
  assert(sim.start('auto'));
  const result=fly();assert(result.success,JSON.stringify(result));near(result.impactTilt,3,.1);
  near(result.used,tilted.mp,.02);near(result.speed,-.42,.15);
  sim.reset(tilted);assert(sim.start('manual'));
  for(let i=0;i<240;i++)sim.step({power:.75,east:1});
  near(sim.state().throttle,.75*1900);near(sim.state().used,.75*1900/(9.80665*310));
  assert(Math.hypot(...sim.state().command)<=42+1e-8);
  configure(v,{mode0:'limit',pitch0:8,mode1:'limit',pitch1:4});
  const limited=newPlan(s,v,150,60);
  assert(Math.abs(limited.start.theta)<=8.00001&&Math.abs(limited.end.theta)<=4.00001);
  configure(v,{mode0:'free',mode1:'free'});
  const free=newPlan(s,v,150,60);
  assert(free.mp<limited.mp&&Math.abs(free.start.theta)>8);
  configure(v,{heightMode:'rise',H:60});
  const capped=newPlan(s,v,150,60);
  near(capped.maxZ,60,.001);assert(capped.mp>base.legs[0].mp);
  configure(v,{heightMode:'sensor',gsd:9});
  near(maxRise(v.settings,v.com),72.267,.01);
  const imaging=planRoute(s,v,path);
  assert.equal(imaging.legs.length,1);assert.match(imaging.error,/Camera resolution/);
  configure(v,{heightMode:'sensor',pix:2000,fov:72,margin:4});
  sim.reset();near(sim.model.cam_fovy[0],72);
  for(const [cfg,issue] of [[{F:120},/thrust/i],[{p:0},/propellant/],[{Q:0},/torque/],[{heightMode:'rise',H:2},/Height/]]){
    configure(v,cfg);assert.match(newPlan(s,v,150,60).error,issue);
    sim.reset();sim.start('manual');sim.step({power:1,north:1});
    assert(sim.state().command.every(Number.isFinite));
    if(!v.settings.p)near(sim.state().throttle,0);
  }
  configure(v,defaults);sim.reset();near(sim.state().prop,37.5);near(sim.model.cam_fovy[0],66);
  console.log('Verified custom vehicle settings, shared links, Isp, attitude, camera ceilings, reach and fuel carryover.');
} finally {sim.destroy()}

if(process.argv.includes('--extended'))await import('./test_mission.mjs');
