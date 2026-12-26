// Integer, world-anchored tiles. Refinement never depends on the route taken.
export function tileData(surface,{x,y,w,n}) {
  const step=w/n,stride=n+1;
  const p=new Float32Array(3*(stride*stride+n*4)),index=[];
  let k=0;
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const a=x+i*step,b=y+j*step;
    p[k++]=a;p[k++]=b;p[k++]=surface.height(a,b,step);
    const l=j*stride+i;
    if(i&&j)index.push(l-stride-1,l-stride,l,l-stride-1,l,l-1);
  }
  // Recessed edge strips close T-junctions during asynchronous refinement.
  const border=[];
  for(let i=0;i<n;i++)border.push(i);
  for(let i=0;i<n;i++)border.push(n+stride*i);
  for(let i=0;i<n;i++)border.push(stride*stride-1-i);
  for(let i=0;i<n;i++)border.push((n-i)*stride);
  const start=k/3;
  for(let i=0;i<border.length;i++) {
    const a=border[i],j=(i+1)%border.length,b=border[j];
    p[k++]=p[3*a];p[k++]=p[3*a+1];p[k++]=p[3*a+2]-Math.max(.26,2*step);
    index.push(a,start+i,b,b,start+i,start+j);
  }
  return {p,index:new Uint16Array(index),top:6*n*n};
}
export function partition(x,y,agl,lite=false) {
  const max=8192,min=lite?4:2,n=lite?10:16;
  const jobs=new Map(),roots=[];
  function visit(a,b,w){
    const id=[a,b,w].join('/');
    const r=Math.max(0,Math.abs(a+w/2-x)-w/2,Math.abs(b+w/2-y)-w/2,agl*.56);
    const tile={x:a,y:b,w,id,n,children:[],r};
    jobs.set(id,tile);
    if(w>min && r<w*(lite?.57:.77)){
      const h=w/2;
      for(let j=0;j<2;j++)for(let i=0;i<2;i++)tile.children.push(visit(a+h*i,b+h*j,h));
    }
    return tile;
  }
  for(const a of [-max,0])for(const b of [-max,0])roots.push(visit(a,b,max));
  return {jobs,roots};
}
