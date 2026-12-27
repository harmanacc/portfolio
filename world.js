import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
export const scene = new T.Scene(),
  V = T.Vector3;
let seed = 43;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const range = (n) => (rand() - 0.5) * n;
const tau = Math.PI * 2;
export const time = { value: 0 },
  pulse = { value: new V(0, -100, 0) };
const noise = `
float hash(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float n(vec2 p){vec2 f=fract(p); f=f*f*(3.-2.*f);vec2 i=floor(p);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fb(vec2 p){return .53*n(p)+.26*n(p*2.2)+.13*n(p*4.6)+.08*n(p*10.);}
`;
const vertexShader = `varying vec3 w;
void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
function mesh(parent, g, m, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m);
  parent.add(o);
  o.position.set(x, y, z);
  return o;
}
function shader(code, extra = {}) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { day, t: time, impulse: pulse, ...extra },
    vertexShader,
    fragmentShader:
      "varying vec3 w;uniform float day,t;uniform vec3 impulse;" + noise + code,
  });
}
const day = { value: 1 };
const sky = mesh(
  scene,
  new T.SphereGeometry(350, 48, 32),
  shader(`
void main(){
vec3 d=normalize(w-cameraPosition);
vec2 p=d.xz/(.18+abs(d.y)) * 2.;
float cloud=fb(p+fb(p*2.+t*.008)+t*.006);
float l=.73-1.48*abs(d.y)+.65*(cloud-.5);
l+=.18*(fb(p*4.)-.5);
gl_FragColor=vec4(day*vec3(.95,.965,.95)*max(.065,l),1.);}`),
);
export const mirror = new T.WebGLRenderTarget(800, 500);
const hits = Array.from({ length: 6 }, () => new V(0, -100, 0));
let hit = 0;
export function splash(point, t) {
  hits[hit].set(point.x, t, point.z);
  hit = (hit + 1) % hits.length;
}
export const water = mesh(
  scene,
  new T.PlaneGeometry(420, 420),
  shader(
    `
uniform vec3 hits[6],lampPath[5],lampOrigin;
uniform float lit;
uniform sampler2D reflection;
uniform vec2 resolution;
void main(){
vec2 p=w.xz;float dist=length(p-cameraPosition.xz);
vec2 q=p*vec2(2.,13.);
float r=fb(q+vec2(t*.32,t*.92)+fb(q*.27-t*.24)*3.)-.5;
float k=exp(-abs(length(p-impulse.xz)-impulse.y)*3.);
float wave=0.;
for(int i=0;i<6;i++){
 float age=t-hits[i].y;
 float radius=length(p-hits[i].xz);
 float delta=radius-4.2*age;
 wave+=cos(14.*delta)*exp(-1.5*abs(delta)-.67*age);
}
r+=wave*.63;
vec2 uv=gl_FragCoord.xy/resolution;
uv.y=1.-uv.y;
vec3 c=texture2D(reflection,uv+vec2(r*.026,r*.16+k*.012)*min(1.,14./dist)).rgb;
float f=smoothstep(2.,32.,dist);
c*=.22+.7*f+r*.46;
c+=day*pow(max(0.,r+.44),6.)*.65;
c+=day*vec3(.72,.84,.94)*abs(wave);
if(lit>.5){
 // Residual highlights on the previous beam path break up on wave crests.
 vec3 ray=normalize(w-lampOrigin);
 float cone=0.;
 for(int j=0;j<5;j++){
   float alignment=dot(ray,lampPath[j]);
   cone+=exp((alignment-1.)*105.)*(.48-.07*float(j));
 }
 vec3 normal=normalize(vec3(.18*(n(q*.49+t*.32)-.5),1.,.58*r));
 vec3 reflectedRay=reflect(ray,normal);
 float spec=pow(max(0.,dot(reflectedRay,normalize(cameraPosition-w))),18.);
 float glints=smoothstep(.06,.34,r+.22*(n(q*2.)-.5));
 float rangeFade=1.-smoothstep(8.,34.,dist);
 c+=vec3(1.,.89,.66)*rangeFade*cone*(.16+.41*glints+spec*.85+.22*abs(wave));
}
c+=day*vec3(.85,.025,.01)*k*(.5+r);
gl_FragColor=vec4(c,1.);}`,
    {
      reflection: { value: mirror.texture },
      hits: { value: hits },
      lampOrigin: { value: new V() },
      lampPath: { value: Array.from({ length: 5 }, () => new V()) },
      lit: { value: 0 },
      resolution: { value: new T.Vector2() },
    },
  ),
);
water.rotation.x = -Math.PI / 2;
scene.fog = new T.FogExp2(0x94999c, 0.016);
const ambient = new T.HemisphereLight(0x959595, 0x222222, 0.46);
scene.add(ambient);
const horizon = new T.MeshBasicMaterial({
  color: 0x151515,
  side: T.DoubleSide,
});
const light = new T.DirectionalLight(0xfff6ed, 3.3);
light.position.set(-6, 8, 2);
scene.add(light);
const stone = new T.MeshStandardMaterial({
  color: 0x282727,
  roughness: 0.72,
  side: T.DoubleSide,
});
const black = new T.MeshBasicMaterial({ color: 0x090808, side: T.DoubleSide });
const red = new T.MeshBasicMaterial({
  color: 0xff2315,
  fog: false,
  side: T.DoubleSide,
});
function tube(parent, pts, r, m = black, segments = 40) {
  return mesh(
    parent,
    new T.TubeGeometry(new T.CatmullRomCurve3(pts), segments, r, 5),
    m,
  );
}
// Stacked, serrated ridges around the traversable basin
for (let j = 0; j < 4; j++) {
  const a = [],
    idx = [];
  let h = 0;
  for (let i = 0; i <= 1400; i++) {
    const u = (i * tau) / 1400,
      r = 63 + j * 15 + 4 * Math.sin(13 * u);
    h = h * 0.89 + range(1.7);
    const y =
      3 + j * 2.1 + h + 2 * Math.sin(u * 17 + j) + 3 * Math.sin(7 * u + 2 * j);
    for (let k = 0; k < 2; k++)
      a.push(Math.sin(u) * r, k ? y : -4, Math.cos(u) * r);
    const b = i * 2;
    if (i) idx.push(b - 2, b - 1, b, b, b - 1, b + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(a, 3));
  g.setIndex(idx);
  mesh(scene, g, horizon);
}
export const places = [
  [0, 0, "The Origin"],
  [38, 8, "Impulse"],
  [-12, -39, "Obsession"],
  [-36, 4, "Afterimage"],
];
const groups = places.map(([x, z]) => {
  let g = new T.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
});
const [origin, speed, loop, echo] = groups;
const skull = new T.Group();
origin.add(skull);
skull.position.y = 4.45;
const face = new T.Group();
skull.add(face);
face.rotation.set(0.17, -0.62, -0.12);
face.position.y = -1.45;
// Quantized scan, eroded to a ragged edge below the jaw
export async function loadFace() {
  const data = await (await fetch("/face.bin")).arrayBuffer();
  const g = new T.BufferGeometry(),
    p = new Float32Array(new Int16Array(data, 106104)).map((v) => v / 7000);
  for (let i = 0; i < p.length; i += 3) {
    const f = rand() ** 5 * (0.012 + Math.max(0, p[i] - 1) * 0.11);
    p[i] += f;
    p[i + 1] += f * 0.4;
    p[i + 2] += f;
  }
  const indices = new Uint16Array(data, 0, 53052),
    keep = [];
  for (let i = 0; i < indices.length; i += 3) {
    const k = indices[i] * 3;
    if (p[k + 1] > -0.93 + range(0.42) + Math.max(0, 1 - p[k + 2]) * 0.35)
      keep.push(...indices.subarray(i, i + 3));
  }
  g.setAttribute("position", new T.BufferAttribute(p, 3));
  g.setIndex(keep);
  g.computeVertexNormals();
  const rock = stone.clone();
  rock.color.set(0x514e4b);
  rock.roughness = 0.64;
  rock.onBeforeCompile = (shader) => {
    shader.uniforms.t = time;
    shader.uniforms.day = day;
    shader.vertexShader =
      "varying vec3 localP;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n localP=position;",
      );
    shader.fragmentShader =
      "varying vec3 localP;uniform float day,t;\n" +
      noise +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      vec2 stoneUV=localP.xy+localP.z*vec2(.46,.24);
      float grain=fb(stoneUV*16.);
      float pits=n(stoneUV*170.);
      float mineral=fb(stoneUV*3.7+grain*.24);
      diffuseColor.rgb*=.15+.67*mineral+.44*grain+.28*pits;
      float cut=abs(localP.y-1.565+.014*sin(localP.x*6.)+.024*(grain-.5));
      float mask=smoothstep(.75,1.22,localP.z);
      float width=.025+.009*sin(t*1.7)+.007*grain;
      float seam=mask*(1.-smoothstep(width,width+.009,cut));
      vec2 q=localP.xy+(.034*grain+.023*mineral);
      float vein=abs(q.x-1.09-.27*(q.y-1.56)+.04*sin(12.*q.y)+.035*sin(25.*q.y));
      float fork=abs(q.x-1.13+.56*(q.y-1.93)+.06*sin(12.*q.y));
      vein=min(vein,fork+.8*max(0.,1.93-q.y));
      float fault=(1.-smoothstep(.001,.011,vein))*mask*(1.-smoothstep(.2,1.22,cut));
      diffuseColor.rgb*=1.-fault*.95;
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
      float height=.005*grain+.0014*pits-.006*fault;
      vec3 a=cross(dy,normal), b=cross(normal,dx);
      float det=dot(dx,a);
      normal=normalize(max(abs(det),1e-10)*normal+sign(det)*(dFdx(height)*a+dFdy(height)*b));
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      float rim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=day*vec3(.17,.009,.003)*rim;
      outgoingLight+=day*vec3(1.,.008,.002)*(seam*1.8+mask*.39*exp(-cut*16.)+fault*.85*exp(-cut*3.));
      #include <opaque_fragment>`,
        );
  };
  mesh(face, g, rock);
}
mesh(origin, new T.RingGeometry(3.96, 4.24, 192), red, 0, 5.1, -4);
mesh(origin, new T.CircleGeometry(3.96, 192), black, 0, 5.1, -4.02);
const shards = new T.Group();
origin.add(shards);
shards.position.set(0, 5.1, -3.8);
for (let i = 0; i < 130; i++) {
  const a = rand() * tau,
    r = 4.45 + rand() ** 3 * 1.9;
  const sliver = mesh(
    shards,
    new T.OctahedronGeometry(1),
    stone,
    r * Math.cos(a),
    r * Math.sin(a),
    range(1.3),
  );
  sliver.scale.set(0.035 + rand() * 0.11, 0.22 + rand() ** 3 * 1.37, 0.14);
  sliver.rotation.z = a - Math.PI / 2;
}
for (let i = 0; i < 54; i++) {
  const a = rand() * tau,
    r = 3.6 + rand() * 5;
  const x = r * Math.cos(a),
    z = r * Math.sin(a) * 0.56 - 1.8;
  tube(
    skull,
    [
      new V(Math.cos(a), -0.8, -1),
      new V(x * 0.23, -2.45, z * 0.4),
      new V(x * 0.71, -3.35 + range(1.3), z * 0.72),
      new V(x, -5, z),
    ],
    0.012 + rand() ** 3 * 0.072,
    i % 13 ? stone : red,
    24,
  );
}
for (let i = 0; i < 90; i++) {
  let x = range(2.5),
    z = range(1.2) - 0.6;
  tube(
    skull,
    [
      new V(x, 0, z),
      new V(x, -1.65, z),
      new V(x + range(0.45), -2.1 - rand() * 2.5, z + range(0.4)),
    ],
    0.005 + rand() ** 3 * 0.032,
    black,
    16,
  );
}
const dummy = new T.Object3D();
function rocks(parent, count, place) {
  const o = new T.InstancedMesh(new T.DodecahedronGeometry(1), stone, count);
  parent.add(o);
  for (let i = 0; i < count; i++) {
    dummy.rotation.set(range(6), range(6), range(6));
    place(dummy, i);
    dummy.updateMatrix();
    o.setMatrixAt(i, dummy.matrix);
  }
}
rocks(skull, 1030, (d, i) => {
  const a = rand() * tau,
    r = 1.65 + rand() ** 3 * 4.6;
  d.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.86, range(2) - 1.15);
  d.scale.setScalar(0.014 + rand() ** 5 * (r < 2.4 ? 0.19 : 0.14));
});
rocks(scene, 1700, (d, i) => {
  const a = rand() * tau,
    r = 7 + rand() * 47;
  d.position.set(Math.cos(a) * r, -0.16, Math.sin(a) * r);
  const s = rand() ** 6 * 0.88 + 0.1;
  if (Math.abs(d.position.x) < 5 && d.position.z > 0) safe(d);
  else d.scale.set(s, s * 0.48, s * 1.36);
  function safe(d) {
    d.scale.setScalar(0.01);
  }
});
// Low islands use the same height function for the mesh and footsteps.
export function ground(x, z) {
  const r = Math.hypot(x, z);
  const relief =
    Math.sin(x * 0.48 + Math.sin(z * 0.6)) * Math.cos(z * 0.56) +
    0.26 * Math.cos(2 * x + z) +
    0.1 * Math.sin(4 * z);
  return Math.max(
    0,
    (relief - 0.09) * 0.93 * T.MathUtils.smoothstep(r, 14, 26) - 0.22,
  );
}
const land = new T.PlaneGeometry(112, 112, 220, 220);
land.rotateX(-Math.PI / 2);
const grid = land.attributes.position;
for (let i = 0; i < grid.count; i++) {
  const y = ground(grid.getX(i), grid.getZ(i));
  grid.setY(i, y > 0 ? y : -0.25);
}
land.computeVertexNormals();
const terrain = stone.clone();
terrain.onBeforeCompile = (s) => {
  s.vertexShader =
    "varying float heightY;\n" +
    s.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nheightY=position.y;",
    );
  s.fragmentShader =
    "varying float heightY;\n" +
    s.fragmentShader.replace(
      "#include <color_fragment>",
      "if(heightY<0.)discard;",
    );
};
mesh(scene, land, terrain);
// Impulse: a branching synapse suspended between two banks of exposed nerves.
const nerve = stone.clone(),
  fired = { value: 0 };
nerve.color.set(0x543a37);
nerve.onBeforeCompile = (s) => {
  s.uniforms.day = day;
  s.uniforms.t = time;
  s.uniforms.fired = fired;
  s.vertexShader =
    "varying vec3 nerveP;\n" +
    s.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nnerveP=position;",
    );
  s.fragmentShader =
    "varying vec3 nerveP;uniform float day,t,fired;\n" +
    s.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
 float dt=mod(t-fired,2.8)-.12*(nerveP.x+9.);
 float charge=exp(-abs(dt)*8.)+.52*exp(-abs(dt-.33)*12.);
 outgoingLight+=day*vec3(1.,.016,.006)*(.054+charge*3.);
 #include <opaque_fragment>`,
    );
};
function axon(start, dir, depth, radius) {
  const end = start.clone().add(dir);
  const mid = start
    .clone()
    .lerp(end, 0.52)
    .add(new V(range(0.63), range(0.68), range(0.8)));
  const branch = tube(speed, [start, mid, end], radius, nerve, 9);
  const p = branch.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = branch.geometry.attributes.uv.getX(i);
    const c = branch.geometry.parameters.path.getPointAt(f);
    const v = new V().fromBufferAttribute(p, i).lerp(c, 0.48 * f);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  if (depth)
    for (const s of [-1, 1]) {
      const next = dir
        .clone()
        .applyAxisAngle(new V(0, 0, 1), s * (0.24 + rand() * 0.57))
        .multiplyScalar(0.74);
      next.z += range(1.1);
      axon(end, next, depth - 1, radius * 0.55);
    }
}
for (const side of [-1, 1]) {
  const center = new V(side * 3.55, 4.1 + side * 0.59, 0);
  const body = mesh(
    speed,
    new T.SphereGeometry(1.05, 48, 32),
    nerve,
    ...center.toArray(),
  );
  const p = body.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new V().fromBufferAttribute(p, i);
    v.multiplyScalar(
      1 + 0.064 * Math.sin(v.x * 9 + v.y * 4) * Math.cos(v.z * 7),
    );
    p.setXYZ(i, v.x * 1.16, v.y, v.z);
  }
  body.geometry.computeVertexNormals();
  for (let j = 0; j < 11; j++) {
    const a = -1.68 + j * 0.336;
    axon(
      center,
      new V(side * Math.cos(a) * 2.36, Math.sin(a) * 2.36, range(2)),
      4,
      0.215,
    );
  }
  for (let j = 0; j < 19; j++) {
    const h = range(1.7);
    tube(
      speed,
      [
        center,
        new V(side * 2.5, 4.1 + h + side * 0.34, range(1.3)),
        new V(side * 1.53, 4.1 + h * 0.4, range(0.77)),
        new V(side * (0.48 + rand() * 0.6), 4.1 + h * 0.55, range(0.66)),
      ],
      0.025 + rand() * 0.055,
      nerve,
      18,
    );
  }
}
const arc = mesh(
  speed,
  new T.TubeGeometry(
    new T.LineCurve3(new V(-1, 0, 0), new V(1, 0, 0)),
    36,
    0.042,
    5,
  ),
  red,
  0,
  4.1,
);
const arcBase = arc.geometry.attributes.position.clone();
const discharge = new T.PointLight(0xff230e, 0, 10);
discharge.position.y = 4.1;
speed.add(discharge);

// Obsession: two flights keep returning to the same suspended door.
const stairs = new T.Group();
loop.add(stairs);
const stepGeo = new T.BoxGeometry(1.95, 0.145, 0.64);
const steps = new T.InstancedMesh(stepGeo, stone, 152);
stairs.add(steps);
for (let i = 0; i < 152; i++) {
  const a = i * 0.145 + (i >= 76 ? Math.PI : 0),
    h = (i % 76) * 0.132 - 0.62;
  dummy.position.set(Math.sin(a) * 3.12, h, Math.cos(a) * 3.12);
  dummy.rotation.set(0, a, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  steps.setMatrixAt(i, dummy.matrix);
}
const doorway = new T.Group();
loop.add(doorway);
doorway.position.y = 4.38;
for (const side of [-1, 1])
  mesh(doorway, new T.BoxGeometry(0.21, 5.18, 0.48), stone, side * 1.26, 0);
mesh(doorway, new T.BoxGeometry(2.73, 0.22, 0.48), stone, 0, 2.57);
mesh(doorway, new T.BoxGeometry(2.42, 5, 0.08), red, 0, 0, -0.14);
const hinge = new T.Group();
hinge.position.set(-1.16, 0, 0.08);
doorway.add(hinge);
mesh(hinge, new T.BoxGeometry(2.29, 4.98, 0.18), stone, 1.145, 0);
mesh(hinge, new T.SphereGeometry(0.084, 12, 8), red, 2.04, -0.21, 0.16);

const spill = new T.PointLight(0xff2310, 0, 7);
spill.position.set(0.8, 0.1, 0.7);
doorway.add(spill);
for (const y of [-1.15, 1.18]) {
  for (const x of [0.23, 2.03])
    mesh(hinge, new T.BoxGeometry(0.06, 1.89, 0.06), stone, x, y, 0.11);
  for (const s of [-1, 1])
    mesh(
      hinge,
      new T.BoxGeometry(1.86, 0.06, 0.06),
      stone,
      1.13,
      y + s * 0.92,
      0.11,
    );
}

// Afterimage: windblown burial cloths remember the visitor's last positions.
const fabric = stone.clone();
fabric.color.set(0xaaa5a0);
fabric.roughness = 0.91;
fabric.onBeforeCompile = (s) => {
  s.uniforms.day = day;
  s.vertexShader =
    "varying vec3 clothP;\n" +
    s.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nclothP=position;",
    );
  s.fragmentShader =
    noise +
    "varying vec3 clothP;uniform float day;\n" +
    s.fragmentShader
      .replace(
        "#include <color_fragment>",
        `
 vec2 p=clothP.xy;
 float grain=fb(p*16.);
 float voidMask=(1.-smoothstep(.77,1.04,length((p-vec2(.02,5.16))*vec2(3.92,2.38))+.25*(grain-.5)))*step(.04,clothP.z);
 float thread=abs(p.x-.11-.062*sin(p.y*3.)-.043*grain);
 diffuseColor.rgb*=.28+.68*grain;
 diffuseColor.rgb*=mix(.24,1.,smoothstep(.1,3.,p.y));
 `,
      )
      .replace(
        "#include <opaque_fragment>",
        `
 outgoingLight*=1.-voidMask;
 outgoingLight+=day*vec3(.86,.012,.004)*(1.-smoothstep(.005,.026,thread))*step(0.,clothP.z)*smoothstep(.3,3.,p.y);
 #include <opaque_fragment>`,
      );
};
const shroud = new T.SphereGeometry(1, 56, 58);
const cloth = shroud.attributes.position;
for (let i = 0; i < cloth.count; i++) {
  const u = shroud.attributes.uv.getX(i) * tau,
    v = shroud.attributes.uv.getY(i);
  const y = 5.7 * v,
    skirt = (1 - v) ** 2;
  const fold =
    (Math.sin(11 * u + v * 5) + 0.43 * Math.cos(19 * u - v * 7)) *
    (1 - 0.92 * T.MathUtils.smoothstep(v, 0.68, 0.95));
  const width =
    (0.36 +
      0.37 * T.MathUtils.smoothstep(0.86 - v, 0, 0.12) +
      skirt * 0.56 +
      fold * (0.044 + skirt * 0.15)) *
    Math.sqrt(Math.min(1, (1 - v) * 13));
  cloth.setXYZ(
    i,
    Math.cos(u) * width + skirt * 0.78,
    y + skirt * fold * 0.34,
    Math.sin(u) * width * 0.76 + skirt * 1.62,
  );
}
shroud.computeVertexNormals();
const procession = new T.InstancedMesh(shroud, fabric, 35);
echo.add(procession);
const trail = Array.from({ length: 35 }, () => new V());
let wake = -10,
  haunt = -10,
  previousT = 0;
export function interact(index, t, pos, dir) {
  if (index === 0) spark(pos, dir, t);
  if (index === 1) fired.value = t - 1.02;
  if (index === 2) wake = t;
  if (index === 3) haunt = t;
}
function updatePlaces(t, pos) {
  const beat = (t - fired.value) % 2.8;
  const power =
    Math.exp(-Math.abs(beat - 1.08) * 9) +
    0.52 * Math.exp(-Math.abs(beat - 1.41) * 12);
  discharge.intensity = day.value * power * 58;
  arc.scale.y = arc.scale.z = 0.72 + power * 1.45;
  const p = arc.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const j = Math.floor(i / 6),
      a = Math.floor(t * 14);
    p.setXYZ(
      i,
      arcBase.getX(i),
      arcBase.getY(i) +
        0.18 * Math.sin(j * 0.51 + a) +
        0.07 * Math.cos(j * 14 + a),
      arcBase.getZ(i) + 0.1 * Math.sin(j * 4 + a),
    );
  }
  p.needsUpdate = true;
  stairs.rotation.y = t * 0.21;
  const open = Math.exp(-Math.abs(t - wake - 0.4) * 0.82);
  hinge.rotation.y = -0.73 - open * 1.08;
  spill.intensity = day.value * (12 + open * 37);
  doorway.position.y = 4.36 + Math.sin(t * 0.9) * 0.18;
  const dt = Math.min(0.1, t - previousT);
  previousT = t;
  for (let i = 0; i < 35; i++) {
    const j = i % 7,
      k = Math.floor(i / 7);
    const surge = Math.exp(-Math.abs(t - haunt - i * 0.063) * 2.6);
    const point = trail[i];
    if (i === 0)
      point.set(
        (pos.x - echo.position.x) * 0.25,
        0,
        (pos.z - echo.position.z - 13) * 0.23,
      );
    else point.lerp(trail[i - 1], 1 - Math.exp(-dt * 6));
    const x = (j - 3) * 3.36 + Math.sin(i * 39) * 0.86;
    dummy.position.set(
      x + point.x,
      0.65 + 0.5 * Math.sin(t + i * 11) + surge * 1.4,
      point.z - k * 3.3 + Math.cos(i * 4.3) + surge * 3,
    );
    dummy.rotation.set(
      0.08 * Math.sin(i + t),
      Math.sin(i * 3.2 + t * 0.24) * 0.64,
      0.1 * Math.sin(t * 0.6 + i),
    );
    dummy.scale.setScalar(
      0.7 + 0.21 * Math.cos(i * 7.3) + (i === 3 ? 0.42 : 0),
    );
    dummy.updateMatrix();
    procession.setMatrixAt(i, dummy.matrix);
  }
  procession.instanceMatrix.needsUpdate = true;
}
// Bake static pieces sharing a material into one draw per group.
for (const group of [skull, shards, speed, loop, echo]) {
  for (const material of [stone, red, black, nerve]) {
    const parts = group.children.filter(
      (o) => o.material === material && !o.isInstancedMesh,
    );
    if (parts.length < 2) continue;
    const geometries = parts.map((part) => {
      part.updateMatrix();
      group.remove(part);
      return part.geometry.applyMatrix4(part.matrix);
    });
    mesh(group, mergeGeometries(geometries), material);
    geometries.forEach((g) => g.dispose());
  }
}
const dust = new T.BufferGeometry();
dust.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    Array.from({ length: 12000 }, () => range(48)),
    3,
  ),
);
const ash = new T.Points(
  dust,
  new T.PointsMaterial({ size: 0.024, color: 0x131111 }),
);
scene.add(ash);
export function animate(t, pos) {
  updatePlaces(t, pos);
  shards.rotation.z = t * 0.034;
  face.rotation.y = -0.62 + Math.sin(t * 0.26) * 0.045;

  time.value = t;
  skull.position.y = 4.45 + 0.078 * Math.sin(t * 0.75);
  ash.rotation.y = t * 0.013;
  ash.position.y = Math.sin(t * 0.5);
}
// Darkness lives in each light source, emissive material and atmospheric pass.
const fogBase = scene.fog.color.clone(),
  ridgeBase = horizon.color.clone(),
  redBase = red.color.clone(),
  blackBase = black.color.clone();
export function daylight(value) {
  day.value = value;
  const power = value * value;
  ambient.intensity = 0.46 * power;
  light.intensity = 3.3 * power;
  scene.fog.color.copy(fogBase).multiplyScalar(power);
  horizon.color.copy(ridgeBase).multiplyScalar(power);
  red.color.copy(redBase).multiplyScalar(power);
  black.color.copy(blackBase).multiplyScalar(power);
  ash.visible = value > 0.01;
  trace.material.color.set(0xff2919).multiplyScalar(power);
}
// One gesture grows an ephemeral, branching axon in the direction of travel.
const branches = new T.BufferGeometry();
const vertices = new T.BufferAttribute(new Float32Array(6 * 512), 3);
branches.setAttribute("position", vertices);
branches.setDrawRange(0, 0);
const trace = new T.LineSegments(
  branches,
  new T.LineBasicMaterial({
    color: 0xff2919,
    transparent: true,
    depthWrite: false,
  }),
);
trace.frustumCulled = false;
scene.add(trace);
let born = -10,
  total = 0;
export function spark(pos, dir, t) {
  born = t;
  const segments = [];
  function split(start, heading, count, size) {
    let a = start;
    for (let j = 0; j < count; j++) {
      const drift = new V(range(0.65), range(0.54), range(0.65));
      const b = a
        .clone()
        .addScaledVector(heading, size)
        .addScaledVector(drift, size);
      b.y = Math.max(0.08, b.y);
      segments.push([a, b]);
      if (size > 0.22 && j % 4 === 2) {
        const axis = heading.clone().applyAxisAngle(new V(0, 1, 0), range(2.5));
        axis.y += range(1.1);
        split(b, axis, 9, size * 0.62);
      }
      a = b;
    }
  }
  const start = pos.clone().addScaledVector(dir, 2.7);
  start.y = 1.24;
  split(start, dir, 32, 0.46);
  segments.sort(
    ([a], [b]) => a.distanceToSquared(start) - b.distanceToSquared(start),
  );
  total = 0;
  for (const pair of segments)
    for (const p of pair) vertices.setXYZ(total++, p.x, p.y, p.z);
  vertices.needsUpdate = true;
}
export function drawSpark(t) {
  const age = t - born;
  trace.visible = age < 1.45;
  trace.material.opacity = Math.min(1, 1.45 - age);
  branches.setDrawRange(
    0,
    2 * Math.floor(total * 0.5 * Math.min(1, age * 3.5)),
  );
}
