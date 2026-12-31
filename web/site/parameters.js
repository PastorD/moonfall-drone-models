// One set of engine, mass and attitude inputs for the optimizer, simulation
// and worker. Field columns are key, label, unit, bounds, slider step/power, help.
export const craft=Object.freeze({
  M:250,F:1200,p:15,I:220,Q:20,J:60,mode0:'fixed',mode1:'fixed',pitch0:0,pitch1:0
});
export const vehicleFields=[
  ['F','Max thrust','N',50,5000,5,1.45,'Maximum combined thrust along body +Z'],
  ['M','Wet mass','kg',20,1000,1,1.45,'Vehicle mass including all propellant at the start of the hop'],
  ['p','Propellant fraction','%',0,80,.1,1,'Usable propellant as a percentage of wet mass'],
  ['I','Specific impulse','s',80,450,1,1,'Vacuum specific impulse, in seconds'],
  ['Q','Max torque','N·m',0,200,.1,2,'Symmetric torque limit, also available while coasting'],
  ['J','Pitch inertia','kg·m²',1,500,1,1.8,'Moment of inertia around the pitch axis']
];
export const defaults=Object.freeze({...craft,sink:.35,heightMode:'none',H:80,gsd:10,pix:1080,fov:66,margin:2});
export const otherFields=[
  ['sink','Touchdown speed','m/s',.05,.95],
  ['pitch0','Takeoff pitch','°',-85,85],['pitch1','Landing pitch','°',-85,85],
  ['H','Max rise','m',1,5000],['gsd','Target resolution','cm/px',.01,500],
  ['pix','Vertical pixels','px',10,100000],['fov','Vertical FOV','°',1,170],
  ['margin','Extra margin','m',0,Infinity]
];
const names={M:'mass',F:'thrust',p:'fuel',I:'isp',J:'inertia',Q:'torque',H:'rise'};
const queryKey=k=>names[k]??k;
export function readSettings(query){
  const cfg={...defaults};
  for(const [k,,,min,max] of [...vehicleFields,...otherFields]){
    const raw=query.get(queryKey(k));
    if(!raw?.trim())continue;
    const value=Number(raw);
    if(Number.isFinite(value)&&value>=min&&value<=max&&(k!=='pix'||Number.isInteger(value)))cfg[k]=value;
  }
  for(const i of [0,1]){
    const mode=query.get('mode'+i);
    if(['fixed','limit','free'].includes(mode))cfg['mode'+i]=mode;
    if(mode==='limit')cfg['pitch'+i]=Math.abs(cfg['pitch'+i]);
  }
  const height=query.get('heightMode');
  if(['rise','sensor'].includes(height))cfg.heightMode=height;
  return cfg;
}
export function writeSettings(query,cfg){
  for(const k of Object.keys(defaults)){
    const name=queryKey(k);
    if(cfg[k]==null||cfg[k]===defaults[k])query.delete(name);
    else query.set(name,cfg[k]);
  }
  return query;
}
export function configure(vehicle,cfg){
  vehicle.settings=Object.freeze({...defaults,...cfg});
  const {M,J}=vehicle.settings;
  vehicle.mass=M;
  // Preserve the model's roll, pitch and yaw inertia ratios.
  vehicle.inertia=[J,J,1.2*J];
  return vehicle;
}
export const settingsOf=vehicle=>vehicle.settings??defaults;
export const dryMass=vehicle=>vehicle.mass*(1-settingsOf(vehicle).p/100);
export const cameraHeight=cfg=>cfg.pix*cfg.gsd*.01/(2*Math.tan(cfg.fov*Math.PI/360));
export function maxRise(cfg,com){
  if(cfg.heightMode==='sensor')return cameraHeight(cfg)-cfg.margin-com;
  return cfg.heightMode==='rise'?cfg.H:Infinity;
}
export function solveInputs(vehicle,mass,sink){
  const cfg=settingsOf(vehicle);
  return {...cfg,M:mass,p:100*(mass-dryMass(vehicle))/mass,terminalVz:-sink,
    ceiling:maxRise(cfg,vehicle.com)};
}
