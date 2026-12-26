import * as T from 'three';
import {basaltMaterial,shape} from './rocks.js';
import {rockBands} from './surface.js';
import {sunPosition} from './solar.js';
import {lightField} from './illumination.js';
import {tileData,partition,stitchTiles} from './tiles.js';

// Load only the coarsest cover synchronously. A moving quadtree requests
// children in batches. A parent stays visible until all four children are ready.
function tiles(scene,site,surface,light,lite,dirty) {
  let view,focus,altitude=0,queue=[],worker;
  const cache=new Map(),pending=new Set();
  let shown=new Set();
  function add({id,p,normal,index}){
    pending.delete(id);
    if(!view.jobs.has(id)||cache.has(id))return;
    const g=new T.BufferGeometry();
    const xyz=p.slice(),norm=normal.slice();
    g.setAttribute('position',new T.BufferAttribute(xyz,3));
    g.setAttribute('normal',new T.BufferAttribute(norm,3));
    g.setIndex(new T.BufferAttribute(index,1));
    const mesh=new T.Mesh(g,light.material);mesh.visible=false;
    const {x,y,w,n}=view.jobs.get(id);
    mesh.userData.tile={x,y,w,n,p,normal,xyz,norm};
    mesh.receiveShadow=true;light.prepare(mesh);
    scene.add(mesh);cache.set(id,mesh);
  }
  function show(node) {
    if(node.children.length && node.children.every(c=>cache.has(c.id)))node.children.forEach(show);
    else shown.add(cache.get(node.id));
  }
  function update(){
    const last=shown;
    shown=new Set();view.roots.forEach(show);
    if(last.size===shown.size && [...shown].every(m=>last.has(m)))return;
    for(const m of last)m.visible=false;
    stitchTiles(Array.from(shown,m=>m.userData.tile));
    for(const m of shown){
      m.visible=true;
      const g=m.geometry;
      g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=true;
      g.boundingSphere=null;
    }
    dirty();
  }
  function send(){
    if(!queue.length||!worker)return;
    const jobs=queue.splice(0,24).map(({id,x,y,w,n})=>({id,x,y,w,n}));
    for(const o of jobs)pending.add(o.id);
    worker.postMessage(jobs);
  }
  try{
    worker=new Worker(new URL('./tile-worker.js',import.meta.url),{type:'module'});
    let scheduled=false;
    worker.onmessage=e=>{
      add(e.data);
      if(!pending.size){
        if(!scheduled){
          scheduled=true;
          requestAnimationFrame(()=>{scheduled=false;update()});
        }
        send();
      }
    };
    worker.onerror=()=>{worker.terminate();worker=null;pending.clear();focus=null;dirty()};
    worker.postMessage({site});
  }catch{worker=null}
  return function stream(x,y,h,cam,onboard){
    if(!focus||Math.hypot(x-focus[0],y-focus[1])>Math.max(1.7,h*.08)||Math.abs(h-altitude)>Math.max(1.3,altitude*.16)){
      focus=[x,y];altitude=h;view=partition(x,y,h,lite);
      for(const [id,m] of cache)if(!view.jobs.has(id)){
        scene.remove(m);m.geometry.dispose();cache.delete(id);
      }
      for(const root of view.roots)if(!cache.has(root.id))add({id:root.id,...tileData(surface,root)});
      queue=[...view.jobs.values()].filter(o=>!cache.has(o.id)&&!pending.has(o.id)).sort((a,b)=>b.w-a.w||a.r-b.r);
      if(!pending.size)send();
      update();
    }
    if(!worker&&queue.length){for(const j of queue.splice(0,12))add({id:j.id,...tileData(surface,j)});update()}
    light.position(x,y,h,onboard);
    if(lite)for(const m of shown)light.shade(m,cam.position);
    return shown.size;
  }
}

// Four independent streaming radii for boulders, graded blocks and pebbles.
// Batches use shared fractured shapes. Only changed cells are repopulated.
function stones(scene,surface,basalt,lite) {
  const mat=lite?new T.MeshStandardMaterial({color:0x85817d}):basaltMaterial(basalt);
  const variants=new Map(),cells=new Map();
  let stamp='';
  function geom(lod,s) {
    const k=lod*4+s;
    if(!variants.has(k))variants.set(k,shape(lite?7:[9,15,32][lod],s,mat,false));
    return variants.get(k);
  }
  const batches=new Map(),dummy=new T.Object3D();
  let total=0;
  return (x,y,h)=>{
    const key=[Math.floor(x/2),Math.floor(y/2),Math.floor(h/3)].join('/');
    if(key===stamp)return total;
    stamp=key;total=0;
    for(const group of batches.values()) {
      if(lite)group.clear();else group.count=0;
    }
    const next=new Set();
    rockBands.forEach((b,band)=>{
      const width=b*8,ix=Math.floor(x/width),iy=Math.floor(y/width),span=lite?1:2;
      if(h>width*2.35)return;
      for(let j=iy-span;j<=iy+span;j++)for(let i=ix-span;i<=ix+span;i++) {
        const id=[i,j,band].join('/');
        next.add(id);
        if(!cells.has(id))cells.set(id,surface.blocks(i,j,band));
        for(const r of cells.get(id)) {
          const dist=Math.hypot(r.x-x,r.y-y,h);
          if(dist>width*(lite?1.12:2.05)||dist>r.r*(lite?58:175))continue;
          const lod=dist<r.r*15?2:dist<r.r*40?1:0;
          const geometry=geom(lod,r.seed);
          if(!batches.has(geometry)) {
            const g=lite?new T.Group():new T.InstancedMesh(geometry,mat,1600);
            g.castShadow=g.receiveShadow=true;g.count=0;g.frustumCulled=false;
            batches.set(geometry,g);scene.add(g);
          }
          const batch=batches.get(geometry);
          dummy.position.set(r.x,r.y,r.z);dummy.rotation.z=r.a;dummy.scale.setScalar(r.r);
          dummy.updateMatrix();
          if(lite){
            const m=new T.Mesh(geometry,mat);m.matrixAutoUpdate=false;m.matrix.copy(dummy.matrix);batch.add(m);
          }else if(batch.count<1600)batch.setMatrixAt(batch.count++,dummy.matrix);
          total++;
        }
      }
    });
    for(const key of cells.keys())if(!next.has(key))cells.delete(key);
    if(!lite)for(const g of batches.values()){g.instanceMatrix.needsUpdate=true;g.visible=!!g.count}
    return total;
  };
}

export async function makeMoon(view,site,surface) {
  const {scene,lite,sun,sky,camera,dirty}=view;
  const binary=async name=>new Uint8Array(await (await fetch(name+'.bin')).arrayBuffer());
  const [fines,basalt,relief]=await Promise.all([binary('fines'),binary('basalt'),lite?null:binary('relief')]);
  const light=lightField(surface,new Int8Array(fines.buffer),lite,relief);
  const stream=tiles(scene,site,surface,light,lite,dirty);
  const rocks=stones(scene,surface,basalt,lite);
  const disc=new T.Mesh(new T.SphereGeometry(6000*Math.tan(.265*Math.PI/180),20,12),new T.MeshBasicMaterial({color:0xfffaeb,toneMapped:false}));
  scene.add(disc);
  const dir=new T.Vector3();
  function illuminate(hour,fill){
    const s=sunPosition(site.latitude,hour);
    s.fill=fill;scene.userData.sun=s;light.set(s);
    dir.set(s.east,s.north,s.up);disc.visible=s.daylight>0;
    sun.intensity=3.6*s.daylight;sun.castShadow=!lite&&!!s.daylight;
    sky.intensity=fill?.16:0;
    scene.environmentIntensity=fill?.09:0;
    scene.background=new T.Color(fill?0x020306:0);
    dirty();
    return s;
  }
  function update(pos,agl){
    const n=stream(pos.x,pos.y,Math.max(0,agl),camera,!view.pivot.visible);
    const count=rocks(pos.x,pos.y,Math.max(0,agl));
    sun.target.position.copy(pos);
    sun.position.copy(pos).addScaledVector(dir,65);
    disc.position.copy(camera.position).addScaledVector(dir,6000);
    return {tiles:n,rocks:count};
  }
  return {illuminate,update};
}
