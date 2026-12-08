const button = document.querySelector('button');
const gl = document.querySelector('canvas').getContext('webgl2');
const program = gl.createProgram();

function attachShader(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  gl.attachShader(program, shader);
}
attachShader(gl.VERTEX_SHADER, `#version 300 es
  void main() {
    float offset = float(gl_InstanceID) / 16.0 - 0.75;
    gl_Position = vec4(offset, offset, 0.0, 1.0);
    gl_PointSize = 1.0;
  }`);
attachShader(gl.FRAGMENT_SHADER, `#version 300 es
  precision mediump float;
  out vec4 pixel;
  void main() { pixel = vec4(1.0, 0.72, 0.47, 1.0); }`);
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
gl.useProgram(program);

const payloadReady = fetch('./heavy.bin').then((response) => {
  if (!response.ok) throw new Error('Missing oversized fixture asset');
  return response.arrayBuffer();
});
const readyDelay = new Promise((resolve) => setTimeout(resolve, 2500));
let storm = false;
let stormFrames = 0;
let residentBytes = 0;
let counters = { drawCalls: 0, instances: 0, textureBytes: 0 };
window.__GA__ = {
  version: 1,
  state: () => ({ storm }),
  legalActions: () => [{ id: 'storm' }, { id: 'wait', idle: true }],
};
window.__GA_PERF__ = () => counters;

button.addEventListener('click', (event) => {
  if (!event.isTrusted) return;
  storm = true;
});

function allocateStormTextures() {
  const textures = [];
  for (let i = 0; i < 5; i++) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 2048, 2048);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Could not allocate fixture texture');
    textures.push(texture);
  }
  window.fixtureTextures = textures;
  residentBytes = textures.length * 2048 * 2048 * 4;
}

function draw() {
  let drawCalls = 0;
  let instances = 0;
  gl.clearColor(storm ? 0.5 : 0.2, 0.12, 0.28, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (storm) stormFrames++;
  if (stormFrames === 5) allocateStormTextures();
  const count = stormFrames === 5 ? 420 : 1;
  for (let i = 0; i < count; i++) {
    gl.drawArraysInstanced(gl.POINTS, 0, 1, 25);
    drawCalls++;
    instances += 25;
  }
  counters = { drawCalls, instances, textureBytes: residentBytes };
  if (stormFrames >= 5) {
    const finish = performance.now() + 48;
    while (performance.now() < finish) {
      // Simulate a sustained main-thread effect that starves animation frames.
    }
  }
  requestAnimationFrame(draw);
}
draw();
await Promise.all([payloadReady, readyDelay]);
requestAnimationFrame(() => {
  button.disabled = false;
  performance.mark('ga:first-playable-frame');
});
