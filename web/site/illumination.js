// PROMISE regolith and centimetre texture. Sliding light field in global ENU.
import * as T from 'three';
import {regolith,sunlight,filterShadow} from './solar.js';
function finesMap(slopes) {
  const pixels = new Uint8Array(512*512*4);
  const map = new T.DataTexture(pixels, 512, 512);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  function shade(sun) {
    for (let i=0; i<pixels.length; i+=4) {
      const dot = slopes[i/2]*sun.east + slopes[i/2+1]*sun.north;
      const light = T.MathUtils.clamp(196 + dot*2.3*sun.daylight, 40, 255);
      pixels[i] = light;
      // Keep the local slopes for lights that move independently of the Sun.
      pixels[i+1] = 128+slopes[i/2];
      pixels[i+2] = 128+slopes[i/2+1];
      pixels[i+3] = 255;
    }
    map.needsUpdate = true;
  }
  return {map, shade};
}


function surfaceMaterial(detail,field) {
  return new T.ShaderMaterial({
    side:T.DoubleSide,
    lights:true,
    uniforms:{
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      fill:{value:1}, grain:{value:detail.map}, visibility:{value:field.map},
      lightWindow:{value:field.coords},solar:{value:new T.Vector4()}
    },
    vertexShader:`
      #include <common>
      #include <shadowmap_pars_vertex>
      varying vec3 surfacePoint,surfaceNormal;
      void main(){
        vec4 worldPosition = modelMatrix*vec4(position,1.);
        surfacePoint=worldPosition.xyz;
        surfaceNormal=normal;
        vec3 transformedNormal = normalMatrix * normal;
        gl_Position=projectionMatrix*viewMatrix*worldPosition;
        #include <shadowmap_vertex>
      }`,
    fragmentShader:`
      #include <common>
      #include <packing>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      varying vec3 surfacePoint,surfaceNormal;
      uniform vec4 solar;
      uniform sampler2D grain,visibility;
      uniform vec3 lightWindow;
      uniform float fill;
      // Same Apollo 17 analogue as regolith() in solar.js.
      float H(float v) { return (1.+2.*v)/(1.+2.*v*sqrt(1.-.191)); }
      float regolith(float mu0, float mu, float phaseCos) {
        const float b=.264, c=.070, w=.191;
        float x=1.+b*b, y=2.*b*phaseCos;
        float phase=.5*(1.-b*b)*((1.+c)/pow(x-y,1.5)+(1.-c)/pow(x+y,1.5));
        float opposition=2.187/(1.+sqrt(max(0.,1.-phaseCos)/max(1e-6,1.+phaseCos))/.071);
        return w*.25*mu0/(mu0+mu)*((1.+opposition)*phase+H(mu0)*H(mu)-1.);
      }
      void main() {
        vec2 xy = surfacePoint.xy;

        float radius = length(xy-cameraPosition.xy);
        vec2 localUV = (xy-lightWindow.xy)*lightWindow.z+.5;
        float edge=smoothstep(.42,.495,max(abs(localUV.x-.5),abs(localUV.y-.5)));
        vec3 n=normalize(surfaceNormal);
        vec3 eye = normalize(cameraPosition - surfacePoint);
        float mu = max(.015, dot(n,eye));
        float mu0 = max(0., dot(n,solar.xyz));
        float r = regolith(mu0, mu, dot(eye,solar.xyz));
        float light = texture2D(visibility, localUV).r;
        light = mix(smoothstep(.15,.85,light), 1., edge);
        light *= solar.w;
        vec3 fine = texture2D(grain,xy/5.12).rgb;
        float grain1 = fine.r;
        float grain2 = texture2D(grain,mat2(.8,.6,-.6,.8)*xy/14.4).r;
        // Larger-scale fines take over as the centimetre map fades into
        // its mip levels. Rotate each band to break up repeated features.
        float grain3 = texture2D(grain,mat2(.28,-.96,.96,.28)*xy/83.).r;
        float grain4 = texture2D(grain,xy/387.).r;
        float farField = smoothstep(19., 58., radius);
        float surface = grain1*(.68+.41*grain2) * mix(1., (.20+grain3)*(.37+.72*grain4), farField);

        float value=.007*fill+.82*r/(.022+r)*light*getShadowMask();
        gl_FragColor=vec4(vec3(1.,.985,.95)*value*surface,1.);
        #include <colorspace_fragment>
      }`
  });
}
export function lightField(surface,fines,lite) {
  const detail=finesMap(fines), n=lite?129:257;
  const pixels=new Uint8Array(n*n),work=new Float32Array(n*n);
  const map=new T.DataTexture(pixels,n,n,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  const field={map,coords:new T.Vector3(Infinity,Infinity,1),half:0,scale:1};
  const material=lite?new T.MeshBasicMaterial({map:detail.map}):surfaceMaterial(detail,field);
  let z=new Float32Array(n*n),sun;
  function refresh(){
    const light=sunlight(z,n,1/field.scale,sun);
    filterShadow(light,n,work,pixels);
    map.needsUpdate=true;
  }
  function position(x,y,h) {
    const half=32*Math.pow(2,Math.max(0,Math.ceil(Math.log2(Math.max(h,1)/36))));
    if(half===field.half && Math.abs(x-field.coords.x)<half*.55 && Math.abs(y-field.coords.y)<half*.55)return;
    const step=2*half/(n-1);
    x=Math.round(x/step)*step;y=Math.round(y/step)*step;
    field.coords.set(x,y,1/(step*n));field.half=half;field.scale=1/step;
    for(let i=0,k=0;i<n;i++)for(let j=0;j<n;j++)
      z[k++]=surface.height(x-half+step*j,y-half+step*i,step);
    if(sun)refresh();
  }
  function set(s){
    sun=s;detail.shade(s);
    if(!lite){material.uniforms.solar.value.set(s.east,s.north,s.up,s.daylight);material.uniforms.fill.value=Number(s.fill)}
    refresh();
  }
  function prepare(mesh) {
    if(!lite)return;
    mesh.userData.surface=field;
    const g=mesh.geometry,p=g.attributes.position;
    const uv=new T.BufferAttribute(new Float32Array(p.count*2),2);
    for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/5.12,p.getY(i)/5.12);
    g.setAttribute('uv',uv);g.setAttribute('color',new T.BufferAttribute(new Float32Array(p.count*3),3));
  }
  function shade(mesh,eye){
    if(!lite)return;
    const attrs=mesh.geometry.attributes,p=attrs.position.array,N=attrs.normal.array;
    for(let i=0;i<p.length;i+=3){
      const x=eye.x-p[i],y=eye.y-p[i+1],z=eye.z-p[i+2],inv=1/Math.sqrt(x*x+y*y+z*z+1e-8);
      const mu0=N[i]*sun.east+N[i+1]*sun.north+N[i+2]*sun.up;
      const mu=Math.max(.015,(N[i]*x+N[i+1]*y+N[i+2]*z)*inv);
      const r=regolith(mu0,mu,(sun.east*x+sun.north*y+sun.up*z)*inv);
      attrs.color.array[i]=.82*r/(.022+r);
    }
  }
  position(0,0,1);
  return {material,position,set,prepare,shade};
}
