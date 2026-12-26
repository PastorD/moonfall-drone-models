import {makeSurface} from './surface.js';
import {tileData} from './tiles.js';
let surface;
onmessage=({data})=>{
  if(data.site){surface=makeSurface(data.site);return}
  for(const job of data){
    const {p,normal,index}=tileData(surface,job);
    postMessage({id:job.id,p,normal,index},[p.buffer,normal.buffer,index.buffer]);
  }
};
