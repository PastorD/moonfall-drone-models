import {vehicleFields,otherFields,defaults,configure,cameraHeight,maxRise} from './parameters.js';

const $=id=>document.getElementById(id);
const show=(id,text)=>$(id).textContent=text;
const format=(v,n=2)=>Number.isFinite(v)?Number(v.toFixed(n)).toString():'—';

// The form edits a draft. Only a validated submission changes the plan,
// flight controller or worker, so dragging a slider never starts a solve.
export function flightSettings(vehicle,replan){
  const dialog=$('flight-settings'),form=$('craft-form');
  const field=k=>form.elements.namedItem(k);
  const sliders=new Map();
  function add(container,[k,title,unit,min,max,step,,help]){
    const wrap=document.createElement('div'),id='craft-'+k;
    wrap.className='cfg-field';
    const name=k==='I'?'Specific impulse (Isp)':title;
    wrap.innerHTML='<div class="cfg-entry"><label for="'+id+'">'+name+'</label>'+
      '<div class="cfg-value"><input type="number" id="'+id+'" name="'+k+'" required>'+
      '<span>'+unit+'</span></div></div>';
    $(container).append(wrap);
    const input=field(k);
    input.min=min;if(Number.isFinite(max))input.max=max;
    input.step=k==='pix'?'1':'any';
    input.setAttribute('aria-label',name+' in '+unit);
    if(min>=0)input.inputMode=k==='pix'?'numeric':'decimal';
    input.style.setProperty('--pad',14+7.3*unit.length+'px');
    if(k.startsWith('pitch')){
      const i=k.at(-1),row=document.createElement('div');
      row.className='pitch-row';
      row.innerHTML='<select name="mode'+i+'" aria-label="'+title+' constraint">'+
        '<option value="fixed">Fixed</option><option value="limit">± limit</option>'+
        '<option value="free">Free</option></select>';
      wrap.firstChild.append(row);row.append(input.parentNode);
    }
    if(!step)return;
    wrap.title=help+' ('+min+'–'+max+' '+unit+')';
    const slider=document.createElement('input');
    slider.type='range';slider.min=min;slider.max=max;slider.step=step;
    slider.setAttribute('aria-label',name+' slider');
    wrap.append(slider);sliders.set(k,slider);
    slider.oninput=()=>{input.value=slider.value};
    input.oninput=()=>{if(input.validity.valid)slider.value=input.value};
  }
  for(const key of ['M','p','F','I','Q','J']){
    add(['Q','J'].includes(key)?'cfg-attitude':'cfg-engine',vehicleFields.find(f=>f[0]===key));
  }
  for(const spec of otherFields){
    const k=spec[0];
    add(k.startsWith('pitch')?'cfg-ends':k==='sink'?'cfg-sink':k==='H'?'cfg-rise':'cfg-sensor',spec);
  }
  function values(){
    return Object.fromEntries(Object.keys(defaults).map(k=>{
      const el=field(k);
      return [k,el.type==='number'?el.valueAsNumber:el.value];
    }));
  }
  function preview(){
    const mode=field('heightMode').value;
    for(const [id,visible] of [['cfg-rise',mode==='rise'],['cfg-sensor',mode==='sensor']]){
      $(id).hidden=!visible;
      for(const el of $(id).querySelectorAll('input'))el.disabled=!visible;
    }
    for(const i of [0,1]){
      const rule=field('mode'+i).value,angle=field('pitch'+i);
      angle.min=rule==='limit'?0:-85;
      angle.disabled=rule==='free';
    }
    const a=values(),twr=a.F/(1.62*a.M),rise=maxRise(a,vehicle.com);
    show('cfg-tank',format(a.M*a.p/100)+' kg');
    show('cfg-dry',format(a.M*(1-a.p/100))+' kg');
    show('cfg-twr',format(twr)+' ×');
    show('cfg-alpha',format(a.Q/a.J*180/Math.PI)+' °/s²');
    show('height-budget',mode==='sensor'?
      'Camera ≤ '+format(cameraHeight(a))+' m above terrain. Rise ≤ '+format(rise)+' m after reserving '+
      vehicle.com+' m for the vehicle and '+format(a.margin)+' m margin. Assumes a stabilized downward camera.':
      mode==='rise'?'Limits peak rise above each takeoff. Terrain and fuel checks still apply.':'');
    const invalid=mode==='sensor'&&rise<=0;
    field('gsd').setCustomValidity(invalid?'Increase the sampling height or reduce the margin.':'');
    const warning=invalid?'No height left for flight. Increase cm/px or reduce the margin.':
      twr<1?'Thrust is below lunar weight. The vehicle cannot lift off.':
      !a.p?'The tank is empty. No powered flight is possible.':
      !a.Q?'Zero torque prevents automatic lateral hops.':
      a.mode1==='free'||Math.abs(a.pitch1)>=15?'A landing at 15° or more counts as a hard landing.':'';
    $('craft-warning').hidden=!warning;show('craft-warning',warning);
  }
  function populate(cfg){
    for(const k of Object.keys(defaults))field(k).value=cfg[k];
    for(const [k,slider] of sliders)slider.value=cfg[k];
    preview();
  }
  function summary(){
    const cfg=vehicle.settings;
    show('craft-summary',format(cfg.M)+' kg · '+format(cfg.I)+' s Isp');
    $('edit-flight').title=format(cfg.F)+' N · '+format(cfg.p)+'% propellant · '+format(cfg.Q)+' N·m';
  }
  form.oninput=e=>{
    if(e.target.name.startsWith('mode')){
      const pitch=field('pitch'+e.target.name.at(-1));
      if(e.target.value==='limit')pitch.value=Math.abs(pitch.valueAsNumber||0);
    }
    preview();
  };
  $('edit-flight').onclick=()=>{
    populate(vehicle.settings);dialog.showModal();$('flight-scroll').scrollTop=0;
  };
  $('cfg-defaults').onclick=()=>{populate(defaults);$('flight-scroll').scrollTop=0};
  $('cancel-flight').onclick=$('close-flight').onclick=()=>dialog.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const cfg=values();
    // Do not save an invalid draft from an inactive field.
    for(const k of Object.keys(defaults)){
      if(field(k).disabled)cfg[k]=defaults[k];
    }
    configure(vehicle,cfg);summary();dialog.close();replan();
  };
  summary();
}
