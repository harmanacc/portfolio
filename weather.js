import * as T from "three";
import { scene, V, water, daylight } from "./world.js";

const lamp = document.querySelector("#lamp");
const beam = new T.SpotLight(0xfff4df, 0, 23, 0.32, 0.78, 1.45);
scene.add(beam, beam.target);
let lit = false;
lamp.onclick = () => {
  lit = !lit;
  lamp.setAttribute("aria-pressed", lit);
  lamp.querySelector("span").textContent = lit ? "Light on" : "Light off";
};
const rainGeo = new T.BufferGeometry(),
  drops = [];
for (let i = 0; i < 3000; i++) {
  const x = Math.random() * 32 - 16,
    y = Math.random() * 20,
    z = Math.random() * 32 - 16;
  drops.push(x, y, z, x + 0.055, y - 0.36, z);
}
rainGeo.setAttribute("position", new T.Float32BufferAttribute(drops, 3));
const rain = new T.LineSegments(
  rainGeo,
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      lampPath: water.material.uniforms.lampPath,
      lampOrigin: water.material.uniforms.lampOrigin,
      lit: water.material.uniforms.lit,
      t: { value: 0 },
      strength: { value: 0 },
      visibility: { value: 1 },
    },
    vertexShader: `uniform float visibility,t;varying float opacity;uniform vec3 lampPath[5],lampOrigin; uniform float lit;
 void main(){vec3 p=position;
 float offset=mod(float(gl_VertexID),2.);
 float h=mod(position.y+offset*.36-t*17.,20.);
 p.y=h-offset*.36-3.;
 p.x+=(10.-h)*.15;
 opacity=.29*(1.-smoothstep(6.,15.,length(p)));
 vec3 toDrop=(modelMatrix*vec4(p,1.)).xyz-lampOrigin;
 opacity*=visibility+lit*(2.*smoothstep(.94,.998,dot(normalize(toDrop),lampPath[0]))+.48*smoothstep(.94,.998,dot(normalize(toDrop),lampPath[3])));
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float strength;varying float opacity;
 void main(){gl_FragColor=vec4(.72,.8,.95,opacity*strength);}`,
  }),
);
scene.add(rain);
const flash = new T.DirectionalLight(0xb6d5ff, 0);
const bolt = new T.LineSegments(
  new T.BufferGeometry(),
  new T.LineBasicMaterial({ color: 0xf3fbff, fog: false }),
);
scene.add(bolt, flash);
function lightning(camera) {
  const pts = [];
  function fork(p, steps, step, drift) {
    for (let i = 0; i < steps; i++) {
      const q = p
        .clone()
        .add(
          new V(
            drift + (Math.random() - 0.5) * step * 1.7,
            -step,
            Math.random() - 0.5,
          ),
        );
      pts.push(p, q);
      if (steps > 30 && i % 8 === 3)
        fork(q, 12, 0.48, Math.random() > 0.5 ? 0.42 : -0.42);
      p = q;
    }
  }
  fork(new V(0, 32, 0), 48, 0.68, 0.03);
  bolt.geometry.dispose();
  bolt.geometry = new T.BufferGeometry().setFromPoints(pts);
  const angle =
    camera.rotation.y +
    (Math.random() - 0.5) * Math.min(1, camera.aspect * 0.7);
  bolt.position.set(
    camera.position.x - 34 * Math.sin(angle),
    0,
    camera.position.z - 34 * Math.cos(angle),
  );
  flash.position.copy(bolt.position).setY(23);
}
// A delayed crack followed by diffuse, low-frequency rolls.
function thunder(ctx) {
  if (ctx?.state !== "running") return;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const start = ctx.currentTime + 0.55 + Math.random() * 0.65;
  for (const [delay, cutoff, volume, duration] of [
    [0, 1900, 0.36, 0.42],
    [0.055, 240, 1.2, 3],
    [0.44, 115, 1.8, 5],
    [1.38, 85, 1.3, 4],
  ]) {
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      at = start + delay;
    src.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(52, at + duration);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.022 + delay * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(at);
    src.stop(at + duration);
  }
}
let next = 29,
  last = -100;
const forward = new V();
// Cross sections of illuminated mist, depth-tested against the world. Each
// section follows a slightly older direction as the light sweeps past.
const rays = water.material.uniforms.lampPath.value;
const origin = water.material.uniforms.lampOrigin.value;
const shaft = new T.InstancedMesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { clock: { value: 0 }, density: { value: 0 } },
    vertexShader: `
    varying vec2 offset;
    varying float depth;
    void main(){
      offset=position.xy;
      depth=float(gl_InstanceID)/35.;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    uniform float clock,density;
    varying vec2 offset;
    varying float depth;
    void main(){
      float radius=dot(offset,offset);
      float falloff=exp(-radius*4.)*(1.-smoothstep(.55,1.,radius));
      float fog=.86+.14*sin(depth*23.+clock*.7+offset.x*6.);
      gl_FragColor=vec4(1.,.89,.68,falloff*fog*density*(1.-depth)*.017);
    }`,
  }),
  36,
);
shaft.frustumCulled = false;
shaft.instanceMatrix.setUsage(T.DynamicDrawUsage);
scene.add(shaft);
const slice = new T.Object3D(),
  axis = new V(0, 0, 1),
  aim = new V(),
  offset = new V();
let lastFrame = 0,
  active = false;
function flashlight(camera, t, quiet, storm) {
  shaft.visible = lit && storm < 1;
  beam.intensity = lit ? 105 : 0;
  water.material.uniforms.lit.value = Number(lit);
  if (!lit) {
    active = false;
    return;
  }
  camera.getWorldDirection(forward);
  offset.set(0.26, -0.23, -0.08).applyQuaternion(camera.quaternion);
  origin.copy(camera.position).add(offset);
  forward.multiplyScalar(9).sub(offset).normalize();
  const elapsed = Math.max(0, t - lastFrame);
  const snap =
    quiet || !active || elapsed > 0.35 || forward.dot(rays[0]) < 0.25;
  active = true;
  lastFrame = t;
  for (let i = 0; i < rays.length; i++) {
    const weight = snap ? 1 : 1 - Math.exp(-elapsed / (0.032 + 0.056 * i));
    rays[i].lerp(forward, weight).normalize();
  }
  beam.position.copy(origin);
  beam.target.position.copy(origin).add(rays[0]);
  shaft.material.uniforms.clock.value = t;
  shaft.material.uniforms.density.value = 0.15 * (1 - storm);
  for (let i = 0; i < shaft.count; i++) {
    const u = i / (shaft.count - 1),
      distance = 0.53 + 15 * u * u;
    const lag = (1 - u) * 3.99,
      index = Math.floor(lag);
    aim.lerpVectors(rays[index], rays[index + 1], lag - index).normalize();
    slice.position.copy(origin).addScaledVector(aim, distance);
    slice.quaternion.setFromUnitVectors(axis, aim);
    slice.scale.setScalar(0.026 + distance * 0.245);
    slice.updateMatrix();
    shaft.setMatrixAt(i, slice.matrix);
  }
  shaft.instanceMatrix.needsUpdate = true;
}

export function weather(camera, t, quiet, ctx) {
  const storm = T.MathUtils.smoothstep(t, 18, 42);
  if (!quiet && t >= next) {
    lightning(camera);
    thunder(ctx);
    last = t;
    next = t + 8 + Math.random() * 10;
  }
  const age = t - last,
    glow = quiet || age > 1.5 ? 0 : Math.exp(-age * 5);
  bolt.visible = !quiet && age < 0.29;
  flash.intensity = glow * 8;
  rain.visible = !quiet && storm > 0;
  rain.position.copy(camera.position);
  rain.material.uniforms.t.value = t;
  rain.material.uniforms.strength.value = storm;
  rain.material.uniforms.visibility.value = 1 - storm * (1 - glow);
  flashlight(camera, t, quiet, storm);
  daylight(1 - storm * (1 - glow));
  lamp.classList.toggle("needed", storm > 0.36 && !lit);
}
