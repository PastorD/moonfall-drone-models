import {makeSurface} from './surface.js';
import {tileData} from './tiles.js';
let surface;
onmessage=({data})=>{
  if(data.site){surface=makeSurface(data.site);return}
  for(const job of data){
    const {p,index,top}=tileData(surface,job);
    postMessage({id:job.id,p,index,top},[p.buffer,index.buffer]);
  }
};
