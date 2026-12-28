/* Point-mass shooting in x,z. Length D, time sqrt(D/g), velocity sqrt(g D).
   k = initial lunar T/W, eps = sqrt(g D)/effective exhaust speed.
   r = cumulative full-throttle time. m/m0 = 1 - k eps r.
   Pitch is positive towards +x. Only the body +Z actuator produces thrust. */
const G=1.62, G0=9.80665, RESERVE=.001, RAD=180/Math.PI;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const nodes=[.09501250983763744,.2816035507792589,.4580167776572274,.6178762444026438,.755404408355003,.8656312023878318,.9445750230732326,.9894009349916499];
const weights=[.1894506104550685,.1826034150449236,.16915651939500254,.14959598881657673,.12462897125553387,.09515851168249279,.06225352393864789,.027152459411754095];
const GL=nodes.flatMap((n,i)=>[-1,1].map(sign=>[(1+sign*n)/2,weights[i]/2]));
function makeArc(k,e,y){
  const [ka,kb,c,h,f]=y,a=ka/k,b=kb/k,d=a+c/2,T=a+c+b;
  const co=Math.cos(f),si=Math.sin(f);
  function capcos(r){return RESERVE+(1-RESERVE)*(1/k-e*r)}
  function raw(t){return Math.atan2(d-t,h)-f}
  function limit(r){return Math.acos(clamp(capcos(r),-1,1))}
  function theta(t,r){const m=limit(r);return clamp(raw(t),-m,m)}
  function limited(t,off){return Math.cos(raw(t))<capcos(t-off)}
  // Split at the exact entry or exit of the full-thrust tilt limit.
  function cut(l,u,off){
    const left=limited(l,off);
    if(left===limited(u,off))return left?u:l;
    for(let i=0;i<40;i++){
      let mid=(l+u)/2;
      if(limited(mid,off)===left)l=mid;else u=mid;
    }
    return (l+u)/2;
  }
  const lcut=cut(0,a,0),rcut=cut(a+c,T,c);
  const spans=[];
  function split(l,u,m,off){
    if(m>l+1e-15)spans.push([l,m,off,limited(.5*(l+m),off)]);
    if(u>m+1e-15)spans.push([m,u,off,limited(.5*(m+u),off)]);
  }
  split(0,a,lcut,0);split(a+c,T,rcut,c);
  // Integrate zeroth and first thrust-acceleration moments. Gravity is exact.
  function moments(end) {
    let vx=0,vz=0,x=0,z=0;
    for(const [l,u,off,edge] of spans){
      if(l>=end)break;
      const len=Math.min(end,u)-l;
      // On the tilt boundary substitute sqrt(1-cos(limit)) to remove the
      // square-root endpoint as k tends to 1.
      const w0=Math.sqrt(Math.max(0,(1-RESERVE)*(1-1/k+e*(l-off))));
      const w1=Math.sqrt(w0*w0+(1-RESERVE)*e*len);
      for(const [v,w] of GL){
        const u0=edge?(2*w0+(w1-w0)*v)/(w1+w0):1;
        const t=l+len*v*u0;
        const jac=edge?2*(w0+(w1-w0)*v)/(w1+w0):1;
        const den=1/k-e*(t-off);
        let nx,nz;
        if(edge){nz=RESERVE+(1-RESERVE)*den;nx=(raw(t)>0?1:-1)*Math.sqrt(Math.max(0,1-nz*nz))}
        else {const r=d-t,inv=1/Math.sqrt(r*r+h*h);nx=(r*co-h*si)*inv;nz=(r*si+h*co)*inv}
        const gain=w*len*jac/den,ax=gain*nx,az=gain*nz;
        vx+=ax;vz+=az;x+=(end-t)*ax;z+=(end-t)*az;
      }
    }
    return {vx,vz:vz-end,x,z:z-.5*end*end};
  }
  const full=moments(T),lift=moments(a);
  const H=co*lift.vx+si*(lift.vz-c/2)-h*co;
  return {a,b,c,h,f,d,T,k,e,co,si,theta,limit,raw,spans,moments,full,lift,
    R:[full.vx,full.vz,full.x-1,full.z,H]};
}
function linearSolve(A,b){
  const n=b.length,M=A.map((row,i)=>[...row,b[i]]);
  for(let j=0;j<n;j++){
    let l=j;for(let i=j+1;i<n;i++)if(Math.abs(M[i][j])>Math.abs(M[l][j]))l=i;
    if(!(Math.abs(M[l][j])>1e-14))return null;
    [M[l],M[j]]=[M[j],M[l]];
    let div=M[j][j];for(let p=j;p<=n;p++)M[j][p]/=div;
    for(let i=0;i<n;i++)if(i!==j){
      const f=M[i][j];for(let p=j;p<=n;p++)M[i][p]-=f*M[j][p];
    }
  }
  return M.map(row=>row[n]);
}
function shoot(k,e,initial){
  let y=initial.slice();
  const admissible=([x,b,c,h,f])=>x>0&&b>0&&c>0&&h>0&&Math.abs(f)<1.35&&e*(x+b)<.95;
  const error=r=>r.reduce((s,v)=>s+v*v,0);
  if(!admissible(y))return null;
  for(let step=0;step<35;step++){
    const arc=makeArc(k,e,y),r=arc.R,err=error(r);
    if(err<1e-23){
      if(Math.atan2(arc.c/2,arc.h)+Math.abs(arc.f)>arc.limit(arc.a)+1e-9)return null;
      if(arc.lift.z<=0||arc.lift.vz<=0||arc.lift.vz>=arc.c)return null;
      return {...arc,y,step};
    }
    const A=r.map(()=>[]);
    for(let j=0;j<5;j++){
      const dx=2e-6*Math.max(.1,Math.abs(y[j])),l=y.slice(),u=y.slice();
      l[j]-=dx;u[j]+=dx;
      const left=makeArc(k,e,l).R,right=makeArc(k,e,u).R;
      for(let i=0;i<5;i++)A[i][j]=(right[i]-left[i])/(2*dx);
    }
    const dy=linearSolve(A,r.map(v=>-v));if(!dy)return null;
    let accepted=false;
    for(let stepSize=1;stepSize>=1/1024;stepSize*=.5){
      const next=y.map((v,i)=>v+stepSize*dy[i]);
      if(admissible(next)&&error(makeArc(k,e,next).R)<err){y=next;accepted=true;break}
    }
    if(!accepted)return null;
  }
  return null;
}
function solveArc(k,e){
  let seed=[1+.4/k,1+.4/k,Math.max(.12,1.416-1.5/k),.74,.015];
  let s=shoot(k,e,seed);
  if(s)return s;
  // Continue from a more powerful vehicle when close to the hover threshold.
  let kk=2.0;
  s=shoot(kk,e,[1.2,1.12,.68,.75,.01]);
  if(!s||k>=kk)return null;
  for(let i=0;i<48&&kk>k;i++){
    let next=Math.max(k,kk-.34*(kk-1)-.085*e);
    let temp=shoot(next,e,s.y);
    if(!temp){next=(next+kk)*.5;temp=shoot(next,e,s.y)}
    if(!temp)return null;
    s=temp;kk=next;
  }
  return kk===k?s:null;
}
function solve(P){
  const {D,F,M,I,p}=P,ce=G0*I,k=F/(M*G),vs=Math.sqrt(G*D),ts=vs/G,e=vs/ce;
  const prop=M*p/100,dry=M-prop,ideal=-M*Math.expm1(-2*e);
  const base={...P,ce,k,vs,ts,e,prop,dry,ideal};
  if(k<1-1e-12)return {...base,issue:'lift'};
  const A=solveArc(Math.max(1,k),e);
  if(!A)return {...base,issue:'solver'};
  const {a,b,c,T,h,f,lift,full}=A,burn=a+b,mp=M*e*k*burn;
  const dur=T*ts,t1=a*ts,t2=(a+c)*ts,apex=(a+lift.vz)*ts;
  const spent=mp/prop,margin=prop-mp,ok=margin>=-1e-9;
  const dv=-ce*Math.log1p(-mp/M);
  function state(t){
    t=clamp(t,0,dur);
    const s=t/ts, r=clamp(s,0,a)+clamp(s-a-c,0,b);
    const ph=t>=dur?3:t>=t2?2:t>=t1?1:0;
    const v=A.moments(s),ang=A.theta(s,r);
    const thrust=ph===0||ph===2?F:0;
    return {t,ph,x:D*v.x,z:D*v.z,vx:vs*v.vx,vz:vs*v.vz,
      theta:ang*RAD,m:M*(1-k*e*r),used:M*k*e*r,thrust,
      fx:thrust*Math.sin(ang),fz:thrust*Math.cos(ang)};
  }
  const maxZ=state(apex).z,errX=D*Math.hypot(full.x-1,full.z),errV=vs*Math.hypot(full.vx,full.vz);
  const capped=A.spans.filter(r=>r[3]).map(([l,u])=>[l*ts,u*ts]);
  return {...base,ok,A,state,dur,t1,t2,apex,maxZ,dv,mp,margin,spent,errX,errV,capped};
}
/* Independent lower bound. For fixed full-throttle-equivalent duration B
   and coast slack C (including partial throttle), the time t of impulse dr
   must lie in [r,r+C]. For q(t) affine, max q·n over an allowed cone is
   convex in t. Its maximum occurs at one of these two endpoints.
   Apply this to x(T)+f z(T) and terminal velocity. Bound the integral in r
   from above using secants and widened cones, then cover C by intervals. */
function exclude(S,relativeGap,N){
  const {A,k,e}=S,scale=1-relativeGap;
  const B=(A.a+A.b)*scale,a=A.a*scale, f=Math.tan(A.f);
  const maxC=-Math.log1p(-k*e*B)/e-B;
  const cc=r=>RESERVE+(1-RESERVE)*(1/k-e*r);
  function tab(n){
    let rows=[];
    for(let m=0;m<2;m++){
      let l=m?a:0,u=m?B:a,step=(u-l)/n;
      for(let i=0;i<n;i++){
        const r=l+step*i,s=i===n-1?u:l+step*(i+1);
        let w=1/(1/k-e*r),v=1/(1/k-e*s),cos=cc(s),sin=Math.sqrt(1-cos*cos);
        rows.push([a-r,a-s,cos,sin,step*(2*w+v)/6,step*(w+2*v)/6]);
      }
    }
    return rows;
  }
  const rows=tab(N);
  // For fixed h the bound is convex in C. Its endpoint maximum bounds
  // the entire interval. The choice of h can only affect tightness.
  function bound(C,h){
    let val=-(h+(a-B/2)*f)*(B+C);
    const K=C/2,X=-h*f;
    for(let i=0;i<rows.length;i++){
      const row=rows[i],co=row[2],si=row[3];
      for(let j=0;j<2;j++){
        const dn=row[j]+K,dp=row[j]-K;
        const x=Math.abs(dn+X),z=h+dn*f,u=Math.abs(dp+X),v=h+dp*f;
        const y1=z*si>=x*co?Math.sqrt(x*x+z*z):x*si+z*co;
        const y2=v*si>=u*co?Math.sqrt(u*u+v*v):u*si+v*co;
        val+=row[j+4]*Math.max(0,y1,y2);
      }
    }
    return val;
  }
  const samples=[];
  for(let j=0;j<2;j++){
    let l=j?a:0,u=j?B:a;
    for(let i=0;i<32;i++){
      const r=l+(u-l)*(i+.5)/32,co=cc(r);
      samples.push([a-r,co,Math.sqrt(1-co*co),(u-l)/32/(1/k-e*r)]);
    }
  }
  // A cheap derivative estimate picks a useful dual variable. It never
  // enters the final bound, which uses the full upper sum above.
  function pick(C){
    let low=0,high=20;
    for(let it=0;it<17;it++){
      let H=(low+high)/2,dH=-(B+C);
      for(let j=0;j<samples.length;j++){
        const s=samples[j],co=s[1],si=s[2];
        let best=0,grad=0;
        for(let sign=-1;sign<=1;sign+=2){
          let r=s[0]+sign*C/2,x=r-H*f,z=H+r*f;
          if(z*si>=Math.abs(x)*co){
            const v=Math.sqrt(x*x+z*z);
            if(v>best){best=v;grad=(z-f*x)/v}
          }else{
            const v=Math.abs(x)*si+z*co;
            if(v>best){best=v;grad=co-f*Math.sign(x)*si}
          }
        }
        dH+=s[3]*grad;
      }
      if(dH>0)high=H;else low=H;
    }
    return (low+high)/2;
  }
  let stack=[[0,maxC,0]],pieces=0,top=0;
  while(stack.length){
    const [l,u,depth]=stack.pop(),middle=(l+u)/2,H=pick(middle);
    let right=bound(u,H),left=bound(l,H);
    if(Math.max(left,right)<1-1e-9){pieces++;top=Math.max(top,left,right);continue}
    if(depth>15||pieces>120)return null;
    stack.push([l,middle,depth+1],[middle,u,depth+1]);
  }
  return {lower:scale*S.mp,pieces,gap:relativeGap,top,N};
}
function checkMinimum(S){
  if(S.issue)return null;
  const a=S.capped.length?[[.001,512],[.005,512],[.01,512]]:[[.0001,128],[.001,192],[.01,256]];
  for(const [tol,n] of a){
    const test=exclude(S,tol,n);
    if(test)return test;
  }
  return {lower:S.ideal,pieces:0,gap:1-S.ideal/S.mp};
}

/* Bounded rigid-body pitch. The quadratic pieces carry a constant torque.
   Control ordinates live at segment midpoints. Interpolation between
   adjacent ordinates enforces C1 continuity at every phase boundary. */
const INT6=[[.033765242898424,.085662246189585],[.169395306766868,.180380786524069],[.380690406958402,.233956967286346],[.619309593041598,.233956967286346],[.830604693233132,.180380786524069],[.966234757101576,.085662246189585]];
const magmax=xs=>xs.reduce((v,x)=>Math.max(v,Math.abs(x)),0);
function dot(x,y){let r=0;for(let j=0;j<x.length;j++)r+=x[j]*y[j];return r}
function row(n){return new Float64Array(n)}
/* Minimum-norm projection onto a set of linearized equalities and
   inequalities. The dual active set removes a wall when its multiplier
   reaches zero. Orthogonal projections keep the four rendezvous
   equations in every step. The input rows have unit length. */
function project(target,rows,activeGuess=[]){
  const n=target.length;
  let active=[0,1,2,3],flags=new Uint8Array(rows.length),x=target.slice();
  const vectors=[],duals=[],mult=[];
  function add(id){
    const r=rows[id],v=r.v,dir=v.slice(),y=row(active.length+1);
    y[active.length]=1;
    for(let i=0;i<vectors.length;i++){
      const t=dot(vectors[i],dir);
      for(let k=0;k<n;k++)dir[k]-=t*vectors[i][k];
      const prev=duals[i];for(let k=0;k<prev.length;k++)y[k]-=t*prev[k];
    }
    const norm=Math.sqrt(dot(dir,dir));
    if(norm<2e-10)return false;
    for(let k=0;k<n;k++)dir[k]/=norm;
    for(let k=0;k<y.length;k++)y[k]/=norm;
    const t=(dot(v,x)-r.b)/norm;
    for(let k=0;k<n;k++)x[k]-=t*dir[k];
    mult.push(0);
    for(let k=0;k<mult.length;k++)mult[k]+=t*y[k];
    vectors.push(dir);duals.push(y);flags[id]=1;active.push(id);
    return true;
  }
  function start(list){
    active=[];x=target.slice();mult.length=0;vectors.length=0;duals.length=0;flags.fill(0);
    for(const j of list)if(!add(j)&&j<4)return false;
    return true;
  }
  if(!start(active.concat(activeGuess.filter(j=>j>=4&&j<rows.length))))return null;
  for(let iter=0;iter<3*n+12;iter++){
    let bad=-1,value=-1e-13;
    for(let i=4;i<active.length;i++)if(mult[i]<value){bad=i;value=mult[i]}
    if(bad>=0){active.splice(bad,1);if(!start(active))return null;continue}
    let next=-1,worst=8e-15;
    for(let i=4;i<rows.length;i++)if(!flags[i]){
      const d=dot(rows[i].v,x)-rows[i].b;if(d>worst){worst=d;next=i}
    }
    if(next<0)return {x,active:active.slice(4)};
    let pending=0;
    for(let j=0;j<=n;j++){
      const v=rows[next].v;
      const proj=v.slice(),delta=row(active.length);
      for(let i=0;i<vectors.length;i++){
        const t=dot(vectors[i],proj);
        for(let k=0;k<n;k++)proj[k]-=t*vectors[i][k];
        const inv=duals[i];
        for(let k=0;k<inv.length;k++)delta[k]+=t*inv[k];
      }
      const den=dot(proj,proj);
      let length=den>1e-20?(dot(v,x)-rows[next].b)/den:Infinity,drop=-1;
      for(let i=4;i<active.length;i++)if(delta[i]>1e-11&&mult[i]/delta[i]<length){
        length=mult[i]/delta[i];drop=i
      }
      if(!Number.isFinite(length)||length>1e11)return null;
      if(drop===-1){if(!add(next))return null;break}
      pending+=Math.max(0,length);
      active.splice(drop,1);if(!start(active))return null;
      // Keep the fractional multiplier for the incoming constraint.
      const d=v.slice();
      for(let i=0;i<vectors.length;i++){
        const t=dot(vectors[i],d);
        for(let k=0;k<n;k++)d[k]-=t*vectors[i][k];
        for(let k=0;k<duals[i].length;k++)mult[k]-=pending*t*duals[i][k];
      }
      for(let i=0;i<n;i++)x[i]-=pending*d[i];
      if(j===n)return null;
    }
    if(pending>0)mult[mult.length-1]+=pending;
  }
  return null;
}
function meshProblem(B,N=16,K=8){
  const {k,e,ts,J,Q,lock0,lock1,pitch0,pitch1,lim0,lim1}=B;
  const alpha=Q*ts*ts/J, cap=r=>Math.acos(clamp(RESERVE+(1-RESERVE)*(1/k-e*r),-1,1));
  const n=2*N+K,phase=[],part=[],col=[];let size=3;
  const grid=i=>.25*(i/N)+.375*(1-Math.cos(Math.PI*i/N));
  for(let i=0;i<n;i++){
    const p=i<N?0:i<N+K?1:2,j=i<N?i:i-N-K;
    part.push(p===1?1/K:grid(j+1)-grid(j));phase.push(p);
    col.push((i===0&&lock0)||(i===n-1&&lock1)?-1:size++);
  }
  function pieces(y){
    const a=y[0]/k,b=y[1]/k,c=y[2],T=a+b+c,dt=[a,c,b];
    let t=0,rr=0;const parts=[];
    for(let i=0;i<n;i++){
      const p=phase[i],length=part[i]*dt[p],q=col[i]>=0?y[col[i]]:(i===0?pitch0:pitch1)/RAD;
      // At ignition the preceding coast has no mass loss. Use the
      // ignition mass for the first brake control point, so that its
      // shared boundary angle cannot exceed the lift cone.
      let lim=cap(rr+(i===0||i===N+K||p===1?0:length/2));
      if(lim0&&i===0)lim=Math.min(lim,Math.abs(pitch0)/RAD);
      if(lim1&&i===n-1)lim=Math.min(lim,Math.abs(pitch1)/RAD);
      const prev=parts[i-1];
      const seg={i,p,t,dt:length,r:rr,q,lim,L:q,R:q,inD:0,outD:0};
      if(i){
        const u=length/(prev.dt+length);
        seg.L=prev.R=u*prev.q+(1-u)*q;
        seg.inD=u;prev.outD=1-u;
      }
      parts.push(seg);t+=length;if(p!==1)rr+=length;
    }
    for(const v of parts){
      v.rate=2*(v.q-v.L)/v.dt;
      v.acc=2*(v.R-2*v.q+v.L)/(v.dt*v.dt);
    }
    return {parts,T,a,b,c};
  }
  function evalPlan(y,deriv=false,quad=INT6){
    const {parts,T,a,b,c}=pieces(y);
    // Vertical terminal conditions in nondimensional units.
    // ∫az = T + vf, so ∫(T/2-t) az = dz − T vf/2.
    const vf=(B.terminalVz??0)/B.vs, dz=(B.dz??0)/B.D;
    let vx=0,vz=-T-vf,xx=-1,zz=-dz+T*vf/2;
    // The full-thrust arcs stay in the lift cone. Vz increases over
    // both burns, so a valid internal maximum must be on the coast.
    // Normalize lengths by D, time by sqrt(D/g), gravity to 1.
    const capped=Number.isFinite(B.ceiling);
    let z1=-a*a/2,w1=-a;
    const Jz=deriv&&capped?row(size):null,Jw=deriv&&capped?row(size):null;
    const values=[0,0,0,0],Jm=deriv?[row(size),row(size),row(size),row(size)]:null;
    function add(z,i,j=-1,r=0,l=-1,s=0){
      values.push(z);
      if(deriv){
        const t=row(size);if(i>=0)t[i]=1;if(j>=0)t[j]=r;if(l>=0)t[l]=s;Jm.push(t)
      }
    }
    for(const v of parts){
      const {i,p,t,dt,r,q,L,R,inD,outD}=v;
      if(p!==1){
        for(let w=0;w<quad.length;w++){
          const f=quad[w][0],l=(1-f)**2,rr=f*f;
          const ang=q+(L-q)*l+(R-q)*rr;
          const scale=quad[w][1]*dt/(1/k-e*(r+f*dt)),rem=T/2-t-f*dt;
          const ax=scale*Math.sin(ang),az=scale*Math.cos(ang);
          vx+=ax;vz+=az;xx+=ax*rem;zz+=az*rem;
          if(capped&&p===0){w1+=az;z1+=az*(a-t-f*dt)}
          if(deriv)for(let m=-1;m<=1;m++){
            const j=col[i+m];if(!(j>=0))continue;
            const dq=m<0?inD*l:m>0?outD*rr:1-inD*l-outD*rr;
            if(capped&&p===0){Jz[j]-=dq*ax*(a-t-f*dt);Jw[j]-=dq*ax}
            Jm[0][j]+=dq*az;Jm[1][j]-=dq*ax;Jm[2][j]+=dq*az*rem;Jm[3][j]-=dq*ax*rem;
          }
        }
      }
      const z=2*(L-2*q+R),bound=alpha*dt*dt*(1-2e-7);
      for(const sign of [1,-1]){
        values.push(sign*z-bound);
        if(deriv){
          const d=row(size);
          if(col[i-1]>=0)d[col[i-1]]=2*sign*inD;
          if(col[i]>=0)d[col[i]]=-2*sign*(inD+outD);
          if(col[i+1]>=0)d[col[i+1]]=2*sign*outD;
          Jm.push(d);
        }
        if(col[i]>=0||i===n-1){
          values.push(sign*q-v.lim);
          if(deriv){const d=row(size);if(col[i]>=0)d[col[i]]=sign;Jm.push(d)}
        }
      }
    }
    values[0]=vx;values[1]=vz;values[2]=xx;values[3]=zz;
    add(y[0]+y[1]-.97/e,0,1,1);
    if(capped){
      values.push(z1+.5*w1*w1-B.ceiling/B.D);
      if(deriv)Jm.push(Jz.map((v,j)=>v+w1*Jw[j]));
    }
    if(deriv){
      for(let j=0;j<3;j++){
        const eps=2e-6*Math.max(.0005,Math.abs(y[j])),hi=y.slice(),lo=y.slice();
        hi[j]+=eps;lo[j]-=eps;
        const r=evalPlan(hi,false,quad).values,l=evalPlan(lo,false,quad).values;
        for(let i=0;i<values.length;i++)Jm[i][j]=(r[i]-l[i])/(2*eps);
      }
    }
    return {parts,T,a,b,c,values,Jm};
  }
  function guess(ref){
    const y=row(size),{a,b,c}=ref.A;
    y[0]=k*a;y[1]=k*b;y[2]=c;
    const parts=pieces(y).parts;
    for(const v of parts)if(col[v.i]>=0){
      y[col[v.i]]=ref.state((v.t+v.dt/2)*ts).theta/RAD;
    }
    return y;
  }
  return {n,size,N,K,phase,col,pieces,evalPlan,guess,alpha,cap};
}
function qpStep(prob,y,s,active,damp=1,polish=false){
  const {size,col}=prob,z=row(size),sc=row(size);
  sc[0]=Math.sqrt(y[0]/(1.6*damp));sc[1]=Math.sqrt(y[1]/(1.6*damp));
  sc[2]=Math.sqrt(Math.max(.1,y[2])/(1.4*damp));
  if(!polish){z[0]=-sc[0];z[1]=-sc[1]}
  for(const p of s.parts)if(col[p.i]>=0){
    const w=p.p===1?.0002:Math.max(.003,p.dt/(1/prob.k-prob.e*p.r));
    sc[col[p.i]]=1/Math.sqrt(w*damp*1.5);
  }
  const rows=[];
  for(let j=0;j<s.values.length;j++){
    let v=s.Jm[j].slice();
    for(let u=0;u<v.length;u++)v[u]*=sc[u];
    const norm=Math.max(1e-10,Math.sqrt(dot(v,v)));
    for(let u=0;u<v.length;u++)v[u]/=norm;
    rows.push({v,b:-s.values[j]/norm,norm});
  }
  const res=project(z,rows,active);
  if(!res)return null;
  return {dir:res.x.map((v,i)=>v*sc[i]),active:res.active,rows};
}
function optimize(B,prob,y,verbose=false,limit=45){
  prob.k=B.k;prob.e=B.e;
  let active=[],best=null,damp=1;
  function finish(p,u=0){
    if(!p)return null;
    // Correct the nonlinear endpoint residuals at the accepted local solution.
    let v=p.y;
    for(let j=0;j<6;j++){
      const r=prob.evalPlan(v,true,GL),m=magmax(r.values.slice(0,4));
      if(m<1e-11&&(!Number.isFinite(B.ceiling)||r.values.at(-1)<1e-11)&&r.parts.every(h=>Math.abs(h.q)<=h.lim+1e-10)&&r.parts.every(h=>Math.abs(h.acc)<=prob.alpha*(1+1e-10)))
        return {s:r,y:v,f:v[0]+v[1],it:p.it,approx:!!u};
      const d=qpStep(prob,v,r,[],1,true);
      if(!d)break;
      v=v.map((z,l)=>z+d.dir[l]);
      if(Math.min(...v.slice(0,3))<1e-9)break;
    }
    return null;
  }
  for(let it=0;it<limit;it++){
    const s=prob.evalPlan(y,true),f=y[0]+y[1];
    const eq=magmax(s.values.slice(0,4)),ineq=Math.max(0,...s.values.slice(4));
    const peak=Math.max(...s.parts.map(v=>Math.abs(v.acc)/prob.alpha));
    const feasible=eq<2e-6&&ineq<1e-6&&peak<=1.002;
    if(feasible&&(!best||f<best.f))best={y:y.slice(),s,it,f};
    let qp=qpStep(prob,y,s,active,damp);
    if(!qp&&active.length)qp=qpStep(prob,y,s,[],damp);
    if(!qp){if(verbose)console.log("no step",it);return finish(best,1)}
    const {dir,rows}=qp;
    let step=1;
    if(verbose)console.log(it,...[...y.slice(0,3),eq,ineq,peak,magmax(dir),dir[0]+dir[1]].map(v=>+v.toPrecision(5)),qp.active.length);
    if(feasible&&eq<2e-8&&Math.abs(dir[0]+dir[1])<3e-8)return finish({y,it});
    for(let j=0;j<3;j++)if(dir[j]<0)step=Math.min(step,-.68*y[j]/dir[j]);
    if(dir[0]+dir[1]>0)step=Math.min(step,(.985/B.e-f)/(dir[0]+dir[1]));
    step=Math.min(step,1.6/Math.max(1,magmax(dir.slice(3))));
    const violation=V=>V.reduce((a,v,i)=>a+(i<4?Math.abs(v):Math.max(v,0))/Math.max(.04,rows[i].norm),0);
    let err=violation(s.values);
    const rho=Math.min(1e6,Math.max(10,1.5*(dir[0]+dir[1])/Math.max(err,1e-12)));
    let changed=false;
    for(let line=0;line<14;line++){
      const temp=y.map((v,i)=>v+step*dir[i]);
      const t=prob.evalPlan(temp);
      const penalty=violation(t.values);
      if(step*(dir[0]+dir[1])+rho*(penalty-err)<=1e-12||penalty<err*.4){
        y=temp;active=qp.active;changed=true;break;
      }
      step*=.5;
    }
    if(!changed){if(best)return finish(best,1);damp*=3;if(damp>5000)break}
    else if(step<.05)damp=Math.min(50,damp*1.6);
    else if(step>.8)damp=Math.max(.7,damp*.75);
  }
  return finish(best,1);
}
function longGuess(ref,prob,factor=1.15){
  const k=ref.k,e=ref.e,al=prob.alpha;
  const y=prob.guess(ref);
  let u=Math.max(...y.slice(0,2),factor*Math.pow(6*k*k/al,.25));
  let V=2*u;
  if(ref.lock0&&ref.lock1)V=Math.max(V,2.2*Math.sqrt(Math.abs(ref.pitch0-ref.pitch1)/RAD/al));
  if(e*V>.96)V=.96/e;
  let p=V/(2+.45*e*V);
  y[0]=p;y[1]=V-p;
  const vel=-Math.log1p(-V*e)/e;
  y[2]=Math.max(.005,vel-V/k-.25/(V*V*V));
  const turns=prob.pieces(y);
  const start=ref.lock0?ref.pitch0/RAD:0,end=ref.lock1?ref.pitch1/RAD:0;
  const lift=Math.min(.65,2.45/(V*V));
  for(const v of turns.parts)if(prob.col[v.i]>=0){
    const point=v.t+v.dt*.5,r=point/turns.T;
    let q;
    if(v.p===0)q=start+lift*2.5*(point/turns.a)**2;
    else if(v.p===2)q=end-lift*2.5*((turns.T-point)/turns.b)**2;
    else q=(start+2.5*lift)*(1-r)+(end-2.5*lift)*r;
    y[prob.col[v.i]]=clamp(q,-v.lim,v.lim);
  }
  return y;
}

/* With fixed burn-boundary angles and rates the interior coast is free
   in the fuel objective. Minimize integral(torque^2) on the coast mesh.
   If the unconstrained affine profile hits a bound, retain the verified
   bounded profile from the full optimization. */
function smoothCoast(A,pb){
  const parts=A.parts.filter(s=>s.p===1);
  const m=parts.length,h=A.c/m;
  let theta=parts[0].L,w=parts[0].rate;
  const end=A.parts[pb.N+m],dw=(end.rate-w)/A.c;
  const amp=12*(end.L-theta-(w+end.rate)*A.c/2)/(m*(m*m-1)*h*h);
  const arcs=[];
  for(let j=0;j<m;j++){
    const acc=dw+amp*((m-1)/2-j),p=parts[j],q=theta+w*h/2,R=theta+(w+acc*h/2)*h;
    if(Math.abs(acc)>pb.alpha||Math.abs(q)>p.lim+1e-10)return;
    arcs.push({...p,L:theta,q,R,rate:w,acc});theta=R;w+=acc*h;
  }
  if(Math.abs(theta-end.L)>1e-9||Math.abs(w-end.rate)>1e-9)return;
  for(let p of arcs)A.parts[p.i]=p;
}
function pitchPlan(B){
  for(const [N,K] of [[16,8],[12,4],[8,4]]){
    const pb=meshProblem(B,N,K);
    const init=N===16?pb.guess(B):longGuess(B,pb,N===12?1.7:2.2);
    let result=optimize(B,pb,init);
    if(!result&&N===16)result=optimize(B,pb,longGuess(B,pb));
    if(!result&&N===12)result=optimize(B,pb,pb.guess(B),false,75);
    if(!result)continue;
    smoothCoast(result.s,pb);
    return {...result,N,K};
  }
  return null;
}
function solveFlight(P){
  // A free pointing solution supplies a seed and a lower bound only.
  const ref=solve(P);
  if(ref.issue)return ref;
  const {M,F,k,e,ts,vs,D,ce,Q,J,pitch0,pitch1,mode0,mode1}=ref;
  const lock0=mode0==='fixed'||(mode0==='limit'&&pitch0===0);
  const lock1=mode1==='fixed'||(mode1==='limit'&&pitch1===0);
  const lim0=mode0==='limit',lim1=mode1==='limit';
  const B={...ref,lock0,lock1,lim0,lim1};
  const launchLimit=Math.acos(clamp(RESERVE+(1-RESERVE)/k,-1,1))*RAD;
  const landLimit=Math.acos(clamp(RESERVE+(1-RESERVE)*(1-P.p/100)/k,-1,1))*RAD;
  const issue=why=>({...P,k,e,ts,vs,ce,dry:ref.dry,prop:ref.prop,launchLimit,landLimit,issue:why});
  if(!Q)return issue('zero');
  if(lock0&&Math.abs(pitch0)>launchLimit+1e-8)return issue('pitch0');
  if(lock1&&Math.abs(pitch1)>landLimit+1e-8)return issue('pitch1');
  const result=pitchPlan(B);
  if(!result)return issue('rotation');
  const {s:A,N,K}=result,{a,b,c,T,parts}=A;
  const t1=a*ts,t2=(a+c)*ts,dur=T*ts,mp=M*k*e*(a+b);
  const margin=B.prop-mp,ok=margin>=-1e-9;
  const dv=-ce*Math.log1p(-mp/M);
  const control=parts.map((v,j)=>({
    start:j===0?0:j===N?t1:j===N+K?t2:ts*v.t,
    end:j===N-1?t1:j===N+K-1?t2:j===parts.length-1?dur:ts*parts[j+1].t,
    ph:v.p,theta:v.L,omega:v.rate/ts,acc:v.acc/(ts*ts),tau:v.acc*J/(ts*ts)
  }));
  const peakTorque=Math.max(...control.map(v=>Math.abs(v.tau)));
  const peakRate=Math.max(...control.map(v=>Math.abs(v.omega)))*RAD;
  const satTime=control.reduce((z,v)=>z+(Math.abs(v.tau)>Q*.9999?v.end-v.start:0),0);
  const capped=parts.filter(v=>v.p!==1&&v.lim-Math.abs(v.q)<1e-6&&
     Math.abs(v.q)>.0001&&!(v.i===0&&lim0)&&!(v.i===parts.length-1&&lim1))
     .map(v=>[v.t*ts,(v.t+v.dt)*ts]);
  // Propagate each constant-torque interval once. Each scrub needs only
  // one short quadrature. SI units are used throughout this propagation.
  function advanceArc(v,u){
    const dt=clamp(u-v.start,0,v.end-v.start);
    let vx=v.vx,vz=v.vz-G*dt,x=v.x+v.vx*dt,z=v.z+v.vz*dt-.5*G*dt*dt;
    if(v.ph!==1&&dt>0){
      for(const [j,w] of GL){
        const d=dt*j,angle=v.theta+d*(v.omega+.5*v.acc*d);
        const factor=dt*w*F/(v.mass-F*d/ce),ax=factor*Math.sin(angle),az=factor*Math.cos(angle);
        vx+=ax;vz+=az;x+=(dt-d)*ax;z+=(dt-d)*az;
      }
    }
    return {x,z,vx,vz,mass:v.mass-(v.ph===1?0:F*dt/ce)};
  }
  let point={x:0,z:0,vx:0,vz:0,mass:M};
  for(const v of control){Object.assign(v,point);point=advanceArc(v,v.end)}
  const errX=Math.hypot(point.x-D,point.z-(P.dz??0)),errV=Math.hypot(point.vx,point.vz-(P.terminalVz??0));
  function state(t){
    t=clamp(t,0,dur);
    let lo=0,hi=control.length;
    while(hi-lo>1){const j=(lo+hi)>>1;if(control[j].start>t)hi=j;else lo=j}
    const v=control[lo],d=t-v.start,u=advanceArc(v,t);
    const theta=v.theta+d*(v.omega+.5*v.acc*d),omega=v.omega+d*v.acc,land=t>=dur;
    const ph=land?3:v.ph,thrust=ph===0||ph===2?F:0;
    return {t,ph,x:u.x,z:u.z,vx:u.vx,vz:u.vz,m:u.mass,used:M-u.mass,theta:theta*RAD,
      omega:omega*RAD,alpha:land?0:v.acc*RAD,tau:land?0:v.tau,thrust,
      fx:thrust*Math.sin(theta),fz:thrust*Math.cos(theta)};
  }
  const apex=t1+state(t1).vz/G,maxZ=state(apex).z;
  let lowX=0,highX=D;
  const samples=[];
  for(let j=0;j<control.length;j++){
    const v=control[j],npts=v.ph===1?12:8;
    for(let i=0;i<npts;i++){
      const s=state(v.start+(v.end-v.start)*i/npts);
      lowX=Math.min(lowX,s.x);highX=Math.max(highX,s.x);samples.push(s);
    }
  }
  samples.push(state(dur));
  const start=state(0),end=state(dur);
  const allowed=(mode,val,a)=>mode==='free'||(mode==='fixed'?Math.abs(val-a):Math.abs(a)-Math.abs(val))<1e-6;
  if(!(errX<1e-5&&errV<1e-6&&peakTorque<=Q*(1+1e-9)&&Math.abs(end.omega)<1e-5&&
       allowed(mode0,pitch0,start.theta)&&allowed(mode1,pitch1,end.theta)&&apex>t1&&apex<t2&&maxZ>0&&(!Number.isFinite(P.ceiling)||maxZ<=P.ceiling+1e-6)&&
       samples.every(z=>z.z>=Math.min(0,P.dz??0)-1e-5&&z.m>0&&(!z.thrust||z.fz>=G*z.m-1e-6))))return issue('rotation');
  const lower=(P.dz||P.terminalVz)?{lower:NaN}:checkMinimum(ref);
  const bound={...lower,gap:(mp-lower.lower)/mp};
  return {...B,A,ok,errX,errV,peakRate,peakTorque,satTime,launchLimit,landLimit,
    state,control,t1,t2,dur,apex,maxZ,mp,dv,margin,spent:mp/B.prop,capped,
    samples,lowX,highX,bound,freeMP:ref.mp,coarse:N<16,approx:result.approx,
    start,end,N,K};
}

export {solveFlight};
