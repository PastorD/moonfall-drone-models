// Exercise the packaged DEM decoder, projection, solver and MuJoCo dynamics.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PerspectiveCamera,Vector3} from 'three';
import {routeFrame} from '../.build-pages/camera.js';
import {trace} from '../.build-pages/charts.js';
import {decodeDEM,project,inverse,loadSite,sites,sampler,validSite} from '../.build-pages/polar.js';
import {makeSurface} from '../.build-pages/surface.js';
import {newPlan,planRoute,replanRemaining,dryMass,nearby} from '../.build-pages/plan.js';
import {defaults} from '../.build-pages/parameters.js';
import {readMission} from '../.build-pages/mission.js';
import {departure,estimateCurve,fuelDistance,reachAt,checkedTargets} from '../.build-pages/reach.js';
import {sweep} from '../.build-pages/sweep.js';
import {createFlight} from '../.build-pages/flight.js';
import load from '../.build-pages/vendor/mujoco.js';

const file=name=>readFileSync(new URL('../.build-pages/'+name,import.meta.url));
const near=(x,y,tol=1e-6)=>assert(Math.abs(x-y)<=tol,x+' != '+y);
const tile=async name=>decodeDEM(new Response(file('polar/'+name+'.dem')),name==='overview'?950:1520);
const v=JSON.parse(file('vehicle.json')),xml=file('flight.xml').toString();

function checkRouteView(legs){
  // Verify the actual projected samples on wide and narrow screens, with
  // space left above and below for the flight instruments.
  for(const aspect of [.85,2.1]){
    const camera=new PerspectiveCamera(38,aspect,.075,100000);
    const {target,offset}=routeFrame(legs,aspect,camera.fov,.48,v.com);
    camera.up.set(0,0,1);camera.position.fromArray(offset).add(new Vector3(...target));
    camera.lookAt(...target);camera.updateMatrixWorld();
    for(const l of legs)for(const p of l.samples){
      const q=new Vector3(l.x0+l.u*p.x,l.y0+l.v*p.x,l.z0+v.com+p.z).project(camera);
      assert(Math.abs(q.x)<=.841&&Math.abs(q.y)<=.481&&Math.abs(q.z)<1);
    }
  }
  // A missing selection is normal while placing another target. The
  // verified arcs must still be drawn, even when only one is solved.
  for(const plan of [...legs,undefined]){
    const lines=[],labels=[];
    let path;
    const ctx={
      beginPath(){path=[]},moveTo(x,y){path.push([x,y])},lineTo(x,y){path.push([x,y])},
      setLineDash(){},arc(){},fill(){},
      save(){},restore(){},fillRect(){},fillText(n){labels.push(n)},
      stroke(){if(path.length)lines.push({path,width:this.lineWidth})}
    };
    trace(ctx,p=>[p.x,p.y,true],{stage:'done',plan,x:0,y:0,z:v.com},[],new Vector3(),50,legs,true);
    const others=legs.filter(l=>l!==plan);
    assert.deepEqual(labels,others.map(l=>legs.indexOf(l)+1));
    // Each arc/phase has a contrasting outline followed by its visible line.
    const visible=lines.filter((_,i)=>i%2);
    assert.equal(visible.length,others.length+(plan?3:0));
    others.forEach((l,i)=>{
      const {path,width}=visible[i];
      assert.equal(path.length,l.samples.length);
      near(path[0][0],l.x0);near(path[0][1],l.y0);
      if(plan)assert(width<visible.at(-1).width);
    });
  }
}
const hash=createHash('sha256');
for(let j=0;j<5;j++){
  const tiles=await Promise.all([0,1,2,3,4].map(i=>tile(i+'-'+j)));
  for(let y=0;y<1520;y++)for(const a of tiles)hash.update(a.subarray(y*1520,(y+1)*1520));
}
assert.equal(hash.digest('hex'),'e6591eeea35402ca5e124ca00f5bf0774381a2d4fa919144b455d82b8ff65fdc');
assert.equal((await tile('overview')).length,950**2);
assert(validSite(-90,0)&&!validSite(-79,0)&&!validSite(-87,181));
for(const [name,a,b] of sites){
  const [x,y]=project(a,b),[lat,lon]=inverse(x,y);
  near(a,lat);near(b,lon);
}
const [mx,my]=project(...sites[0].slice(1));
near(mx,72841.4441,.001);near(my,118301.1977,.001);
const testSite=await loadSite(-90,0,tile);
near(testSite.datum,1290.5);
const pole=makeSurface(testSite);
near(pole.dem(80,0),sampler(testSite.crop)(80,0)-testSite.datum,.001);
near(pole.dem(0,80),sampler(testSite.crop)(0,80)-testSite.datum,.001);
const corner=await loadSite(...inverse(60800,60800),tile);
const sample=sampler(corner.crop);
for(const x of [60760,60840])for(const y of [60760,60840]){
  const i=Math.round(3799.5+x/80),j=Math.round(3799.5-y/80);
  const a=await tile(Math.floor(i/1520)+'-'+Math.floor(j/1520));
  near(sample(x,y),a[j%1520*1520+i%1520]*.5);
}
const edge=makeSurface(await loadSite(-80.2,-90,tile));
assert(Number.isFinite(edge.height(4096,0))&&Math.abs(edge.dem(0,0))<1e-8);
assert(edge.inside(4096,0));
assert(!edge.inside(0,12000),'must exclude beyond the measured polar raster');
assert(pole.inside(15999,0)&&!pole.inside(16001,0));
const longLink=readMission(new URLSearchParams('route=14400,0'));
assert.deepEqual(longLink.targets,[[14400,0]]);
const path=[[150,60],[-80,85],[0,0]];
const mission=readMission(new URLSearchParams('lat=-89.4632&lon=-137.49&route=150,60~-80,85~0,0&sink=0.6'));
assert.deepEqual(mission,{position:[-89.4632,-137.49],targets:path,settings:{...defaults,sink:.6}});
assert.deepEqual(readMission(new URLSearchParams('lat=45&lon=2&route=bad')).targets,[[150,60]]);
console.log('Verified all 57,760,000 LOLA samples, cardinal axes, tiles, coordinates and mission links.');

// The browser calculator shares the same constrained solver and loads
// four precomputed variable-thrust solutions at each reference ceiling.
const trials=sweep(1000,80);
const best=trials.filter(p=>!p.issue).sort((a,b)=>a.kg-b.kg);
assert.equal(best[0].n,3);
assert.equal(best.find(p=>p.free).n,5);
near(best[0].kg,19.786,.001);
for(const cap of [20,50,80,100,150,1000]){
  const study=JSON.parse(file('study/'+cap+'.json'));
  assert.equal(study.length,4);
  for(const [i,p] of study.entries()){
    assert.equal(p.rows.length,(i+1)*321);
    assert(p.z<=cap&&p.kg<37.5);
    near(p.rows.at(-1)[1],1000,.001);near(p.rows.at(-1)[6],250-p.kg,.00001);
  }
  if(cap===80)near(study[0].kg,11.336,.001);
}
assert(file('analysis.html').toString().includes('MoonFall-ceiling.py'));
assert(file('index.html').toString().includes('data-view="analysis"'));
console.log('Verified the height-aware route comparison and all 24 variable-thrust profiles.');

const mj=await load();
for(const idx of [3,4,5]){
  const site=await loadSite(...sites[idx].slice(1),tile),s=makeSurface(site);
  const sim=createFlight(mj,xml,s,v);
  try{
    near(s.dem(0,0),0);near(s.contact(0,0),0);
    if(idx===3){
      const full=departure([],0,v),curve=estimateCurve(v,full.mass,.35);
      const maximum=reachAt(curve,0);
      assert(maximum>14500&&maximum<14550);
      assert.equal(fuelDistance(v,213,.35),0);
      assert(fuelDistance(v,250,.6)>fuelDistance(v,250,.2));
      assert(reachAt(curve,.3)<maximum);
      // A real flight across the former 4 km boundary with measured fuel.
      const long=newPlan(s,v,14400,0);
      assert(!long.error,long.error);
      sim.reset(long);assert(sim.start('auto'));
      while(sim.state().stage!=='done')sim.step();
      const landed=sim.state();
      assert(landed.summary.success&&landed.summary.miss<.4);
      assert.equal(fuelDistance(v,dryMass(v)+landed.prop,.35),0);
      sim.reset();
      const leg=newPlan(s,v,6000,0),start=departure([leg],1,v);
      near(start.mass,v.mass-leg.mp);near(start.x,6000);near(start.y,0);
      assert.equal(departure([leg],2,v),null);
      const remaining=estimateCurve(v,start.mass,.35);
      assert(reachAt(remaining,0)<1800&&reachAt(remaining,0)>1400);
      const pins=checkedTargets(s,v,start,.35,remaining);
      assert(pins.length>=1);
      for(const pin of pins){
        const validated=planRoute(s,v,[[6000,0],[pin.x,pin.y]],.35,{},[leg]);
        assert.equal(validated.error,null);
        near(validated.legs[1].mp,pin.fuel);
        near(validated.reserve,37.5-leg.mp-pin.fuel);
      }
      console.log('Verified a 14.4 km soft landing and '+pins.length+' fuel-limited choices for the second leg.');
      const rejected=planRoute(s,v,[[150,60],[-87,87]]);
      assert.match(rejected.error,/Rough landing/);
      const alt=nearby(s,v,rejected,[-87,87],.35);
      assert(alt&&Math.hypot(alt.east+87,alt.north-87)<34);
      near(alt.M,dryMass(v)+rejected.reserve);
    }
    const initial=planRoute(s,v,path);
    assert.equal(initial.error,null);
    checkRouteView(initial.legs.slice(0,1));
    checkRouteView(initial.legs);
    near(initial.fuel+initial.reserve,37.5);
    near(initial.distance,Math.hypot(150,60)+Math.hypot(230,25)+Math.hypot(80,85));
    near(initial.legs[1].M,v.mass-initial.legs[0].mp);
    near(initial.legs[2].x0,-80);near(initial.legs[2].y0,85);
    for(const leg of initial.legs)near(leg.dry,dryMass(v));
    const repeated=planRoute(s,v,[[150,60],[150,60],[0,0]],.35,{},initial.legs);
    assert(repeated.error&&repeated.legs.length===1&&repeated.legs[0]===initial.legs[0]);
    assert.match(newPlan(s,v,150,60,.35,{mass:213}).error,/propellant/);
    let st=sim.state(),used=0,route=initial;
    assert(replanRemaining(s,v,path,.35,st).error);
    for(let i=0;i<path.length;i++){
      const leg=route.legs[0];
      near(leg.x0,st.x);near(leg.y0,st.y);
      sim.reset(leg);near(sim.state().prop,st.prop);near(sim.state().z,leg.z0+v.com);
      assert(sim.start('auto'));
      while(sim.state().stage!=='done')sim.step();
      st=sim.state();const r=st.summary;
      assert(r.success&&r.settled&&r.miss<.4&&Math.abs(r.percent)<1,JSON.stringify(r));
      used+=r.used;near(st.prop,37.5-used);
      route=replanRemaining(s,v,path.slice(i+1),.35,st);
      assert.equal(route.error,null);near(route.reserve+route.fuel,st.prop);
    }
    near(st.x,0,.2);near(st.y,0,.2);near(initial.fuel,used,.08);
    sim.reset();near(sim.state().prop,37.5);
    console.log(site.name+' · 3 soft landings, '+used.toFixed(3)+' kg used, final error '+st.summary.miss.toFixed(3)+' m.');
  }finally{sim.destroy()}
}
