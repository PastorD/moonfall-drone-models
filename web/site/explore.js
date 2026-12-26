import * as T from 'three';
const $=id=>document.getElementById(id);

export async function mount(view,drone,vehicle){
  const {scene,controls,markers,pivot,dirty}=view;
  const presets={Perspective:[3.39,-1.47,1.31],Front:[0,-3.6,.01],Side:[3.6,0,.01],Top:[0,-.0001,3.8],Underside:[0,-.0001,-3.8]};
  for(const name of Object.keys(presets))$('angle').add(new Option(name,name));
  const home=()=>view.orient(...presets[$('angle').value]);
  $('angle').onchange=home;$('center').onclick=home;
  const col=new T.Group();pivot.add(col);
  for(const [,x,y,z,r] of vehicle.contacts){
    const sphere=new T.Mesh(new T.SphereGeometry(r,20,12),new T.MeshBasicMaterial({wireframe:true,color:0x5ef1d4,transparent:true,opacity:.66,depthTest:false}));
    sphere.position.set(x,y,z);sphere.renderOrder=10;col.add(sphere);
  }
  const axes={base_link:[0,0,0],...vehicle.frames};
  for(const [name,p] of Object.entries(axes)){
    const triad=new T.AxesHelper(.26);triad.position.fromArray(p);triad.material.depthTest=false;
    triad.renderOrder=5;triad.visible=false;triad.material.transparent=true;pivot.add(triad);
    markers.push({name,triad});
  }
  const categories={frame:'Triangular frame',core:'Tanks & avionics',engines:'Engine pods',legs:'Landing gear',blanket:'Thermal enclosure',solar:'Solar array',instruments:'Cameras & antennas'};
  const all={};
  function rows(parent,items,init,change){
    const group=$(parent),boxes={};
    const select=document.createElement('input');select.type='checkbox';select.checked=init;
    function draw(text,checkbox){
      const row=document.createElement('div'),label=document.createElement('label');
      row.className='row';label.append(checkbox,text);row.append(label);group.append(row);return row;
    }
    const header=draw(parent==='parts'?'All components':'All frames',select);
    const caption=document.createElement('small');caption.textContent=parent==='parts'?'Visibility':'X · Y · Z';header.append(caption);
    const sync=()=>{
      const count=Object.values(boxes).filter(o=>o.checked).length;
      select.checked=count===Object.keys(items).length;select.indeterminate=count>0&&!select.checked;
      change(boxes);dirty();
    };
    select.onchange=()=>{for(const box of Object.values(boxes))box.checked=select.checked;sync()};
    for(const [name,text] of Object.entries(items)){
      const box=document.createElement('input');box.type='checkbox';box.checked=init;boxes[name]=box;
      const row=draw(text,box);box.onchange=sync;
      const btn=document.createElement('button');btn.textContent='Isolate';btn.setAttribute('aria-label','Isolate '+text);
      btn.onclick=()=>{for(const key of Object.keys(boxes))boxes[key].checked=key===name;sync()};
      row.append(btn);
    }
    all[parent]=()=>{select.checked=init;select.onchange()};
  }
  rows('parts',categories,true,boxes=>{for(const s of drone.sections)s.node.visible=boxes[s.kind].checked});
  rows('frames',Object.fromEntries(Object.keys(axes).map(k=>[k,k])),false,boxes=>{for(const m of markers)m.triad.visible=boxes[m.name].checked});
  for(const id of ['parts','frames'])$(id+'-tab').onclick=()=>{
    for(const i of ['parts','frames']){$(i).hidden=i!==id;$(i+'-tab').setAttribute('aria-pressed',String(i===id))}
  };
  $('spread').oninput=()=>{
    const p=$('spread').valueAsNumber/100;
    for(const s of drone.sections)s.node.position.copy(s.home).addScaledVector(s.spread,p*1.52);
    $('percent').textContent=$('spread').value+'%';
    dirty();
  };
  $('grid').onchange=()=>{view.grid.visible=$('grid').checked;dirty()};
  $('collisions').onchange=()=>{col.visible=$('collisions').checked;dirty()};
  $('spin').onchange=()=>{controls.autoRotate=$('spin').checked;controls.autoRotateSpeed=1;dirty()};
  $('reset').onclick=()=>{
    $('grid').checked=true;$('collisions').checked=$('spin').checked=false;
    for(const k of ['spin','grid','collisions'])$(k).onchange();
    $('spread').value=0;$('spread').oninput();all.parts();all.frames();
    $('angle').selectedIndex=0;$('parts-tab').click();home();
  };
  $('reset').click();
  $('context').textContent='Three-leg configuration   /   Body +Z thrust';
  $('detail').textContent=vehicle.triangles.toLocaleString('en-US')+' triangles · 27 materials · m';
  function overlay(ctx,project){
    if(col.visible&&view.lite){
      for(const sphere of col.children){
        const p=sphere.getWorldPosition(new T.Vector3()),[x,y]=project(p);
        const [x2,y2]=project(p.add(new T.Vector3(1,0,0).applyQuaternion(view.camera.quaternion).multiplyScalar(sphere.geometry.parameters.radius)));
        ctx.strokeStyle='#71e9d9';ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(x,y,Math.hypot(x2-x,y2-y),0,2*Math.PI);ctx.stroke();
      }
    }
    ctx.font='12px Plex,monospace';let y0=-100;
    for(const {triad,name} of markers)if(triad.visible){
      const [x,y,visible]=project(triad.getWorldPosition(new T.Vector3()));
      if(!visible)continue;
      const ty=Math.abs(y-y0)<15?y0+16:y;y0=ty;
      ctx.fillStyle='#06121ee6';ctx.fillRect(x+4,ty-13,name.length*7+11,18);
      ctx.fillStyle='#d5efff';ctx.fillText(name,x+8,ty);
    }
  }
  function frame(){if(controls.autoRotate)dirty();view.render(overlay);requestAnimationFrame(frame)}
  frame();
}
