import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {canvasRenderer} from './canvas.js';

const axes=[new T.Vector3(1,0,0),new T.Vector3(0,1,0),new T.Vector3(0,0,1)];
const colors=['#ff725c','#7ede98','#62b9ff'];

export function viewport(flying) {
  const canvas=document.getElementById('scene'),panel=canvas.parentElement;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.035,flying?100000:70);
  camera.up.set(0,0,1);
  const context=new URLSearchParams(location.search).has('cpu')?null:canvas.getContext('webgl2',{alpha:true,antialias:true});
  const lite=!context,renderer=lite?canvasRenderer(canvas,flying?[]:axes,colors):new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  document.getElementById('backend').textContent=lite?'CPU view':'WebGL 2';
  if(!lite) {
    renderer.setPixelRatio(Math.min(flying?1.18:1.6,window.devicePixelRatio));
    renderer.toneMapping=T.NeutralToneMapping;
    const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
    scene.environment=pmrem.fromScene(room,.035).texture;scene.environmentIntensity=.58;
    room.dispose();pmrem.dispose();renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  }
  const sun=new T.DirectionalLight(0xfff8ec,2.4),sky=new T.HemisphereLight(0xe4efff,0xc3cdd6,.75);
  sun.position.set(3,-4,5);sun.castShadow=true;sky.position.set(0,0,1);
  const w=flying?15:3;
  Object.assign(sun.shadow.camera,{left:-w,right:w,top:w,bottom:-w,near:.1,far:flying?146:18});
  sun.shadow.camera.up.set(0,0,1);sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(flying?1280:1792,flying?1024:1792);
  sun.shadow.normalBias=.006;
  const rim=new T.DirectionalLight(0xb7d8ff,1.56);rim.position.set(-3,4,3);
  rim.visible=!flying;scene.add(sun,sun.target,rim,sky);
  const grid=new T.GridHelper(12,48,0x697688,0x586371);
  grid.rotation.x=Math.PI/2;grid.material.transparent=true;grid.material.opacity=.27;grid.visible=!flying;
  scene.add(grid);
  const floor=new T.Mesh(new T.PlaneGeometry(30,30),new T.ShadowMaterial({opacity:.32}));
  floor.receiveShadow=true;floor.visible=!flying;floor.position.z=-.004;scene.add(floor);
  const controls=new OrbitControls(camera,canvas);
  controls.minDistance=.5;controls.maxDistance=flying?60000:17;controls.enableDamping=false;
  controls.maxPolarAngle=flying?Math.PI*.494:Math.PI*.94;
  controls.enablePan=!flying;
  const pivot=new T.Group();scene.add(pivot);
  const hud=document.getElementById('hud'),markers=[];
  let changed=true;
  const dirty=()=>{changed=true};
  controls.addEventListener('change',dirty);
  function resize(){
    const a=panel.clientWidth,b=panel.clientHeight;
    if(!a||!b)return;
    camera.aspect=a/b;camera.updateProjectionMatrix();
    renderer.setSize(a,b,false);hud.width=a*2;hud.height=b*2;
    dirty();
  }
  new ResizeObserver(resize).observe(panel);resize();
  function orient(x,y,z,at=pivot.position){
    controls.target.copy(at);camera.position.set(x,y,z).add(at);
    controls.update();dirty();
  }
  function render(overlay) {
    if(!changed)return;
    changed=false;if(controls.enabled)controls.update();
    if(lite)renderer.render(scene,camera,grid,markers,pivot.position);
    else renderer.render(scene,camera);
    const ctx=hud.getContext('2d'),W=hud.width/2,H=hud.height/2;
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,W,H);
    ctx.save();ctx.translate(54,H-55);ctx.lineWidth=1.8;
    const inv=camera.quaternion.clone().invert();
    axes.forEach((a,i)=>{
      const p=a.clone().applyQuaternion(inv);
      ctx.strokeStyle=ctx.fillStyle=colors[i];ctx.font='bold 11px Plex, monospace';
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(27*p.x,-27*p.y);ctx.stroke();
      ctx.fillText((flying?'ENU':'XYZ')[i],38*p.x-3,-38*p.y+4);
    });
    ctx.restore();
    const project=p=>{const b=p.clone().project(camera);return [(1+b.x)*W/2,(1-b.y)*H/2,Math.abs(b.z)<1]};
    if(overlay)overlay(ctx,project,W,H);
  }
  return {scene,canvas,controls,lite,pivot,grid,markers,camera,sun,sky,dirty,orient,render,get changed(){return changed}};
}
export async function loadDrone(view,vehicle,sim=false) {
  const loader=new GLTFLoader();
  const model=await loader.loadAsync(view.lite?'lite.glb':sim?'flight.glb':'moonfall.glb');
  const group=model.scene;
  group.rotation.x=Math.PI/2;
  group.position.z=-vehicle.com;
  const sections=[];
  group.traverse(o=>{
    if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material.shadowSide=T.DoubleSide}
    if(o.userData.section)sections.push({node:o,kind:o.userData.section,home:o.position.clone(),spread:new T.Vector3(...o.userData.spread)});
  });
  view.pivot.position.z=vehicle.com;view.pivot.add(group);
  const flame=new T.Group();
  for(const [name,p] of Object.entries(vehicle.frames))if(name.startsWith('nozzle')){
    const plume=new T.Group();
    for(const [r,len,c,a] of [[.035,.62,0xff963a,.46],[.019,.48,0xffe6a1,.95],[.011,.2,0xf3ffff,1]]){
      const mat=new T.MeshBasicMaterial({color:c,transparent:true,opacity:a,depthWrite:false,blending:T.AdditiveBlending});
      mat.userData.emitter=true;
      const m=new T.Mesh(new T.ConeGeometry(r,len,12,1,true),mat);
      m.rotation.x=-Math.PI/2;m.position.z=-len/2;plume.add(m);
    }
    plume.position.fromArray(p);flame.add(plume);
  }
  view.pivot.add(flame);flame.visible=false;
  function exhaust(t,f){
    flame.visible=f>1;for(const c of flame.children)c.scale.z=Math.sqrt(f/(vehicle.settings?.F??1200))*(.97+.08*Math.sin(t*112));
  }
  view.dirty();
  return {sections,group,exhaust};
}
