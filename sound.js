// A single two-second noise source feeds the rain, wind, splash and thunder.
// It is allocated only after the listener enables sound.
let ctx, noise, rain, wind, volume;
export async function toggleSound() {
  if (!ctx) {
    ctx = new AudioContext();
    volume = ctx.createGain();
    volume.gain.value = 0.68;
    volume.connect(ctx.destination);
    noise = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    for (const hz of [44, 44.3, 65.4, 87.5, 131.4]) {
      const o = ctx.createOscillator(),
        gain = ctx.createGain();
      o.frequency.value = hz;
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.04, ctx.currentTime + 1.6);
      o.connect(gain).connect(volume);
      o.start();
    }
    rain = bed("highpass", 1650);
    wind = bed("lowpass", 195);
    await ctx.resume();
  } else if (ctx.state === "running") await ctx.suspend();
  else await ctx.resume();
  return ctx.state === "running";
}
function bed(type, hz) {
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  source.buffer = noise;
  source.loop = true;
  filter.type = type;
  filter.frequency.value = hz;
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(volume);
  source.start();
  return gain.gain;
}
let adjustment = -1;
export function ambience(t, storm) {
  if (ctx?.state !== "running" || ctx.currentTime < adjustment) return;
  adjustment = ctx.currentTime + 0.15;
  wind.setTargetAtTime(
    (0.11 + storm * 0.23) * (0.76 + 0.24 * Math.sin(t * 0.69)),
    ctx.currentTime,
    0.5,
  );
  rain.setTargetAtTime(0.048 * storm, ctx.currentTime, 0.34);
}
function rumble(delay, cutoff, level, duration, end) {
  const at = ctx.currentTime + delay;
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  src.buffer = noise;
  src.loop = true;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, at);
  filter.frequency.exponentialRampToValueAtTime(end, at + duration);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, at + 0.022 + delay * 0.11);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  src.connect(filter).connect(gain).connect(volume);
  src.start(at, Math.random());
  src.stop(at + duration);
}
export function thunder() {
  if (ctx?.state !== "running") return;
  const lag = 0.55 + Math.random() * 0.65;
  for (const [delay, hz, gain, seconds] of [
    [0, 1900, 0.36, 0.42],
    [0.055, 240, 1.2, 3],
    [0.44, 115, 1.8, 5],
    [1.38, 85, 1.3, 4],
  ])
    rumble(lag + delay, hz, gain, seconds, 52);
}
let last = -1;
export function accent(index) {
  if (ctx?.state !== "running" || ctx.currentTime - last < 0.16) return;
  last = ctx.currentTime;
  if (index < 0) {
    rumble(0, 950, 0.29, 0.58, 165);
    rumble(0.09, 2100, 0.11, 0.34, 380);
    return;
  }
  const [start, end, duration] = [
    [108, 32, 2.1],
    [1160, 60, 0.36],
    [128, 53, 2.6],
    [282, 196, 1.85],
  ][index];
  for (let i = 0; i < 3; i++) {
    const o = ctx.createOscillator(),
      gain = ctx.createGain(),
      at = last + i * 0.087;
    o.type = index === 2 ? "triangle" : "sine";
    o.frequency.setValueAtTime(start * (1 + i * 0.499), at);
    o.frequency.exponentialRampToValueAtTime(
      end * (1 + i * 0.505),
      at + duration,
    );
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.085 / (i + 1), at + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    o.connect(gain).connect(volume);
    o.start(at);
    o.stop(at + duration);
  }
}
