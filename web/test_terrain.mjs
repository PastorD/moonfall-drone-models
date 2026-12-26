// Run this test in both the WebGL and the reduced CPU mesh configurations.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Object3D,PerspectiveCamera,Vector3} from 'three';
import {makeSurface} from '../.build-pages/surface.js';
import {tileData,partition,stitchTiles} from '../.build-pages/tiles.js';
import {setDownCamera} from '../.build-pages/camera.js';

const read=file=>readFileSync(new URL('../.build-pages/'+file,import.meta.url));
const site=JSON.parse(read('mons-mouton.json')),vehicle=JSON.parse(read('vehicle.json'));
const s=makeSurface(site);
const close=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<=tol,a+' != '+b);
assert.equal(read('relief.bin').length,512*512*4);
const outer=site.grids.at(-1),extent=outer.pitch*16;
for(let i=0;i<33;i++){
  const t=(i-16)*outer.pitch;
  for(const [x,y,z] of [[-extent,t,outer.cm[i][0]],[extent,t,outer.cm[i][32]],
                         [t,-extent,outer.cm[0][i]],[t,extent,outer.cm[32][i]]]){
    close(s.dem(x,y),z/100);
    close(s.dem(x*1.000001,y*1.000001),z/100,.01);
  }
}
const skyline=Array.from({length:96},(_,i)=>s.dem(9500*Math.cos(i),9500*Math.sin(i)));
assert(Math.max(...skyline)-Math.min(...skyline)>300);
assert(Math.abs(s.contact(0,0))<1e-10);
const camera=new PerspectiveCamera(66,1,.018,40000),body=new Object3D();
const offset=vehicle.frames.nadir,axis=new Vector3(0,0,-1),z=new Vector3();
for(const pitch of [0,.82,-.41]){
  body.position.set(45,-2,31);body.rotation.set(.16,pitch,-.13);
  setDownCamera(camera,body,offset,true);
  close(camera.getWorldDirection(z).distanceTo(axis),0);
  close(new Vector3(0,1,0).applyQuaternion(camera.quaternion).y,1);
  close(camera.position.distanceTo(body.localToWorld(new Vector3(...offset))),0);
  setDownCamera(camera,body,offset,false);
  close(camera.getWorldDirection(z).distanceTo(axis.clone().applyQuaternion(body.quaternion)),0);
}
body.position.set(0,0,vehicle.com);body.rotation.set(0,0,0);
setDownCamera(camera,body,offset,true);
close(camera.position.z,.23);
assert.equal(read('flight.xml').toString().includes('name="down" pos="0 0 -.34" fovy="66"'),true);

// Verify every shared border point after a mixed-LOD update, including
// missing descendants while a quadtree is still being filled asynchronously.
let tested=0;
function check(leaves){
  const grid=leaves.map(tile=>({...tile,...tileData(s,tile)}));
  stitchTiles(grid);
  for(const t of grid)for(const c of grid){
    const {x,y,n,w}=t;
    if(c.w<w)continue;
    const west=x===c.x+c.w,east=x+w===c.x;
    const south=y===c.y+c.w,north=y+w===c.y;
    const vert=(west||east)&&y>=c.y&&y+w<=c.y+c.w;
    if(!vert&&!((south||north)&&x>=c.x&&x+w<=c.x+c.w))continue;
    const step=vert?n+1:1,span=vert?n:n*(n+1);
    const start=vert?(east?span:0):(north?span:0);
    for(let i=0;i<=n;i++){
      const along=((vert?y-c.y:x-c.x)*n+i*w)/c.w;
      const j=Math.min(n-1,Math.floor(along)),u=along-j;
      const a=3*(start+i*step),b=3*(span-start+j*step);
      for(const field of ['xyz','norm']){
        const data=c[field];
        for(let d=0;d<3;d++){
          const expected=data[b+d]*(1-u)+data[b+d+3*step]*u;
          // The CPU grid divides by ten, so allow one float32 rounding step.
          close(t[field][a+d],expected,Math.max(1e-6,Math.abs(expected)*2**-23));
        }
      }
      tested++;
    }
  }
  // An isolated cached tile must lose all adjustments from former neighbours.
  for(const tile of grid.slice(0,5)){
    stitchTiles([tile]);
    assert.deepEqual(tile.xyz,tile.p);assert.deepEqual(tile.norm,tile.normal);
  }
}
for(const lite of [false,true]){
  for(const focus of [[0,0,0],[75,30,50],[150,60,0]]){
    const {jobs}=partition(...focus,lite);
    check([...jobs.values()].filter(t=>!t.children.length));
  }
  const n=lite?10:16;
  check([{x:-64,y:0,w:64,n},...Array.from({length:16},(_,i)=>({x:0,y:i*4,w:4,n}))]);
}
console.log('Verified '+tested+' terrain border samples, DEM edge continuity and both downward camera orientations.');
