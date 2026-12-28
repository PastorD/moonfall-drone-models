// Fixed world coordinates give the same terrain when a tile streams back in.
// Sample one row beyond every edge to differentiate through the join.
export function tileData(surface,{x,y,w,n}) {
  const step=w/n,stride=n+1,pitch=n+3;
  const p=new Float32Array(3*stride*stride),normal=new Float32Array(p.length);
  const height=new Float64Array(pitch*pitch),index=new Uint16Array(6*n*n);
  let k=0;
  for(let j=-1;j<=n+1;j++)for(let i=-1;i<=n+1;i++){
    height[k++]=surface.height(x+i*step,y+j*step,step);
  }
  k=0;
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const l=j*stride+i,h=(j+1)*pitch+i+1;
    p[3*l]=x+i*step;p[3*l+1]=y+j*step;p[3*l+2]=height[h];
    const nx=height[h-1]-height[h+1],ny=height[h-pitch]-height[h+pitch];
    const inv=1/Math.hypot(nx,ny,2*step);
    normal[3*l]=nx*inv;normal[3*l+1]=ny*inv;normal[3*l+2]=2*step*inv;
    if(i&&j){
      index[k++]=l-stride-1;index[k++]=l-stride;index[k++]=l;
      index[k++]=l-stride-1;index[k++]=l;index[k++]=l-1;
    }
  }
  return {p,normal,index};
}

// Match the visible leaves, including partially streamed configurations. A
// coarse edge is one piecewise-linear curve for BOTH height and normal.
// Only the render buffers are modified. Retain the original worker samples
// so a subsequent refinement can undo an earlier match.
export function stitchTiles(leaves) {
  const levels=new Map();
  const key=(x,y)=>x+1048576*y;
  for(const t of leaves){
    if(!levels.has(t.w))levels.set(t.w,new Map());
    levels.get(t.w).set(key(t.x,t.y),t);
    if(!t.xyz){t.xyz=t.p.slice();t.norm=t.normal.slice()}
    else {t.xyz.set(t.p);t.norm.set(t.normal)}
  }
  const spans=[...levels.keys()].sort((a,b)=>b-a),shared=new Map();
  function find(x,y,w){
    for(let s=w*2;s<=spans[0];s*=2){
      const other=levels.get(s)?.get(key(Math.floor(x/s)*s,Math.floor(y/s)*s));
      if(other)return other;
    }
  }
  for(const w of spans){
    const tiles=levels.get(w);
    // First align all T junctions at this level. At corners a third tile
    // can then pick up the same sample even during asynchronous streaming.
    for(const t of tiles.values()){
      const {x,y,n}=t;
      for(let edge=0;edge<4;edge++){
        const vert=edge>=2,high=edge%2;
        const outward=high?w+.25:-.25;
        const coarse=find(x+(vert?outward:w/2),y+(vert?w/2:outward),w);
        if(!coarse)continue;
        const step=vert?n+1:1,base=high?0:(vert?n:n*(n+1));
        const offset=vert?y-coarse.y:x-coarse.x;
        for(let i=0;i<=n;i++){
          const u=(offset*n+i*w)/coarse.w,a=Math.min(n-1,Math.floor(u)),f=u-a;
          const l=3*(base+step*a),r=l+3*step;
          const X=n*x+w*(vert?high*n:i),Y=n*y+w*(vert?i:high*n);
          const z=coarse.xyz[l+2]*(1-f)+coarse.xyz[r+2]*f;
          const N=coarse.norm;
          shared.set(key(X,Y),[z,N[l]*(1-f)+N[r]*f,N[l+1]*(1-f)+N[r+1]*f,N[l+2]*(1-f)+N[r+2]*f]);
        }
      }
    }
    for(const {x,y,n,xyz,norm} of tiles.values()){
      for(let side=0;side<4;side++)for(let k=0;k<=n;k++){
        const i=side<2?k:(side-2)*n,j=side<2?side*n:k;
        const id=key(n*x+i*w,n*y+j*w),l=3*(j*(n+1)+i),v=shared.get(id);
        if(v){
          xyz[l+2]=v[0];norm[l]=v[1];norm[l+1]=v[2];norm[l+2]=v[3];
        }else if((i===0||i===n)&&(j===0||j===n)){
          shared.set(id,[xyz[l+2],norm[l],norm[l+1],norm[l+2]]);
        }
      }
    }
  }
}

export function partition(x,y,agl,lite=false) {
  const max=32768,min=lite?4:2,n=lite?10:16;
  const jobs=new Map(),roots=[];
  function visit(a,b,w){
    const id=[a,b,w].join('/');
    const r=Math.max(0,Math.abs(a+w/2-x)-w/2,Math.abs(b+w/2-y)-w/2,agl*(lite ? .46 : .24));
    const tile={x:a,y:b,w,id,n,children:[],r};
    jobs.set(id,tile);
    // Limit the angular size of silhouette triangles on the distant ridges.
    const skyline=!lite && w>2048 && r<=10300;
    if(w>min && (r<w*(lite ? .63 : .95) || skyline)){
      const h=w/2;
      for(let j=0;j<2;j++)for(let i=0;i<2;i++)tile.children.push(visit(a+h*i,b+j*h,h));
    }
    return tile;
  }
  for(const a of [-max,0])for(const b of [-max,0])roots.push(visit(a,b,max));
  return {jobs,roots};
}
