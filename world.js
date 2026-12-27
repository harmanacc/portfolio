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
    uniforms: { t: time, impulse: pulse, ...extra },
    vertexShader,
    fragmentShader:
      "varying vec3 w;uniform float t;uniform vec3 impulse;" + noise + code,
  });
}
const sky = mesh(
  scene,
  new T.SphereGeometry(350, 48, 32),
  shader(`
void main(){
vec3 d=normalize(w-cameraPosition);
vec2 p=d.xz/(.18+abs(d.y)) * 2.;
float cloud=fb(p+fb(p*2.+t*.008)+t*.006);
float l=.85-1.45*abs(d.y)+.65*(cloud-.5);
l+=.18*(fb(p*4.)-.5);
gl_FragColor=vec4(vec3(.95,.965,.95)*max(.065,l),1.);}`),
);
export const mirror = new T.WebGLRenderTarget(800, 500);
export const water = mesh(
  scene,
  new T.PlaneGeometry(420, 420),
  shader(
    `
uniform sampler2D reflection;
uniform vec2 resolution;
void main(){
vec2 p=w.xz;float dist=length(p-cameraPosition.xz);
vec2 q=p*vec2(2.,13.);
float r=fb(q+vec2(t*.32,t*.92)+fb(q*.27-t*.24)*3.)-.5;
float k=exp(-abs(length(p-impulse.xz)-impulse.y)*3.);
vec2 uv=gl_FragCoord.xy/resolution;
uv.y=1.-uv.y;
vec3 c=texture2D(reflection,uv+vec2(r*.026,r*.16+k*.012)*min(1.,14./dist)).rgb;
float f=smoothstep(2.,32.,dist);
c*=.22+.7*f+r*.46;
c+=pow(max(0.,r+.44),6.)*.65;
c+=vec3(.85,.025,.01)*k*(.5+r);
gl_FragColor=vec4(c,1.);}`,
    {
      reflection: { value: mirror.texture },
      resolution: { value: new T.Vector2() },
    },
  ),
);
water.rotation.x = -Math.PI / 2;
scene.fog = new T.FogExp2(0xb7b9b7, 0.016);
scene.add(new T.HemisphereLight(0x959595, 0x222222, 0.46));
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
  mesh(
    scene,
    g,
    new T.MeshBasicMaterial({ color: 0x151515, side: T.DoubleSide }),
  );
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
    const f = rand() ** 5 * (0.045 + Math.max(0, p[i] - 1) * 0.17);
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
  rock.color.set(0x484544);
  rock.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec3 localP;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n localP=position;",
      );
    s.fragmentShader =
      "varying vec3 localP;\n" +
      noise +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 vec2 uv=localP.xy+localP.z*.42;
 float f=fb(uv*12.);
 diffuseColor.rgb*=.18+1.9*f*f+step(.79,n(uv*160.))*.46;
 float slit=abs(localP.y-1.62+.095*f+.04*cos(localP.x*4.));
 if(slit<.025&&localP.z>1.)discard;`,
      );
  };
  mesh(face, g, rock);
  const seam = mesh(face, new T.SphereGeometry(1, 48, 24), red, 0, 1.56, 1.38);
  seam.scale.set(1.38, 0.043, 0.83);
}
const disc = mesh(origin, new T.CircleGeometry(4.35, 128), red, 0, 5.3, -4);
for (let i = 0; i < 113; i++) {
  const sign = i % 2 ? 1 : -1,
    x = sign * (3 + rand() * 15),
    y = range(3),
    z = range(5) - 1;
  const a = rand() * 2.8 - 1.1;
  const points = [
    new V(sign * 0.8, a, 0),
    new V(sign * 2, a + range(2), z * 0.4),
    new V(x * 0.55, y - 1, z),
    new V(x, -4.8, z + range(3)),
  ];
  if (i % 4 === 0) points[3].y = range(6) + 2;
  tube(skull, points, 0.003 + rand() ** 5 * 0.031, i % 12 === 0 ? red : black);
}
for (let i = 0; i < 90; i++) {
  let x = range(3),
    z = range(2);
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
  d.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.86, range(3) - 0.9);
  d.scale.setScalar(0.014 + rand() ** 5 * (r < 2.4 ? 0.29 : 0.14));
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
// A corridor of vertebrae, an orbital cage and a grove of suspended needles
for (let i = 0; i < 28; i++) {
  const z = 5 - i * 0.85,
    h = 5 + Math.sin(i * 0.43) * 1.4;
  for (const s of [-1, 1]) {
    tube(
      speed,
      [
        new V(s * 4, -0.5, z),
        new V(s * 3.7, h * 0.6, z),
        new V(s * 2, h, z - 0.7),
        new V(s * 0.25, h + 1, z - 1.6),
      ],
      0.16,
      i % 7 === 5 ? red : stone,
    );
  }
}
for (let i = 0; i < 17; i++) {
  const ring = mesh(
    loop,
    new T.TorusGeometry(3.4 + i * 0.12, 0.048, 7, 120),
    i % 6 === 0 ? red : black,
    0,
    4.4,
  );
  ring.rotation.set(range(2), range(2), range(2));
}
mesh(loop, new T.SphereGeometry(2.45, 48, 36), black, 0, 4.4);
for (let i = 0; i < 210; i++) {
  const a = rand() * tau,
    r = 3 + rand() * 10,
    h = 3 + rand() * 11;
  const spike = mesh(
    echo,
    new T.ConeGeometry(0.1 + rand() * 0.28, h, 6),
    i % 19 ? stone : red,
    r * Math.cos(a),
    h * 0.5 + rand() * 2,
    r * Math.sin(a),
  );
  spike.rotation.z = Math.PI + range(0.28);
}
// Bake static pieces sharing a material into one draw per group.
for (const group of [skull, speed, loop, echo]) {
  for (const material of [stone, red, black]) {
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
export function animate(t) {
  time.value = t;
  skull.position.y = 4.45 + 0.078 * Math.sin(t * 0.75);
  ash.rotation.y = t * 0.013;
  ash.position.y = Math.sin(t * 0.5);
  loop.rotation.y = t * 0.18;
  echo.position.y = Math.sin(t) * 0.4;
  disc.material.color.setRGB(1, 0.013 + 0.005 * Math.sin(t * 2), 0.006);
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
