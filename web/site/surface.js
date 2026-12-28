import {localDEM} from './polar.js';
// The same gridded terrain function is used by the map, the planner,
// the WebGL mesh worker, the CPU display and the rolling MuJoCo hfield.
const fade = u => u<=0 ? 0 : u>=1 ? 1 : u*u*(3-2*u);
const mix = (x,y,t) => x + (y-x)*t;
function hash(i,j,seed) {
  let a = Math.imul(i,374761393) ^ Math.imul(j,668265263) ^ Math.imul(seed,1274126177);
  a = Math.imul(a^(a>>>13),1274126177);
  return ((a ^ (a>>>16))>>>0)/4294967296;
}

export const range = 16000; // Maximum hop and local flight disc in metres.
export const rockBands = [1,4,16,64];
const craterBands = [4,16,64,256];
const special = [[5,-2.25,1.85,.42],[9,3.2,2.8,.28],[14,-.6,1.7,.76],[18,-7,4,.3],[-5,5,2.1,.58]];
function crater(x,y,cx,cy,r,wear) {
  const d2=((x-cx)**2+(y-cy)**2)/(r*r);
  if(d2>=4) return 0;
  const d=Math.sqrt(d2);
  return r*(1-wear*.66)*(-.30*Math.max(0,1-d2)**2+.06*Math.exp(-(((d-1)/(.19+.23*wear))**2)))*(1-fade((d-1.6)/.4));
}

export function makeSurface(site) {
  const regional=site.crop?localDEM(site):null;
  const seed=site.seed||0;
  const random=(i,j,s)=>hash(i,j,s^seed);
  const layers=(site.grids||[]).map(g=>({pitch:g.pitch,data:g.cm.flat()})).reverse();
  function rock(i,j,b) {
    if(random(i,j,b+23)>.35) return null;
    const x=b*(i+.22+.56*random(i,j,b+1)), y=b*(j+.22+.56*random(i,j,b+2));
    const r=b*(.061+.11*random(i,j,b+5)**2)/Math.sqrt(b**.5);
    if(Math.hypot(x,y)<3+r) return null;
    return {x,y,r,a:random(i,j,b+3)*Math.PI*2,seed:(i*17+j*31)&3};
  }

  // Continue the outer LOLA samples into a procedural backdrop. The old
  // fade to elevation zero made a 1 km wall and a perfectly level skyline.
  const extent=16*(layers[0]?.pitch||0);
  function highlands(x,y) {
    const radius=Math.hypot(x,y);
    const a=.87*x+.49*y,b=.87*y-.49*x;
    const u=a+720*noise(a+731,b,1700),v=b+680*noise(a,b-627,1900);
    const ridge=1-2*Math.abs(noise(u,v,2550));
    const hills=690*noise(a,b,3600)+315*noise(a-71,b,1460)+
      152*noise(u+84,v,634)+70*noise(u,v-92,280)+26*noise(a,b,120);
    // Let the outermost mesh fall below the visible ridges in every direction.
    return -545+586*ridge*ridge+hills-1.74e-5*Math.max(0,radius-11200)**2;
  }
  function dem(x,y) {
    const radius=Math.max(Math.abs(x),Math.abs(y));
    if(regional&&(!extent||radius>=1920)){
      // Lower only the distant edge of the render mesh beyond the flight disc.
      return regional(x,y)-.00012*Math.max(0,radius-18500)**2;
    }
    let z=0;
    for(const {pitch,data} of layers) {
      const t=16-radius/pitch, outer=pitch===layers[0].pitch;
      if(t<=0 && !outer)break;
      const a=Math.max(0,Math.min(32,x/pitch+16)),b=Math.max(0,Math.min(32,y/pitch+16));
      const i=Math.min(31,Math.floor(a)),j=Math.min(31,Math.floor(b)),k=33*j+i;
      const h=mix(mix(data[k],data[k+1],a-i),mix(data[k+33],data[k+34],a-i),b-j)*.01;
      z=outer?h:mix(z,h,fade(t));
    }
    if(regional)return radius<=1000?z:mix(z,regional(x,y),fade((radius-1000)/920));
    if(radius<=extent)return z;
    // The overlap varies with bearing, hiding the square survey footprint.
    const blend=fade((radius-extent)/(3270+1100*noise(x,y,2020)));
    return mix(z,highlands(x,y),blend);
  }
  function noise(x,y,b) {
    x/=b;y/=b;
    const i=Math.floor(x),j=Math.floor(y),u=fade(x-i),v=fade(y-j);
    return mix(mix(random(i,j,11),random(i+1,j,11),u),mix(random(i,j+1,11),random(i+1,j+1,11),u),v)-.5;
  }
  // Features occupy one deterministic cell. Their compact support ends
  // inside the cell. Adjacent LODs can query the same feature independently.
  function height(x,y,step=.125) {
    const rr=x*x+y*y;
    if(rr<4)return 0;
    let z=dem(x,y);
    if(step<=4) z+=.136*noise(x,y,3);
    if(step<=1) z+=.056*noise(x,y,1);
    if(step<=.5) z+=.014*noise(x,y,.4);
    if(!seed&&rr<1024) for(const [a,b,r,w] of special) z+=crater(x,y,a,b,r,w);
    for(const b of craterBands) {
      if(b<step*4) continue;
      const i=Math.floor(x/b), j=Math.floor(y/b);
      if(random(i,j,b+7)>.65) continue;
      const cx=(i+.28+.44*random(i,j,b+4))*b,cy=(j+.28+.44*random(i,j,b+6))*b;
      const radius=b*(.055+.083*random(i,j,b+8));
      if(cx*cx+cy*cy<(radius+4)**2)continue;
      z+=crater(x,y,cx,cy,radius,random(i,j,b+9));
    }
    return rr<30.25 ? z*fade((Math.sqrt(rr)-2)/3.5) : z;
  }
  function ground(x,y) {
    let h=height(x,y);
    for(const b of rockBands) {
      const r=rock(Math.floor(x/b),Math.floor(y/b),b);
      if(!r)continue;
      const dx=x-r.x,dy=y-r.y,c=Math.cos(r.a),s=Math.sin(r.a);
      const d=((dx*c+dy*s)**2+((dy*c-dx*s)/.73)**2)/(r.r*r.r);
      if(d<1)h=Math.max(h,height(r.x,r.y)+r.r*(.70*Math.sqrt(1-d)-.09));
    }
    return h;
  }
  // Same positive diagonal as the contact mesh. Interpolation also makes
  // touchdown sampling independent of the current contact-window origin.
  function contact(x,y) {
    const a=Math.floor(x*8)/8,b=Math.floor(y*8)/8,u=(x-a)*8,v=(y-b)*8;
    return (1-Math.max(u,v))*ground(a,b)+Math.min(u,v)*ground(a+.125,b+.125)+
      (u>v?(u-v)*ground(a+.125,b):(v-u)*ground(a,b+.125));
  }
  function blocks(x,y,band) {
    const out=[];
    const b=rockBands[band],side=8;
    for(let i=x*side;i<(x+1)*side;i++)for(let j=y*side;j<(y+1)*side;j++) {
      const r=rock(i,j,b);
      if(r)out.push({...r,z:height(r.x,r.y)-r.r*.09});
    }
    return out;
  }
  // Do not fly on the clamped backdrop at the edge of the source raster.
  const inside=(x,y,tolerance=0)=>x*x+y*y<=(range+tolerance)**2 && (!regional||regional.inside(x,y));
  return {latitude:site.latitude,longitude:site.longitude,inside,dem,height,ground,contact,blocks};
}
