import {edge,maxLat,sites,identify,validSite,project,inverse,loadSite,readDEM} from './polar.js';

const $=id=>document.getElementById(id);
const fmt=(n,d=5)=>Number(n.toFixed(d));
export const coord=(lat,lon)=>fmt(-lat,4)+'° S · '+fmt(Math.abs(lon),4)+'° '+(lon<0?'W':'E');

// Fixed northwest illumination makes slopes legible even during local night.
// Colour varies gently with elevation. All relief comes from the DEM.
function hillshade(data,width,step,height=width){
  const c=document.createElement('canvas');
  c.width=width;c.height=height;
  const g=c.getContext('2d'),im=g.createImageData(width,height);
  for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k++){
    const dx=data[i<width-1?k+1:k]-data[i?k-1:k];
    const dy=data[j<height-1?k+width:k]-data[j?k-width:k];
    const z=data[k]/13500,p=step*1.35;
    const sun=(.56*p+.59*dx+.58*dy)/Math.sqrt(p*p+dx*dx+dy*dy);
    const f=36+158*Math.max(0,sun)+23*z;
    im.data[4*k]=f*(.81+.21*z);im.data[4*k+1]=f*(.94+.08*z);
    im.data[4*k+2]=f*(1.02-.09*z);im.data[4*k+3]=255;
  }
  g.putImageData(im,0,0);
  return c;
}

export function setupAtlas(current,apply){
  const dialog=$('atlas'),map=$('polar'),ctx=map.getContext('2d');
  const lat=$('latitude'),lon=$('longitude'),menu=$('landmark');
  const W=map.width,H=W/2,limit=project(maxLat,0)[1];
  let selected,base,detail,zoom=1,cx=0,cy=0,request=0,timer,hits=[];
  const scale=()=>H*.90*zoom/edge;
  const xy=(x,y)=>[H+(x-cx)*scale(),H-(y-cy)*scale()];
  const point=()=>project(-lat.valueAsNumber,lon.valueAsNumber);
  function paint(){
    const s=scale(),[ox,oy]=xy(0,0),radius=limit*s;
    ctx.fillStyle='#0c131b';ctx.fillRect(0,0,W,W);
    ctx.save();ctx.beginPath();ctx.arc(ox,oy,radius,0,2*Math.PI);ctx.clip();
    if(base)ctx.drawImage(base,ox-edge*s,oy-edge*s,2*edge*s,2*edge*s);
    if(zoom>=16&&detail){
      const {left,top,width,height}=selected.crop;
      ctx.drawImage(detail,ox+(left*80-edge)*s,oy+(top*80-edge)*s,width*s*80,height*s*80);
    }
    ctx.lineWidth=1.6;ctx.strokeStyle='#e2f5ff55';
    for(let i=0;i<12;i++){
      const angle=Math.PI*i/6;
      ctx.beginPath();ctx.moveTo(ox,oy);ctx.lineTo(ox+radius*Math.sin(angle),oy+radius*Math.cos(angle));ctx.stroke();
    }
    ctx.setLineDash([6,7]);
    for(let l=-89;l<=-81;l++){
      ctx.beginPath();ctx.arc(ox,oy,project(l,0)[1]*s,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle='#a1c9daaa';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(ox,oy,radius,0,Math.PI*2);ctx.stroke();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#c1d6e2';
    ctx.font='23px Plex,monospace';
    if(zoom===1){
      ctx.fillText('0° E',H,29);ctx.fillText('180°',H,W-28);
      for(const d of [-1,1]){
        ctx.save();ctx.translate(H+d*(H-28),H);ctx.rotate(d*Math.PI/2);
        ctx.fillText(d===1?'90° E':'90° W',0,0);ctx.restore();
      }
    }
    const large=map.clientWidth>410;
    const font=large?22:30;
    ctx.font='600 '+font+'px Grotesk, sans-serif';ctx.lineJoin='round';
    hits=[];
    for(const [i,[name,a,b]] of sites.entries()){
      const [x,y]=xy(...project(a,b));
      if(x<8||y<8||x>W-8||y>W-8)continue;
      // At overview scale only label a few well-separated landmarks.
      if(zoom===1&&![0,1,7,8,9].includes(i))continue;
      const tw=ctx.measureText(name).width;
      const align=x+tw+45>W?-1:1;
      const tx=x+align*(menu.value===String(i)?41:15);
      const box={x:tx-(align===1?0:tw),y:y-font*.7,w:tw,h:font*1.4,i};
      if(hits.some(r=>box.x<r.x+r.w+10&&box.x+tw+10>r.x&&Math.abs(box.y-r.y)<box.h))continue;
      hits.push(box);
      ctx.strokeStyle='#091017cc';ctx.lineWidth=6;
      ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#eafaff';ctx.fill();
      ctx.textAlign=align===1?'left':'right';
      ctx.strokeText(name,tx,y);ctx.fillText(name,tx,y);
    }
    if(validSite(-lat.valueAsNumber,lon.valueAsNumber)){
      const [x,y]=xy(...point());
      for(const [width,col] of [[10,'#16110ece'],[5,'#ffb25f']]){
        ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,19,0,2*Math.PI);
        for(let i=0;i<4;i++){
          const a=Math.cos(i*Math.PI/2),b=Math.sin(i*Math.PI/2);
          ctx.moveTo(x+a*12,y+b*12);ctx.lineTo(x+a*32,y+b*32);
        }
        ctx.stroke();
      }
    }
    $('polar-scale').textContent=zoom+'× · '+Math.round(W/s/1000)+' km across';
    $('zoom-in').disabled=zoom>=64;$('zoom-out').disabled=zoom<=1;
  }
  function recenter(){
    if(zoom===1)cx=cy=0;
    else if(validSite(-lat.valueAsNumber,lon.valueAsNumber))[cx,cy]=point();
  }
  function pick(delay=0){
    const a=-lat.valueAsNumber,b=lon.valueAsNumber,id=++request;
    clearTimeout(timer);
    detail=selected=null;
    const valid=validSite(a,b);
    menu.value=String(identify(a,b));
    $('datum').textContent='—';$('apply-site').disabled=true;
    $('atlas-status').textContent=valid?'Reading the local elevation grid…':'Enter a valid south latitude and longitude from −180° to 180°.';
    recenter();paint();
    if(!valid)return;
    timer=setTimeout(async()=>{
      try{
        const site=a===current.latitude&&b===current.longitude?current:await loadSite(a,b);
        if(id!==request)return;
        selected=site;
        const {data,width,height}=site.crop;
        // The neighbourhood may be clipped by the outer edge of the survey.
        detail=hillshade(data,width,80,height);
        $('datum').textContent=Math.round(site.datum).toLocaleString('en-US')+' m';
        $('atlas-status').textContent=(site.grids?'5 m local grid':'80 m grid')+' · Route offsets will be checked against this terrain.';
        $('apply-site').disabled=false;paint();
      }catch(e){
        if(id===request)$('atlas-status').textContent='Could not load this site. Select it again to retry.';
      }
    },delay);
  }
  function place(a,b){
    lat.value=fmt(-a,6);lon.value=fmt(b,6);pick();
  }
  menu.add(new Option('Custom coordinates','-1'));
  sites.forEach(([name],i)=>menu.add(new Option(name,String(i))));
  menu.onchange=()=>{
    if(menu.value==='-1'){lat.focus();lat.select();return}
    const [,a,b]=sites[Number(menu.value)];place(a,b);
  };
  lat.oninput=lon.oninput=()=>pick(400);
  map.onclick=e=>{
    const r=map.getBoundingClientRect();
    const x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*W/r.height;
    const hit=hits.find(h=>x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h);
    if(hit){const [,a,b]=sites[hit.i];place(a,b);return}
    const [a,b]=inverse(cx+(x-H)/scale(),cy-(y-H)/scale());
    if(validSite(a,b))place(a,b);
  };
  for(const [id,f] of [['zoom-in',2],['zoom-out',.5],['extent',0]]){
    $(id).onclick=()=>{zoom=Math.min(64,Math.max(1,zoom*f));recenter();paint()};
  }
  $('choose-site').onclick=async()=>{
    zoom=1;dialog.showModal();place(current.latitude,current.longitude);
    if(!base){
      try{base=hillshade(await readDEM('overview'),950,640);$('atlas-loading').hidden=true;paint()}
      catch{$('atlas-loading').textContent='Overview unavailable. Select coordinates.'}
    }
  };
  $('close-atlas').onclick=()=>dialog.close();
  $('apply-site').onclick=()=>{
    if(!selected)return;
    dialog.close();
    if(selected.latitude!==current.latitude||selected.longitude!==current.longitude)apply(selected);
  };
  $('site-name').textContent=current.name;
  $('site-location').textContent=coord(current.latitude,current.longitude);
}
