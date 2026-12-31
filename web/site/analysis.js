import {sweep} from './sweep.js';
import {cameraHeight,maxRise} from './parameters.js';
const cases={};
const $=id=>document.getElementById(id);
const set=(id,txt)=>$(id).textContent=txt;
const fmt=(x,n=2)=>Number(x).toFixed(n);
const el=(name,obj={})=>Object.assign(document.createElement(name),obj);
const A='#ffb36b',B='#69e3d2',C='#bfa5ff',G='#8298af';

function download(file,str){
  const a=el('a',{download:file,href:URL.createObjectURL(new Blob([str],{type:file.endsWith('csv')?'text/csv':'text/plain'}))});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}

function graph(id,xmax,ymax,traces,{ymin=0,tall=190,cap,caption}={}){
  const e=$(id),w=Math.max(300,Math.round(e.getBoundingClientRect().width)),h=tall;
  const lw=ymax>=1000?42:36,rw=xmax>=10000?22:16,base=h-23,top=13;
  const X=x=>lw+x*(w-lw-rw)/xmax,Y=y=>base-(y-ymin)*(base-top)/(ymax-ymin);
  const label=(x,y,s,a='middle',color='#a9bacc')=>'<text x="'+x+'" y="'+y+'" font-size="11" font-family="ui-monospace,monospace" text-anchor="'+a+'" fill="'+color+'">'+s+'</text>';
  const stroke=(x,y,x2,y2,c,d='')=>'<path d="M'+x+' '+y+' L'+x2+' '+y2+'" stroke="'+c+'" stroke-width="1" stroke-dasharray="'+d+'"/>';
  let html='';
  const nx=w>550?5:4,ny=3;
  for(let i=0;i<=nx;i++){
    const v=xmax*i/nx,x=X(v);
    html+=stroke(x,top,x,base,'#293540')+label(x,base+17,fmt(v,xmax<50?1:0));
  }
  for(let i=0;i<=ny;i++){
    const v=ymin+(ymax-ymin)*i/ny,y=Y(v);
    html+=stroke(lw,y,w-rw,y,'#2c3944')+label(lw-6,y+3,fmt(v,0),'end');
  }
  if(ymin<0)html+=stroke(lw,Y(0),w-rw,Y(0),'#596675','5 3');
  if(cap!=null&&cap<=ymax)html+=stroke(lw,Y(cap),w-rw,Y(cap),C,'5 4');
  function coords(t){return t.p.map(([x,y])=>fmt(X(x),2)+','+fmt(Y(y),2)).join(' ')}
  for(const t of traces){
    if(!t.p?.length)continue;
    const points=coords(t);
    if(t.area)html+='<polygon points="'+X(t.p[0][0])+','+base+' '+points+' '+X(t.p.at(-1)[0])+','+base+'" fill="'+t.color+'" opacity="'+t.area+'"/>';
    html+='<polyline points="'+points+'" stroke="'+t.color+'" fill="none" stroke-width="'+(t.line||2)+'" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="'+(t.dash||'')+'"/>';
    if(t.mark)for(const point of t.mark)html+='<circle r="3.3" cx="'+X(point[0])+'" cy="'+Y(point[1])+'" fill="'+t.color+'" stroke="#10171f" stroke-width="1.5"/>';
  }
  if(caption)html+=label(w-rw-4,10,caption,'end',C);
  e.setAttribute('viewBox','0 0 '+w+' '+h);e.innerHTML=html;
}
let cap=80,chosen=1;
async function loadStudy(){
  const heights=[20,50,80,100,150,1000]; // 1,000 m is nonbinding for every study trajectory.
  await Promise.all(heights.map(async h=>{
    const response=await fetch('study/'+h+'.json?v=@REVISION@');
    if(!response.ok)throw Error('Missing flight profiles');
    cases[h]=await response.json();
  }));
  $('case-loading').hidden=true;
  $('profiles').hidden=false;
  for(const h of heights){
    const b=el('button',{textContent:h===1000?'Uncapped':h+' m',onclick:()=>{cap=h;study()}});
    b.dataset.h=h;$('cases').append(b);
  }
  study();
}
function studyGraphs(){
  const p=cases[cap][chosen-1],xz=p.rows.map(v=>[v[1],v[2]]),thrust=[];
  for(let i=1;i<p.rows.length;i++){
    const prev=p.rows[i-1],t=p.rows[i][0];
    thrust.push([prev[0],prev[3]],[t,prev[3]]);
  }
  const pts=Array.from({length:chosen+1},(_,i)=>[1000*i/chosen,0]);
  const bounded=cap!==1000;
  graph('profile',1000,bounded?cap:Math.ceil(p.z/10)*10,[{p:xz,area:.085,color:B,mark:pts,line:2.6}],{
    cap:bounded?cap:undefined,tall:192,caption:bounded?'LIMIT '+cap+' m':''});
  graph('force',p.t,1200,[{p:thrust,line:1.55,color:A,area:.12}],{tall:122});
}
function study(){
  const trials=cases[cap],p=trials[chosen-1],best=trials[0];
  for(const b of $('cases').children)b.setAttribute('aria-pressed',+b.dataset.h===cap);
  $('pick').replaceChildren();
  trials.forEach((v,j)=>{
    const n=j+1,btn=el('button',{onclick:()=>{chosen=n;study()}});
    btn.setAttribute('aria-pressed',chosen===n);
    btn.innerHTML='<div class="row"><strong>'+n+(j?' hops':' hop')+'</strong><b>'+fmt(v.kg,3)+' kg</b></div><div class="bar"><i style="width:'+100*v.kg/37.5+'%"></i></div><div class="row mini"><span>'+fmt(1000/n,n===3?1:0)+' m each</span><span>'+(j?'+'+fmt(100*(v.kg/best.kg-1),1)+'% fuel':'Lowest burn')+'</span></div>';
    $('pick').append(btn);
  });
  set('peak',fmt(p.z,2)+' m');set('time',fmt(p.t,1)+' s');set('reserve',fmt(37.5-p.kg,2)+' kg');
  const hold=p.rows.filter(v=>Math.abs(v[2]-cap)<.1&&v[3]>300&&v[3]<550);
  set('phaseText',chosen===1&&hold.length>3?'Near the ceiling, the engine supplies about '+fmt(hold.reduce((a,v)=>a+v[3],0)/hold.length,0)+' N to support the vehicle while it keeps moving forward.':'The vehicle brakes to zero horizontal speed before each touchdown. Airborne time excludes the 2.4 s settling period at each stop.');
  if(chosen===1&&hold.length<=3)set('phaseText','Most of the flight is unpowered. The vehicle builds speed early and brakes near touchdown.');
  set('comparison',chosen===1?'Two equal hops cost '+fmt(trials[1].kg-best.kg)+' kg more, a '+fmt(100*(trials[1].kg/best.kg-1),1)+'% increase.':'This route uses '+fmt(p.kg-best.kg)+' kg more and takes '+fmt(p.t-best.t,1)+' s longer in the air than one flight.');
  const delta=best.kg-cases[1000][0].kg;
  $('costOfHeight').hidden=cap===1000;
  set('costOfHeight','Flying the full kilometre under the '+cap+' m ceiling costs an extra '+fmt(delta)+' kg ('+fmt(100*delta/cases[1000][0].kg,1)+'%) compared with the unrestricted single flight, which peaks at '+fmt(cases[1000][0].z,1)+' m.');
  const floor=11.753210624;
  set('certificate',best.kg<floor?'Even allowing unequal spacing, any multi-hop split with legs of at least 25 m needs at least 11.753 kg under these flat-ground assumptions. The single flight clears that bound by '+fmt(floor-best.kg,3)+' kg.':'One flight wins among these four equal-spacing trials. At this low ceiling the analytical bound alone does not settle every possible unequal split.');
  studyGraphs();
}
$('export').onclick=()=>{
  const p=cases[cap][chosen-1];
  download('MoonFall-'+(cap===1000?'free':cap+'m')+'-'+chosen+'hop.csv',
    ['airborne_s,x_m,z_m,thrust_N,pitch_torque_Nm,body_pitch_deg,mass_kg,leg',...p.rows.map(r=>r.join(','))].join('\r\n'));
};
function crater(){
  const depth=+$('depth').value,limit=100-depth;
  set('depthNum',depth+' m');
  const one=[],three=[],ground=[],ceiling=[];
  const arc=(x,d,h)=>4*h*x/d*(1-x/d);
  for(let x=0;x<=1000;x+=2){
    const floor=-depth*Math.max(0,1-Math.abs(x-500)/250);
    ground.push([x,floor]);ceiling.push([x,floor+100]);
    one.push([x,arc(x,1000,limit)]);
    three.push([x,x<250?arc(x,250,62.5):x>750?arc(x-750,250,62.5):arc(x-250,500,limit)]);
  }
  graph('crater',1000,110,[{p:ground,color:G,area:.28},{p:ceiling,color:C,dash:'6 5',line:1.7},
    {p:one,color:A,line:2.3},{p:three,color:B,line:2.4,mark:[[250,0],[750,0]]}],{ymin:-100,tall:228});
  const dv=(d,h)=>Math.sqrt(1.62*(d*d/(2*h)+8*h));
  const burn=v=>-250*Math.expm1(-v/(220*9.80665));
  const v1=dv(1000,limit),v3=dv(500,limit)+2*dv(250,62.5);
  set('oneV',fmt(v1,1)+' m/s');set('threeV',fmt(v3,1)+' m/s');
  set('oneFuel',fmt(burn(v1))+' kg');set('threeFuel',fmt(burn(v3))+' kg');
  set('craterText','The centre allows just '+limit+' m above the rim. '+(v1<v3?'One arc saves ':'Three arcs save ')+fmt(Math.abs(burn(v1)-burn(v3)))+' kg. '+(v1>v3?'Rim stops confine the shallow, high-speed crossing to the central 500 m.':'Here the shorter crossing cannot repay the extra braking and launches.'));
}
$('depth').oninput=crater;
let last=null,worker=null,token=0;
function budget(){
  const sensor=$('mode').value==='sensor';
  $('riseLabel').hidden=$('H').disabled=sensor;$('imager').hidden=!sensor;
  for(const el of $('imager').querySelectorAll('input'))el.disabled=!sensor;
  const optics={heightMode:'sensor',gsd:+$('gsd').value,pix:+$('pix').value,fov:+$('fov').value,margin:+$('margin').value};
  const cam=cameraHeight(optics),h=sensor?maxRise(optics,.57):+$('H').value;
  set('budget',sensor?'Camera ≤ '+fmt(cam)+' m AGL · '+(h>0?'Rise ≤ '+fmt(h,3)+' m':'No height available'):'');
  set('budgetNote',sensor?'Assumes a stabilized downward camera over level ground. The rise budget reserves 0.57 m for vehicle height plus your margin. Use the same axis for pixels and field of view.':'Enter a vertical rise budget after accounting for camera position and your margin.');
  return h;
}
function clear(){
  token++;
  if(worker){worker.terminate();worker=null}

  $('answer').hidden=true;$('run').disabled=false;
  set('solveState','');budget();last=null;
}
$('settings').oninput=clear;$('mode').onchange=clear;
$('gsdDemo').onclick=()=>{
  $('mode').value='sensor';$('gsd').value=10;$('pix').value=1080;$('fov').value=66;$('margin').value=2;clear();run();
};
function showRoute(r){
  if(!last||!r)return;
  const {D,H}=last;
  last.chosen=r;
  const d=D/r.n;
  const marks=Array.from({length:r.n+1},(_,i)=>[i*d,0]);
  const p=r.steps.flatMap((leg,i)=>leg.profile.map(([x,z])=>[x+i*d,z]));
  const high=Math.min(H,Math.ceil(r.peak*1.25));
  graph('route',D,high,[{p,color:B,line:2.2,area:.08,mark:marks}],{cap:H,tall:158,caption:high>=H?'LIMIT '+fmt(H,1)+' m':''});
  set('routeLabel',r.n+' × '+fmt(d,1)+' m · '+fmt(r.kg,3)+' kg');
  set('stops','Land at '+marks.slice(1).map(a=>String(+fmt(a[0],1))).join(', ')+' m from launch.');
  set('leginfo','Peaks in m · '+r.steps.map(v=>fmt(v.z,1)).join(' / '));
  for(const tr of $('results').children)tr.classList.toggle('chosen',+tr.dataset.n===r.n);
}
function answers(D,H,results){
  const valid=results.filter(v=>!v.issue).sort((a,b)=>a.kg-b.kg),natural=valid.find(v=>v.free),best=valid[0];
  last={D,H,results,chosen:best};
  const text=(title,v,highlight)=>'<div class="'+(highlight?'winner':'')+'"><strong>'+title+'</strong><b>'+(v?v.n+(v.n===1?' hop':' hops'):'No plan found')+'</b><span>'+(v?fmt(v.kg,2)+' kg · '+fmt(v.time,1)+' s · peak '+fmt(v.peak,1)+' m':'Try a higher cap or shorter range.')+'</span></div>';
  $('summary').innerHTML=text('Natural arcs',natural,false)+text('Height-constrained arcs',best,true);
  $('results').replaceChildren();
  for(const v of results){
    const tr=el('tr');tr.dataset.n=v.n;
    const cell=el('td');
    if(!v.issue)cell.append(el('button',{className:'link',textContent:'Show '+v.n,onclick:()=>showRoute(v)}));
    else cell.textContent=v.n;
    tr.append(cell);
    for(const s of [fmt(D/v.n,1),v.issue?'—':fmt(v.peak,2),v.issue?'—':fmt(v.kg,3),v.issue?'—':fmt(v.time,1),v.issue?(v.issue+' · H'+v.at):(v.free?'Natural':'Adjusted')])tr.append(el('td',{textContent:s}));
    $('results').append(tr);
  }
  $('answer').hidden=false;
  $('route').style.display=best?'block':'none';$('routeLabel').parentElement.hidden=$('downloadLegs').hidden=!best;
  set('stops',best?'':'No complete candidate verified. This search does not rule out unequal or powered routes.');
  set('leginfo','');
  set('solveState',results.length+' counts tested · '+fmt(H,2)+' m budget');
  $('run').disabled=false;showRoute(best);
}
function run(){
  if(!$('settings').reportValidity())return;
  clear();
  const D=+$('D').value,H=budget(),id=token;
  if(H<1){set('solveState','Choose at least 1 m of rise.');return}
  $('run').disabled=true;set('solveState','Solving…');
  const fallback=()=>{
    if(id!==token)return;
    if(worker){worker.terminate();worker=null}

    setTimeout(()=>{
      if(id!==token)return;
      try{answers(D,H,sweep(D,H))}catch(e){set('solveState','This run failed. Change a parameter and retry.');$('run').disabled=false}
    },30);
  };
  try{
    worker=new Worker(new URL('./analysis-worker.js',import.meta.url),{type:'module'});
    worker.onerror=fallback;
    worker.onmessage=e=>{
      if(id!==token)return;
      if(e.data.results){
        worker.terminate();worker=null;
        answers(D,H,e.data.results);
      }else set('solveState','Checked '+e.data.n+' of '+e.data.max+' counts');
    };
    worker.postMessage({D,H});
  }catch{fallback()}
}
$('settings').onsubmit=e=>{e.preventDefault();run()};
$('downloadLegs').onclick=()=>{
  const r=last.chosen;
  download('MoonFall-two-burn.csv',['leg,start_m,end_m,initial_kg,burn_kg,rise_m,boost_s,coast_s,brake_s,airborne_s',...r.steps.map((v,i)=>[i+1,i*last.D/r.n,(i+1)*last.D/r.n,250-r.steps.slice(0,i).reduce((a,p)=>a+p.kg,0),v.kg,v.z,v.t1,v.t2-v.t1,v.time-v.t2,v.time].map(x=>+fmt(x,6)).join(','))].join('\r\n'));
};
let queued;
window.addEventListener('resize',()=>{cancelAnimationFrame(queued);queued=requestAnimationFrame(()=>{if(!$('profiles').hidden)studyGraphs();crater();if(last?.chosen)showRoute(last.chosen)})});
loadStudy().catch(()=>set('case-loading','Could not load the 1 km cases. Reload to try again. The calculator below works independently.'));
crater();run();
