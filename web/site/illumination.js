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


function surfaceMaterial(detail,field,wide,packed) {
  const relief=new T.DataTexture(packed,512,512);
  relief.wrapS=relief.wrapT=T.RepeatWrapping;
  relief.magFilter=T.LinearFilter;
  relief.minFilter=T.LinearMipmapLinearFilter;
  relief.generateMipmaps=true;
  relief.anisotropy=4;
  relief.needsUpdate=true;
  return new T.ShaderMaterial({
    side:T.DoubleSide,
    lights:true,
    uniforms:{
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      fill:{value:1}, onboard:{value:0}, grain:{value:detail.map}, visibility:{value:field.map},
      relief:{value:relief},broad:{value:wide.map},broadWindow:{value:wide.coords},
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
      uniform sampler2D grain,visibility,relief,broad;
      uniform vec3 lightWindow,broadWindow;
      uniform float fill,onboard;
      // Same Apollo 17 analogue as regolith() in solar.js.
      float H(float v) { return (1.+2.*v)/(1.+2.*v*sqrt(1.-.191)); }
      float regolith(float mu0, float mu, float phaseCos) {
        const float b=.264, c=.070, w=.191;
        float x=1.+b*b, y=2.*b*phaseCos;
        float phase=.5*(1.-b*b)*((1.+c)/pow(x-y,1.5)+(1.-c)/pow(x+y,1.5));
        float opposition=2.187/(1.+sqrt(max(0.,1.-phaseCos)/max(1e-6,1.+phaseCos))/.071);
        return w*.25*mu0/(mu0+mu)*((1.+opposition)*phase+H(mu0)*H(mu)-1.);
      }
      // Blend shadow coverage radially. The edge of a moving elevation
      // window must never become a hard square in the landscape.
      float shadowField(sampler2D tex,vec3 window,vec2 xy,float fallback) {
        vec2 d=(xy-window.xy)*window.z;
        float coverage=smoothstep(.12,.87,texture2D(tex,d+.5).r);
        return mix(coverage,fallback,smoothstep(.225,.475,length(d)));
      }
      void main() {
        vec2 xy=surfacePoint.xy;
        float dist=length(cameraPosition-surfacePoint);
        vec3 eye=normalize(cameraPosition-surfacePoint);
        vec3 n=normalize(surfaceNormal);
        float light=shadowField(broad,broadWindow,xy,1.);
        light=solar.w*shadowField(visibility,lightWindow,xy,light);

        // Gradients are anchored in metres, independent of tile size. Bring
        // them back to ENU before adding them to the meshed surface normal.
        mat2 r1=mat2(.8,.6,-.6,.8),r2=mat2(.28,-.96,.96,.28);
        vec4 a=texture2D(relief,xy/26.);
        vec4 b=texture2D(relief,r1*xy/119.+.271);
        vec4 c=texture2D(relief,r2*xy/593.+.428);
        vec4 d=texture2D(relief,xy/2450.+.623);
        vec3 fines=texture2D(grain,xy/5.12).rgb;
        float dust=texture2D(grain,r1*xy/14.4).r;
        // A nadir lens is only 23 cm above the pad at rest. A fine
        // particulate layer keeps that footprint sharp through touchdown.
        float closeWeight=1.-smoothstep(.45,4.8,dist);
        vec3 grit=texture2D(grain,r2*xy/.269+.178).rgb;
        vec4 chips=texture2D(relief,r1*xy/.81+.348);
        vec4 w=vec4(.54,.42,.29,.2)+vec4(
          .19*smoothstep(3.,16.,dist),.30*smoothstep(16.,75.,dist),
          .43*smoothstep(60.,400.,dist),.62*smoothstep(400.,2300.,dist));
        vec2 perturb=(a.rg-.502)*w.x+((b.rg-.502)*r1)*w.y+
                     ((c.rg-.502)*r2)*w.z+(d.rg-.502)*w.w;
        vec2 grains=.16*((grit.gb-.502)*r2)+.55*((chips.rg-.502)*r1);
        n=normalize(n+vec3(.72*perturb+.092*(fines.gb-.502)+closeWeight*grains,0.));
        float textureValue=dot(vec4(a.a,b.a,c.a,d.a)-.68,w);
        float rim=dot(vec4(a.b,b.b,c.b,d.b)-.502,w);
        float albedo=clamp(1.+textureValue+.25*rim,.47,1.56);
        float grainValue=(.46+.72*fines.r)*(.69+.40*dust);
        grainValue*=mix(1.,(.29+.94*grit.r)*(.31+chips.a),closeWeight);
        float mu=max(.019,dot(n,eye));
        float mu0=max(0.,dot(n,solar.xyz));
        float r=regolith(mu0,mu,dot(eye,solar.xyz));
        // Preserve slope and cavity cues under the optional viewing light.
        // Switching it off still gives black unilluminated regolith.
        float bounce=clamp(.031+.117*dot(n.xy,vec2(-.64,.77))+.042*rim,.006,.094);
        bounce*=1.+onboard*.88;
        float direct=.68*r/(.030+r)*light*getShadowMask();
        float value=(fill*bounce+direct)*grainValue*albedo;
        gl_FragColor=vec4(vec3(1.,.985,.957)*value,1.);
        #include <colorspace_fragment>
      }`
  });
}
// Two overlapping resolutions keep long low-sun shadows in the distance.
// Their world spacing stays fixed as the vehicle crosses a height threshold.
function coverage(surface,n,half) {
  const pixels=new Uint8Array(n*n),work=new Float32Array(n*n),z=new Float32Array(n*n);
  const map=new T.DataTexture(pixels,n,n,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  const step=2*half/(n-1),coords=new T.Vector3(Infinity,Infinity,1/(step*n));
  function refresh(sun){
    const light=sunlight(z,n,step,sun);
    filterShadow(light,n,work,pixels);
    map.needsUpdate=true;
  }
  function position(x,y,sun){
    if(Math.hypot(x-coords.x,y-coords.y)<half*.48)return;
    x=Math.round(x/step)*step;y=Math.round(y/step)*step;
    coords.set(x,y,1/(step*n));
    for(let i=0,k=0;i<n;i++)for(let j=0;j<n;j++)
      z[k++]=surface.height(x-half+step*j,y-half+step*i,step);
    if(sun)refresh(sun);
  }
  position(0,0);
  return {map,coords,half,scale:1/step,refresh,position};
}

export function lightField(surface,fines,lite,relief) {
  const detail=finesMap(fines), n=lite?129:257;
  const field=coverage(surface,n,32),wide=coverage(surface,n,320);
  field.broad=wide;
  const material=lite?new T.MeshBasicMaterial({map:detail.map}):surfaceMaterial(detail,field,wide,relief);
  let sun;
  function position(x,y,h,onboard) {
    if(!lite)material.uniforms.onboard.value=Number(onboard);
    // At altitude the inner grid is subpixel. Move it less frequently.
    if(h<210||Math.hypot(x-field.coords.x,y-field.coords.y)>64)field.position(x,y,sun);
    wide.position(x,y,sun);
  }
  function set(s){
    sun=s;detail.shade(s);
    if(!lite){material.uniforms.solar.value.set(s.east,s.north,s.up,s.daylight);material.uniforms.fill.value=Number(s.fill)}
    field.refresh(s);wide.refresh(s);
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
      attrs.color.array[i]=.70*r/(.030+r);
    }
  }

  return {material,position,set,prepare,shade};
}
