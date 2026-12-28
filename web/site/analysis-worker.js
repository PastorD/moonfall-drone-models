import {sweep} from './sweep.js';
onmessage=({data:{D,H}})=>{
  const results=sweep(D,H,(n,max)=>postMessage({n,max}));
  postMessage({results});
};
