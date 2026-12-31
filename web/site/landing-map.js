import {range} from './surface.js';
import {minHop,dryMass,landing} from './plan.js';
import {reachAt,fuelDistance,estimateCurve,checkedTargets} from './reach.js';

const $=id=>document.getElementById(id);
const distance=d=>d>=1000?(d/1000).toFixed(2)+' km':Math.floor(d)+' m';
const format=x=>Math.round(x).toLocaleString('en-US');
const TAU=2*Math.PI;
function circle(c,x,y,r,fill,line,width=2){
  c.beginPath();c.arc(x,y,r,0,TAU);
  if(fill){c.fillStyle=fill;c.fill()}
  if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke()}
}
function line(c,a,b,color,width,dash=[]){
  c.beginPath();c.moveTo(...a);c.lineTo(...b);
  c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);
}

// Expensive solves run off the UI thread, once per departure. The map can
// zoom or pan without re-solving. Never show results from an old route.
export function landingMap(surface,site,vehicle,sim,select){
  const map=$('map'),c=map.getContext('2d'),zoom=$('zoom');
  const W=map.width,H=map.height,base=document.createElement('canvas'),b=base.getContext('2d');
  const n=base.width=W/2,m=base.height=H/2;
  let targets=[],active=0,invalid=-1,logs=[],start=null,z0=0,editing=true;
  let curve,pins=[],key='',id=0,worker,job,scale=1,cx=0,cy=0,pan=false;
  let drag,hover,frame;
  const xy=(x,y)=>[W/2+(x-cx)*scale,H/2-(y-cy)*scale];
  const local=(u,v)=>[cx+(u-W/2)/scale,cy+(H/2-v)/scale];
  const flat=()=>curve?reachAt(curve,0):0;
  const label=$('reach-label'),pinKey=$('checked-key');
  const showPin=p=>editing&&xy(p.x,p.y).every((a,i)=>a>13&&a<(i?H:W)-13);
  function frameMap(){
    if(!pan){
      const mode=zoom.value;
      if(mode==='full'||!start){
        cx=cy=0;scale=(H-56)/(2*range);
      }else if(mode==='reach'){
        cx=start.x;cy=start.y;
        scale=(H-64)/(2*Math.max(55,curve?flat():range));
        if(curve&&!flat())scale=(H-56)/(2*range);
      }else{
        [cx,cy]=targets[active]??[start.x,start.y];
        scale=W/(2*Number(mode));
      }
    }
    rebuild();
  }
  function rebuild(){
    const im=b.createImageData(n,m),h=new Float32Array(n*m),mask=new Uint8Array(n*m);
    const pitch=2/scale;
    for(let j=0,k=0;j<m;j++)for(let i=0;i<n;i++,k++){
      const x=cx+pitch*(i+.5-n/2),y=cy+pitch*(m/2-j-.5);
      const z=h[k]=surface.height(x,y,pitch*.45);
      if(!surface.inside(x,y))continue;
      mask[k]=1;
      if(!curve||!start)continue;
      const d=Math.hypot(x-start.x,y-start.y);
      if(d>=minHop&&d<=reachAt(curve,(z-z0)/d))mask[k]=2;
    }
    for(let j=0,k=0;j<m;j++)for(let i=0;i<n;i++,k++){
      const h0=h[k],dx=h[k+(i<n-1?1:0)]-h0,dy=h[k+(j<m-1?n:0)]-h0;
      const slope=(dx-dy)/pitch;
      const light=78+Math.max(-51,Math.min(89,220*slope));
      const boundary=i>0&&i<n-1&&j>0&&j<m-1&&
        (mask[k-1]<2||mask[k+1]<2||mask[k-n]<2||mask[k+n]<2);
      let rgb;
      if(mask[k]===2)rgb=boundary?[104,247,218]:[light*.51,light*1.08+16,light*1.12+9];
      else if(mask[k]===1){
        const f=light*(curve ? .64 : .91);
        rgb=[f*.84,f,f*1.16];
      }else{
        const f=light*.25+((i+j)%9<2?5:0);
        rgb=[9+f,15+f,21+f];
      }
      im.data.set([...rgb,255],4*k);
    }
    b.putImageData(im,0,0);
    paint(sim.state());
  }
  function receive({data}){
    if(data.id!==id)return;
    if(data.curve){
      const refit=!curve;
      curve=data.curve;
      label.textContent=flat()?'Est. reach ≈ '+distance(flat()):'No estimated reach · check settings or fuel';
      label.classList.toggle('empty',!flat());
      if(refit)frameMap();else rebuild();
    }
    if(data.pins){pins=data.pins;paint(sim.state())}
  }
  function fallback(){
    worker?.terminate();worker=null;
    const task=job;
    if(!task)return;
    setTimeout(()=>{
      if(task.id!==id)return;
      const {mass}=task.start,flat=fuelDistance(vehicle,mass,task.sink);
      const curve=estimateCurve(vehicle,mass,task.sink,flat);
      receive({data:{id,curve,pins:checkedTargets(surface,vehicle,task.start,task.sink,curve)}});
    });
  }
  let settings;
  function refreshWorker(){
    // Drop queued reach searches and cached curves when the craft changes.
    worker?.terminate();
    settings=vehicle.settings;
    key='';
    try{
      worker=new Worker(new URL('./reach-worker.js',import.meta.url),{type:'module'});
      worker.onmessage=receive;worker.onerror=fallback;worker.postMessage({site,vehicle});
    }catch{worker=null}
  }
  refreshWorker();
  function setRoute(points,index,badIndex,completed,departure,sink){
    if(settings!==vehicle.settings)refreshWorker();
    const wasAdding=active===targets.length;
    const changed=index!==active;
    targets=points.slice();active=index;invalid=badIndex;logs=completed;
    const state=sim.state();
    editing=state.stage==='ready';
    if(!editing){hover=drag=null}
    start=departure;
    const adding=index===points.length;
    if((adding&&!wasAdding||changed)&&zoom.value!=='full'){
      zoom.value='reach';pan=false;
    }
    const next=start?[start.x,start.y,start.mass,sink].join('/'):'blocked';
    $('reach-title').textContent='H'+(index+1)+' · '+(index?'From H'+index:'From launch');
    $('reach-fuel').textContent=start?(start.mass-dryMass(vehicle)).toFixed(2)+' kg at departure':'Waiting for route';
    if(key===next){
      if(changed||!pan&&zoom.value!=='reach')frameMap();
      return;
    }
    key=next;curve=null;pins=[];hover=null;pan=false;id++;
    job=start?{start,sink,id}:null;
    label.classList.remove('empty');
    label.textContent=start?'Estimating range…':'Resolve the earlier hop first';
    frameMap();
    if(!job)return;
    if(worker)worker.postMessage(job);else fallback();
  }
  function paint(s){
    c.drawImage(base,0,0,W,H);
    const raw=100/scale,unit=10**Math.floor(Math.log10(raw));
    const bar=unit*(raw/unit<1.5?1:raw/unit<3.5?2:raw/unit<7.5?5:10);
    const step=bar*scale;
    const home=xy(0,0);
    for(let i=home[0]%step;i<W;i+=step)line(c,[i,0],[i,H],'#edfaff23',1.3);
    for(let j=home[1]%step;j<H;j+=step)line(c,[0,j],[W,j],'#edfaff23',1.3);
    const markers=targets.map(([x,y])=>xy(x,y));
    const ink=i=>i===invalid?'#ff8b76':i===active?'#ffb468':logs[i]?'#72eade':'#e2edf8';
    markers.forEach((end,i)=>{
      const from=i?markers[i-1]:home;
      line(c,from,end,'#05091799',7);
      line(c,from,end,ink(i),i===active?4:3,[10,6]);
    });
    function track(history){
      c.beginPath();
      for(const row of history)c.lineTo(...xy(row[1],row[2]));
      c.strokeStyle='#6bf1ed';c.lineWidth=3.5;c.stroke();
    }
    for(const log of logs)track(log.history);
    if(s.stage!=='done')track(sim.history);
    const shown=pins.filter(showPin);
    pinKey.hidden=!shown.length;
    for(const pin of shown){
      const [x,y]=xy(pin.x,pin.y);
      circle(c,x,y,hover===pin?13:10,'#09252d','#ecfffc',3);
      circle(c,x,y,4,'#a2ffee');
    }
    circle(c,...home,10,'#172230','#f4f9fe',4);
    c.save();c.textAlign='center';c.textBaseline='middle';c.font='bold 23px Grotesk, sans-serif';
    // Offset only the labels when several short hops fall on the same pixel.
    const labels=[home];
    if(start){
      const p=xy(start.x,start.y);
      circle(c,...p,16,null,'#8effed',3);
      circle(c,...p,6,'#a2ffeb','#062527',2);
      labels.push(p);
    }
    for(const i of [...markers.keys()].sort((a,b)=>(a===active)-(b===active))){
      const p=markers[i];
      if(p[0]<0||p[0]>W||p[1]<0||p[1]>H)continue;
      let [x,y]=p;
      for(let j=0;j<20&&labels.some(([u,v])=>Math.hypot(x-u,y-v)<41);j++){
        const a=-Math.PI/4+j*TAU/6,r=50+45*Math.floor(j/6);
        x=Math.max(22,Math.min(W-22,p[0]+r*Math.cos(a)));
        y=Math.max(22,Math.min(H-22,p[1]+r*Math.sin(a)));
      }
      if(x!==p[0]||y!==p[1]){
        line(c,p,[x,y],ink(i),2.5);
        circle(c,...p,5,ink(i));
      }
      labels.push([x,y]);
      const r=i===active?20:17;
      circle(c,x,y,r,ink(i),'#0a161f',3);
      c.fillStyle='#111b26';c.fillText(String(i+1),x,y+1);
    }
    c.restore();
    if(!editing)circle(c,...xy(s.x,s.y),10,'#60fff1','#10242b',4);
    c.save();c.shadowColor='#080c11';c.shadowBlur=6;
    c.fillStyle='#f7fcff';c.font='bold 22px Plex,monospace';c.textAlign='left';
    c.fillText('N',26,37);line(c,[25,62],[32,46],'white',3);line(c,[32,46],[39,62],'white',3);
    line(c,[22,H-20],[22+step,H-20],'#eff6ff',4);
    c.fillText(bar>=1000?bar/1000+' km':bar+' m',22,H-32);
    c.textAlign='right';
    const target=hover||(editing&&start)||s;
    const note=hover&&hover.fuel?' · '+hover.fuel.toFixed(2)+' kg':'';
    c.fillText('E '+format(target.x)+'  N '+format(target.y)+' m'+note,W-17,H-18);
    c.restore();
  }
  function position(ev){
    const r=map.getBoundingClientRect();
    const u=(ev.clientX-r.left)*W/r.width,v=(ev.clientY-r.top)*H/r.height;
    const [x,y]=local(u,v);
    const snap=ev.pointerType==='touch'?14:9;
    let nearest,dist=snap*W/r.width;
    for(const pin of pins){
      const [a,b]=xy(pin.x,pin.y),d=Math.hypot(a-u,b-v);
      if(d<dist&&showPin(pin)){nearest=pin;dist=d}
    }
    return {u,v,target:nearest??{x:Math.round(x),y:Math.round(y)}};
  }
  map.onpointerdown=e=>{
    if(!editing||!e.isPrimary||e.button!==0)return;
    const {u,v}=position(e);
    drag={u,v,cx,cy};map.setPointerCapture(e.pointerId);
  };
  map.onpointermove=e=>{
    if(!editing||!e.isPrimary)return;
    const {u,v,target}=position(e);
    if(drag&&(drag.moved||Math.hypot(u-drag.u,v-drag.v)>13)){
      pan=drag.moved=true;hover=null;
      cx=Math.max(-range,Math.min(range,drag.cx+(drag.u-u)/scale));
      cy=Math.max(-range,Math.min(range,drag.cy+(v-drag.v)/scale));
      if(!frame)frame=requestAnimationFrame(()=>{frame=null;rebuild()});
    }else if(!drag){hover=target;paint(sim.state())}
  };
  map.onpointerleave=()=>{hover=null;paint(sim.state())};
  map.onpointercancel=map.onlostpointercapture=()=>{drag=null};
  map.onpointerup=e=>{
    if(!drag||!e.isPrimary)return;
    const tap=!drag.moved;drag=null;
    if(!editing||!tap)return;
    const {target}=position(e);
    hover=null;
    select(target.x,target.y);
  };
  zoom.onchange=()=>{pan=false;hover=null;frameMap()};
  $('fit-hop').onclick=()=>{zoom.value='reach';zoom.onchange()};
  return {paint,setRoute};
}
