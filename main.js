import { toggleSound, accent } from "./sound.js";
import { weather } from "./weather.js";
import * as T from "three";
import {
  scene,
  V,
  water,
  mirror,
  loadFace,
  places,
  animate,
  pulse,
  spark,
  drawSpark,
  splash,
  interact,
  ground,
} from "./world.js";
const $ = (s) => document.querySelector(s);
const canvas = $("canvas"),
  dialog = $("dialog");
let quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
$("#help").onclick = () => dialog.showModal();
$("#close").onclick = () => dialog.close();
function motion() {
  $("#motion").textContent = quiet ? "Motion off" : "Motion on";
}
motion();
$("#motion").onclick = () => {
  quiet = !quiet;
  motion();
};
$("#sound").onclick = async () => {
  const on = await toggleSound();
  $("#sound span").textContent = on ? "Sound on" : "Sound off";
  $("#sound").setAttribute("aria-pressed", on);
};
const camera = new T.PerspectiveCamera(48, 1, 0.06, 480),
  reflected = camera.clone();
const keys = new Set(),
  pos = camera.position;
let yaw = 0,
  pitch = 0.116,
  current = 0,
  travel,
  drag,
  target,
  clock = 0,
  previous = 0;
function jump(i) {
  invalidate();
  current = (i + 4) % 4;
  const [x, z, name] = places[current];
  $("#index").textContent = "0" + (current + 1);
  $("#name").textContent = name;
  target = null;
  travel = {
    from: pos.clone(),
    to: new V(x, 2.2, z + (innerWidth < 650 ? 19 : 13)),
    start: performance.now(),
    yaw: yaw % (2 * Math.PI),
    pitch,
  };
  if (Math.abs(travel.yaw) > Math.PI)
    travel.yaw -= Math.sign(travel.yaw) * 2 * Math.PI;
}
$("#home").onclick = () => jump(0);
$("#next").onclick = () => jump(current + 1);
$("#prev").onclick = () => jump(current - 1);
function impulse() {
  pulse.value.set(pos.x, 0, pos.z);
  if (!quiet) spark(pos, new V(-Math.sin(yaw), 0.045, -Math.cos(yaw)), clock);
}
onkeydown = (e) => {
  if (dialog.open || e.metaKey || e.ctrlKey) return;
  if (e.code === "KeyF" && !e.repeat) $("#lamp").click();
  if (e.code === "ArrowRight") jump(current + 1);
  if (e.code === "ArrowLeft") jump(current - 1);
  if (/^Key[WASD]$/.test(e.code)) {
    if (!keys.size) impulse();
    travel = target = null;
  }
  keys.add(e.code);
};
onkeyup = (e) => keys.delete(e.code);
onblur = () => {
  keys.clear();
  drag = null;
};
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  travel = target = null;
  drag = { x: e.clientX, y: e.clientY, yaw, pitch, at: performance.now() };
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 5) drag.moved = true;
  yaw = drag.yaw + dx * 0.004;
  pitch = T.MathUtils.clamp(drag.pitch + dy * 0.003, -1.3, 1.3);
};
canvas.onpointercancel = () => (drag = null);
canvas.onpointerup = (e) => {
  if (drag && !drag.moved && performance.now() - drag.at < 330) {
    const dir = new V(
      (2 * e.clientX) / innerWidth - 1,
      1 - (2 * e.clientY) / innerHeight,
      0.4,
    )
      .unproject(camera)
      .sub(pos)
      .normalize();
    accent(dir.y < -0.01 ? -1 : current);
    if (!quiet && dir.y < -0.01)
      splash(pos.clone().addScaledVector(dir, -pos.y / dir.y), clock);
    if (!quiet && (dir.y >= -0.01 || current !== 0))
      interact(current, clock, pos, dir);
    if (dir.y >= -0.01) {
      drag = null;
      return;
    }
    target = pos.clone().addScaledVector(dir, -pos.y / dir.y);
    target.y = pos.y;
  }
  drag = null;
};
function move(now, dt) {
  if (travel) {
    const a = quiet ? 1 : Math.min(1, (now - travel.start) / 1550),
      s = a * a * (3 - 2 * a);
    pos.lerpVectors(travel.from, travel.to, s);
    pos.y += Math.sin(s * Math.PI) * 6;
    yaw = travel.yaw * (1 - s);
    pitch = T.MathUtils.lerp(travel.pitch, 0.116, s);
    if (a === 1) {
      travel = null;
      pulse.value.set(pos.x, 0, pos.z);
    }
  } else {
    const forward =
      keys.has("KeyW") || (drag && now - drag.at > 330 && !drag.moved);
    const v = target
      ? target.clone().sub(pos).setY(0)
      : new V(
          +keys.has("KeyD") - keys.has("KeyA"),
          0,
          +keys.has("KeyS") - Number(!!forward),
        ).applyAxisAngle(new V(0, 1, 0), yaw);
    if (target && v.length() <= dt * (keys.has("ShiftLeft") ? 10 : 4)) {
      pos.x = target.x;
      pos.z = target.z;
      target = null;
      v.setScalar(0);
    }
    if (v.lengthSq()) {
      pos.addScaledVector(v.normalize(), dt * (keys.has("ShiftLeft") ? 10 : 4));
      if (pos.length() > 56) {
        pos.setY(0).setLength(55.9);
        target = null;
      }
      if (pulse.value.y > 16) impulse();
    }
    pos.y = T.MathUtils.damp(pos.y, 2.2 + ground(pos.x, pos.z), 12, dt);
    let nearest = current,
      best = Infinity;
    places.forEach(([x, z], i) => {
      const distance = Math.hypot(x - pos.x, z - pos.z);
      if (distance < best) {
        nearest = i;
        best = distance;
      }
    });
    if (nearest !== current && best < 11) {
      current = nearest;
      $("#index").textContent = "0" + (current + 1);
      $("#name").textContent = places[current][2];
    }
  }
  pulse.value.y += dt * 9;
  camera.rotation.set(pitch, yaw, 0, "YXZ");
}
let invalid = true;
function invalidate() {
  invalid = true;
}
for (const event of [
  "pointerdown",
  "pointermove",
  "pointerup",
  "click",
  "keydown",
  "visibilitychange",
])
  document.addEventListener(event, invalidate, { passive: true });
async function start() {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "low-power",
  });
  // Adapt slowly to sustained load. Hysteresis prevents resize churn and
  // preserves full resolution during short spikes such as shader compilation.
  let scale = 1,
    frames = 0,
    windowTime = 0;
  function resize() {
    invalidate();
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.65, 1920 / w, Math.sqrt(1800000 / (w * h))) *
        scale,
    );
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    reflected.projectionMatrix.copy(camera.projectionMatrix);
    mirror.setSize(
      Math.ceil(canvas.width * 0.39),
      Math.ceil(canvas.height * 0.39),
    );
    water.material.uniforms.resolution.value.set(canvas.width, canvas.height);
  }
  document.addEventListener("visibilitychange", () => {
    previous = 0;
  });
  canvas.addEventListener("webglcontextrestored", invalidate);
  onresize = resize;
  resize();
  pos.set(0, 2.2, innerWidth < 650 ? 19 : 13);
  await loadFace();
  document.body.classList.add("ready");
  renderer.setAnimationLoop((now) => {
    const elapsed = previous ? (now - previous) * 0.001 : 0;
    const dt = Math.min(0.1, elapsed);
    previous = now;
    if (document.hidden) return;
    if (
      quiet &&
      !invalid &&
      !travel &&
      !target &&
      !keys.size &&
      !drag &&
      Math.abs(pos.y - 2.2 - ground(pos.x, pos.z)) < 0.001
    )
      return;
    invalid = false;
    if (!quiet) clock += Math.min(1, elapsed);
    if (!quiet && elapsed > 0 && elapsed < 1) {
      frames++;
      windowTime += elapsed;
      if (windowTime > 2.5) {
        const fps = frames / windowTime;
        const next =
          fps < 35
            ? Math.max(0.68, scale - 0.12)
            : fps > 55
              ? Math.min(1, scale + 0.06)
              : scale;
        if (next !== scale) {
          scale = next;
          resize();
        }
        frames = 0;
        windowTime = 0;
      }
    }
    move(now, dt);
    // With every source extinguished the result is exactly black. Keep
    // simulating the walker and lightning timer, but skip both GPU passes.
    const dark = weather(camera, clock, quiet);
    if (dark) {
      renderer.clear();
      return;
    }
    animate(clock, pos);
    drawSpark(quiet ? clock + 10 : clock);
    reflected.position.copy(pos);
    reflected.position.y *= -1;
    reflected.rotation.set(-pitch, yaw, 0, "YXZ");
    // Only the portion below the horizon can sample the mirrored view.
    const horizon =
      0.5 - Math.tan(pitch) * 0.5 * camera.projectionMatrix.elements[5];
    if (horizon < 1) {
      const bottom = Math.floor(mirror.height * Math.max(0, horizon - 0.14));
      mirror.scissorTest = true;
      mirror.scissor.set(0, bottom, mirror.width, mirror.height - bottom);
      water.visible = false;
      renderer.setRenderTarget(mirror);
      renderer.render(scene, reflected);
      water.visible = true;
      renderer.setRenderTarget(null);
    }
    renderer.render(scene, camera);
  });
}
start().catch((err) => {
  console.error(err);
  canvas.hidden = true;
  $("footer").hidden = true;
  $("footer").style.display = "none";
});
