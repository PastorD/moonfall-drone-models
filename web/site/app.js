const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const requested=query.get('view');
const page=['mujoco','optimizer','analysis','docs'].includes(requested)?requested:'explore';
document.querySelector('[data-view="'+page+'"]').setAttribute('aria-current','page');
if(['optimizer','analysis','docs'].includes(page)){
  $('lab').hidden=true;
  $(page).hidden=false;
  if(page==='optimizer') $('optimizer').src='optimizer.html?v=@REVISION@&distance='+encodeURIComponent(query.get('distance')||'');
  if(page==='analysis') $('analysis').src='analysis.html?v=@REVISION@';
  document.title='Lunar Hoper · '+{docs:'README',optimizer:'Hop optimizer',analysis:'Multi-hop efficiency'}[page];
}else {
  const sim=page==='mujoco';
  document.body.classList.toggle('flight',sim);
  if(sim)document.title='Lunar Hoper · MuJoCo flight';
  init(sim).catch(e=>{console.error(e);$('loading').hidden=false;$('loading').textContent='Could not load the simulation. '+e.message+' · Serve this folder over HTTP.'});
}

async function init(sim){
  const read=async n=>{const r=await fetch(n);if(!r.ok)throw Error(n+' HTTP '+r.status);return r.json()};
  const [{viewport,loadDrone},vehicle,tab]=await Promise.all([import('./view.js'),read('vehicle.json'),sim?import('./sim.js'):import('./explore.js')]);
  const view=viewport(sim);
  $('fullscreen').onclick=async()=>{
    if(!document.fullscreenElement && $('viewport').requestFullscreen)await $('viewport').requestFullscreen();
    else if(document.fullscreenElement)await document.exitFullscreen();
    else $('viewport').classList.toggle('expanded');
    view.dirty();
  };
  const drone=await loadDrone(view,vehicle,sim);
  await tab.mount(view,drone,vehicle);
  $('loading').hidden=true;
}
