// The native MJCF 'down' camera sits in the nadir frame. A Three.js camera
// also looks along local -Z with +Y at the top of the image.
export function setDownCamera(camera,body,offset,stabilized) {
  camera.position.fromArray(offset).applyQuaternion(body.quaternion).add(body.position);
  if(stabilized)camera.quaternion.identity();
  else camera.quaternion.copy(body.quaternion);
  camera.updateMatrixWorld();
}

// View the longest leg broadside and fit every solved sample. The camera
// basis is orthonormal, with the Moon's +Z projected up the screen.
export function routeFrame(legs,aspect,fov,verticalFraction,com){
  const longest=legs.reduce((a,b)=>a.D>=b.D?a:b);
  const sign=legs.length>1&&longest.u<0?-1:1;
  const u=sign*longest.u,v=sign*longest.v;
  const angle=legs.length>1?Math.PI/5:Math.PI/8;
  const c=Math.cos(angle),s=Math.sin(angle);
  const right=[u,v,0],up=[-v*s,u*s,c],out=[v*c,-u*c,s];
  const axes=[right,up,out];
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const leg of legs)for(const p of leg.samples){
    const x=leg.x0+p.x*leg.u,y=leg.y0+p.x*leg.v,z=leg.z0+p.z+com;
    for(let i=0;i<3;i++){
      const a=axes[i],k=a[0]*x+a[1]*y+a[2]*z;
      lo[i]=Math.min(lo[i],k);hi[i]=Math.max(hi[i],k);
    }
  }
  // Fit even the nearest points inside the padded field of view.
  const half=Math.tan(fov*Math.PI/360);
  const distance=(hi[2]-lo[2])/2+Math.max(
    (hi[0]-lo[0])/(aspect*.84),(hi[1]-lo[1])/verticalFraction)/(2*half);
  const mid=lo.map((l,i)=>(l+hi[i])/2);
  const target=right.map((r,i)=>r*mid[0]+up[i]*mid[1]+out[i]*mid[2]);
  return {target,offset:out.map(t=>t*distance)};
}
