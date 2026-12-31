import {dryMass,settingsOf} from './parameters.js';
// MuJoCo alone advances the free joint. Positions in this module are ENU.
// The world offset moves the finite contact mesh, never the physical state.
const G=1.62, clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const axis=(q)=>[2*(q[4]*q[6]+q[3]*q[5]),2*(q[5]*q[6]-q[3]*q[4]),1-2*(q[4]**2+q[5]**2)];
const norm=v=>Math.hypot(...v);

export function createFlight(mj,xml,surface,vehicle) {
  const model=mj.MjModel.from_xml_string(xml),data=new mj.MjData(model),cache=new mj.MjData(model);
  const dt=model.opt.timestep;
  let mass,dry,exhaust,limit,torque,gain;
  const off=[0,0,0], q=data.qpos, v=data.qvel;
  let plan,mode,stage,used,history,handover,refError,samples,peak,airborne,touch,summary,t=0;
  let firstMove,throttle,command,wasBurning;
  function patch(x,y) {
    const ox=Math.round(x),oy=Math.round(y),oz=Math.round(surface.ground(ox,oy));
    q[0]+=off[0]-ox;q[1]+=off[1]-oy;q[2]+=off[2]-oz;
    off[0]=ox;off[1]=oy;off[2]=oz;
    const a=model.hfield_data;
    for(let j=0,k=0;j<97;j++)for(let i=0;i<97;i++) {
      const h=surface.ground(ox+(i-48)*.125,oy+(j-48)*.125);
      a[k++]=clamp(.5+(h-oz)/32,0,1);
    }
  }
  function reset(next=null) {
    // Apply the same inputs to the native model, feedback controller and fuel
    // integrator. Between legs only the wet mass and initial pose change.
    const cfg=settingsOf(vehicle);
    dry=dryMass(vehicle);exhaust=9.80665*cfg.I;limit=cfg.F;torque=cfg.Q;
    gain=cfg.J/60;
    model.actuator_ctrlrange.set([0,limit,-torque,torque,-torque,torque,-torque,torque]);
    model.body_inertia.set(vehicle.inertia,3);
    model.cam_fovy[0]=cfg.heightMode==='sensor'?cfg.fov:66;
    mass=next?.M??vehicle.mass;
    mj.mj_resetData(model,data);model.body_mass[1]=mass;mj.mj_setConst(model,cache);
    off.fill(0);
    if(next){
      q[0]=next.x0;q[1]=next.y0;q[2]=next.z0+vehicle.com;
      const half=next.start.theta*Math.PI/360;
      q.set([Math.cos(half),-next.v*Math.sin(half),next.u*Math.sin(half),0],3);
    }
    patch(q[0],q[1]);mj.mj_forward(model,data);
    t=0;plan=next;stage='ready';mode='auto';used=0;throttle=0;
    history=[];refError=samples=peak=0;summary=touch=handover=null;
    airborne=firstMove=wasBurning=false;
    command=[0,0,0];record();
  }
  function start(how) {
    if(stage!=='ready'||(how==='auto'&&!plan))return false;
    stage='flying';mode=how;throttle=how==='manual'?limit:0;
    if(mode==='manual')handover=0;
    return true;
  }
  function takeOver(){
    if(stage!=='flying'||mode!=='auto')return false;
    mode='manual';handover=t;
    return true;
  }
  function state(){
    const x=q[0]+off[0],y=q[1]+off[1],z=q[2]+off[2],n=axis(q);
    return {x,y,z,agl:z-vehicle.com-surface.contact(x,y),vx:v[0],vy:v[1],vz:v[2],
      q:[q[3],q[4],q[5],q[6]],tilt:Math.acos(clamp(n[2],-1,1))*180/Math.PI,
      t,stage,mode,used,throttle,prop:Math.max(0,mass-dry-used),command,summary,plan,handover,peak};
  }
  function record(){
    const s=state(),p=plan&&plan.state(t);
    if(p){refError+=(s.x-plan.x0-p.x*plan.u)**2+(s.y-plan.y0-p.x*plan.v)**2+(s.z-vehicle.com-plan.z0-p.z)**2;samples++}
    history.push([t,s.x,s.y,s.z-vehicle.com,s.vx,s.vy,s.vz,used,throttle,...command,mode,p?.x,p?.z]);
  }
  function complete(why) {
    const s=state(),impact=touch||s;
    const miss=plan?Math.hypot(s.x-plan.east,s.y-plan.north):null;
    const settled=norm([s.vx,s.vy,s.vz])<.16&&norm(v.slice(3,6))<.32;
    const soft=!!touch && Math.abs(impact.vz)<1 && Math.hypot(impact.vx,impact.vy)<.65 &&
      impact.tilt<15 && s.tilt<24 && settled;
    const success=!why && soft && (miss===null||miss<=2);
    summary={why:why||(!soft?'Hard landing':!success?'Off target':'Soft landing'),success,settled,soft,miss,
      used,reference:plan?.mp,delta:plan?used-plan.mp:null,percent:plan?100*(used/plan.mp-1):null,
      time:impact.t,rmse:plan?Math.sqrt(refError/Math.max(1,samples)):null,
      speed:impact.vz,lateral:Math.hypot(impact.vx,impact.vy),peak,mode,handover,
      impactTilt:impact.tilt,impactX:impact.x,impactY:impact.y};
    stage='done';throttle=0;data.ctrl.fill(0);record();
  }
  // Rotation-vector error of current^-1 * target. Feedback torque is
  // resolved in body axes. The actuator norm is limited in every mode.
  function steer(roll,pitch,rateA,rateB,feedA,feedB,kp,kd) {
    if(!torque)return [0,0,0];
    kp*=gain;kd*=gain;
    const a=Math.hypot(roll,pitch),f=a>1e-8?Math.sin(a/2)/a:.5;
    const W=Math.cos(a/2),X=roll*f,Y=pitch*f,w=q[3],x=q[4],y=q[5],z=q[6];
    const s=w*W+x*X+y*Y>=0?2:-2;
    const moments=[feedA+kp*s*(w*X-x*W+z*Y)+kd*(rateA-v[3]),
                   feedB+kp*s*(w*Y-y*W-z*X)+kd*(rateB-v[4]),
                   -kp*s*(z*W+x*Y-y*X)-kd*v[5]];
    const k=torque/Math.max(torque,norm(moments));
    return moments.map(h=>h*k);
  }
  function auto(s) {
    const p=plan,r=p.state(t),r1=p.state(t+dt),rad=Math.PI/180;
    // Exact overlap with the two bang intervals, including substep switches.
    const burn=(clamp(p.t1-t,0,dt)+clamp(Math.min(t+dt,p.dur)-Math.max(t,p.t2),0,dt))/dt;
    const ff=vehicle.inertia[1]*(r1.omega-r.omega)*rad/dt;
    const along=(s.x-p.x0)*p.u+(s.y-p.y0)*p.v, speed=s.vx*p.u+s.vy*p.v;
    const err=r.x-along,errV=r.vx-speed;
    const corr=clamp(.005*err+.036*errV,-.085,.085)*Math.min(1,Math.max(0,(p.dur-t)/2));
    const a=r.theta*rad+corr,w=r.omega*rad;
    command=steer(-p.v*a,p.u*a,-p.v*w,p.u*w,-p.v*ff,p.u*ff,420,245);
    let F=limit*burn;
    if(t>=p.t2-.005&&t<p.dur) {
      const dz=p.z0+r.z+vehicle.com-s.z;
      const vz=r.vz-s.vz;
      F+=clamp((mass-used)*(.25*dz+.94*vz),-limit/15,limit/15);
    }
    // A missed contact after the planned endpoint is a controlled descent.
    if(t>=p.dur) F=(mass-used)*(G+2.6*(p.terminalVz-s.vz));
    throttle=clamp(F,0,limit);
  }
  function manual(s,input){
    if(input.power!=null)throttle=limit*input.power;
    if(input.hover)throttle=(mass-used)*G/Math.max(.4,axis(q)[2]);
    if(input.cut)throttle=0;
    if(input.full)throttle=limit;
    throttle=clamp(throttle+(input.trim||0)*dt*limit*(610/1200),0,limit);
    const x=input.east||0,y=input.north||0,tilt=.91/Math.max(1,Math.hypot(x,y));
    command=steer(-y*tilt,x*tilt,0,0,0,0,255,194);
  }
  function step(input={}) {
    if(stage!=='flying'&&stage!=='settling')return;
    const s=state();
    if((s.agl<12||q[2]<16)&&(Math.abs(q[0])>3||Math.abs(q[1])>3))patch(s.x,s.y);
    if(stage==='settling'){throttle=0;command=[0,0,0]}
    else if(mode==='auto')auto(s);
    else manual(s,input);
    throttle=Math.min(throttle,Math.max(0,mass-dry-used)*exhaust/dt);
    data.ctrl.set([throttle,...command]);
    const dm=dt*throttle/exhaust;
    model.body_mass[1]=mass-used-dm/2;
    // Refresh MuJoCo’s mass-dependent constants on a separate MjData,
    // preserving the integrated free joint even at a burn switch.
    if(dm>0||wasBurning)mj.mj_setConst(model,cache);
    wasBurning=dm>0;
    mj.mj_step(model,data);
    used+=dm;t+=dt;
    model.body_mass[1]=mass-used;
    if(s.agl>.02||s.vz>.07)firstMove=true;
    if(firstMove && !data.ncon)airborne=true;
    peak=Math.max(peak,s.z-vehicle.com-(plan?.z0??0));
    if(stage==='flying' && airborne && data.ncon>0) {
      touch=s;stage='settling';record();
    }
    if(Math.round(t/dt)%12===0&&stage==='flying')record();
    if(stage==='settling' && t-touch.t>=2.4)complete();
    else if(t>Math.max(210,(plan?.dur??0)+8))complete('Flight time limit');
    else if(!surface.inside(s.x,s.y,20))complete('Outside survey area');
    else if(t>3 && !firstMove)complete('No liftoff');
  }
  reset();
  return {model,data,dt,reset,start,takeOver,step,state,get history(){return history},
    destroy(){cache.delete();data.delete();model.delete()}};
}
