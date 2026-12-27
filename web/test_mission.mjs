// Exercise the packaged DEM decoder, projection, solver and MuJoCo dynamics.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodeDEM,project,inverse,loadSite,sites,sampler,validSite} from '../.build-pages/polar.js';
import {makeSurface} from '../.build-pages/surface.js';
import {newPlan,planRoute,replanRemaining,dryMass,nearby} from '../.build-pages/plan.js';
import {readMission} from '../.build-pages/mission.js';
import {createFlight} from '../.build-pages/flight.js';
import load from '../.build-pages/vendor/mujoco.js';

const file=name=>readFileSync(new URL('../.build-pages/'+name,import.meta.url));
const near=(x,y,tol=1e-6)=>assert(Math.abs(x-y)<=tol,x+' != '+y);
const tile=async name=>decodeDEM(new Response(file('polar/'+name+'.dem')),name==='overview'?950:1520);
const v=JSON.parse(file('vehicle.json')),xml=file('flight.xml').toString();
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
const path=[[150,60],[-80,85],[0,0]];
const mission=readMission(new URLSearchParams('lat=-89.4632&lon=-137.49&route=150,60~-80,85~0,0&sink=0.6'));
assert.deepEqual(mission,{position:[-89.4632,-137.49],targets:path,sink:.6});
assert.deepEqual(readMission(new URLSearchParams('lat=45&lon=2&route=bad')).targets,[[150,60]]);
console.log('Verified all 57,760,000 LOLA samples, cardinal axes, tiles, coordinates and mission links.');

const mj=await load();
for(const idx of [3,4,5]){
  const site=await loadSite(...sites[idx].slice(1),tile),s=makeSurface(site);
  const sim=createFlight(mj,xml,s,v);
  try{
    near(s.dem(0,0),0);near(s.contact(0,0),0);
    if(idx===3){
      const rejected=planRoute(s,v,[[150,60],[-87,87]]);
      assert.match(rejected.error,/Rough landing/);
      const alt=nearby(s,v,rejected,[-87,87],.35);
      assert(alt&&Math.hypot(alt.east+87,alt.north-87)<34);
      near(alt.M,dryMass(v)+rejected.reserve);
    }
    const initial=planRoute(s,v,path);
    assert.equal(initial.error,null);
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
