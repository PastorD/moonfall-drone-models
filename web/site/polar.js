// PDS LDEM_80S_80M, pixel-registered south polar stereographic, MOON_ME.
// X points toward 90° E, Y toward 0° E. Raster rows run toward -Y.
const R=1737400, rad=Math.PI/180, size=7600, pitch=80, tile=1520, mid=(size-1)/2;
export const edge=304000, maxLat=-80.2;
export const sites=[
  ['Mons Mouton',-85.42088,31.6218],
  ['South Pole',-90,0],
  ['Shackleton rim',-89.7668,-171.87],
  ['Connecting Ridge',-89.4632,-137.49],
  ['de Gerlache rim',-88.6834,-67.9321],
  ['Malapert massif',-85.9948,-.23578],
  ['Nobile rim',-85.4381,37.36667],
  ['Cabeus wall',-86.9243,-71.5651],
  ['Amundsen',-83.9046,89.53545],
  ['Idel’son L',-84.5397,126.9045],
  ['Shoemaker rim',-87.3417,60.25512]
];
export function validSite(lat,lon){
  // Near the survey edges, check each target against the real DEM footprint.
  return lat>=-90&&lat<=maxLat&&lon>=-180&&lon<=180;
}
export function identify(lat,lon){
  return sites.findIndex(([,a,b])=>Math.abs(a-lat)<1e-7&&Math.abs(b-lon)<1e-7);
}
export function project(lat,lon){
  const rho=2*R*Math.tan((90+lat)*rad/2);
  return [rho*Math.sin(lon*rad),rho*Math.cos(lon*rad)];
}
export function inverse(x,y){
  return [2*Math.atan(Math.hypot(x,y)/(2*R))/rad-90,x||y?Math.atan2(x,y)/rad:0];
}
export async function decodeDEM(response,width){
  if(!response.ok)throw Error('LOLA tile unavailable ('+response.status+').');
  const bytes=new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n=width**2;
  if(bytes.length!==n*2)throw Error('Unexpected LOLA grid size.');
  const out=new Int16Array(n);
  for(let j=0,k=0;j<width;j++){
    let d=0;
    for(let i=0;i<width;i++,k++){
      d+=bytes[k]|(bytes[k+n]<<8);
      out[k]=d+(j?out[k-width]:0);
    }
  }
  return out;
}
const tiles=new Map();
export async function readDEM(name){
  if(!tiles.has(name)){
    if(tiles.size>=6)tiles.delete(tiles.keys().next().value);
    const request=fetch('polar/'+name+'.dem').then(r=>decodeDEM(r,name==='overview'?950:tile));
    tiles.set(name,request);
    request.catch(()=>tiles.delete(name));
  }
  return tiles.get(name);
}
// Copy only the neighbourhood needed by the renderer and its mesh worker.
// Join the original grid before interpolating, including across tile corners.
export async function cropDEM(x,y,load=readDEM){
  const i=Math.floor(mid+x/pitch),j=Math.floor(mid-y/pitch),margin=336;
  const left=Math.max(i-margin,0),top=Math.max(j-margin,0);
  const right=Math.min(i+margin,size),bottom=Math.min(j+margin,size);
  const width=right-left,height=bottom-top,data=new Int16Array(width*height);
  const jobs=[];
  for(let y0=Math.floor(top/tile)*tile;y0<bottom;y0+=tile){
    for(let x0=Math.floor(left/tile)*tile;x0<right;x0+=tile){
      jobs.push(load(x0/tile+'-'+y0/tile).then(z=>{
        const a=Math.max(x0,left),b=Math.min(x0+tile,right);
        for(let row=Math.max(top,y0);row<Math.min(y0+tile,bottom);row++){
          const k=(row-y0)*tile+a-x0;
          data.set(z.subarray(k,k+b-a),(row-top)*width+a-left);
        }
      }));
    }
  }
  await Promise.all(jobs);
  return {left,top,width,height,data};
}

function cubic(a,b,c,d,t){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
}
export function sampler({left,top,width,height,data}){
  const row=(i,t)=>cubic(data[i-1],data[i],data[i+1],data[i+2],t);
  return (x,y)=>{
    const u=Math.max(1,Math.min(width-3,mid+x/pitch-left)),v=Math.max(1,Math.min(height-3,mid-y/pitch-top));
    const a=Math.floor(u),b=Math.floor(v),t=u-a,k=b*width+a;
    return .5*cubic(row(k-width,t),row(k,t),row(k+width,t),row(k+2*width,t),v-b);
  };
}
export function localDEM({latitude,longitude,crop,datum}){
  const sample=sampler(crop),c=Math.cos(longitude*rad),s=Math.sin(longitude*rad);
  const a=Math.cos((latitude+90)*rad),b=Math.sin((latitude+90)*rad);
  // Project the ray through the local east/north tangent plane directly
  // onto the LOLA grid. This remains well defined at the geographic pole.
  function projectLocal(e,n,check){
    const k=2*R/(Math.sqrt(R*R+e*e+n*n)+R*a-n*b),p=R*b+n*a;
    const x=k*(e*c+p*s),y=k*(p*c-e*s);
    // Keep a two-pixel margin for cubic interpolation and the contact patch.
    if(check)return Math.max(Math.abs(x),Math.abs(y))<=edge-2*pitch;
    return sample(x,y)-datum;
  }
  const elevation=(e,n)=>projectLocal(e,n,false);
  elevation.inside=(e,n)=>projectLocal(e,n,true);
  return elevation;
}
export async function loadSite(latitude,longitude,load=readDEM){
  if(!validSite(latitude,longitude))throw Error('Select 80.2°–90° S and longitude between −180° and 180°.');
  const [x,y]=project(latitude,longitude),crop=await cropDEM(x,y,load);
  const name=sites[identify(latitude,longitude)]?.[0]??'Custom site';
  if(name===sites[0][0]){
    const fine=await (await fetch('mons-mouton.json')).json();
    return {...fine,crop,name};
  }
  const seed=Math.imul(Math.round(x),73856093)^Math.imul(Math.round(y),19349663)^4223;
  return {name,latitude,longitude,crop,datum:sampler(crop)(x,y),seed};
}
