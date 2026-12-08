// One camera pass. The five RGB samples are independent channel lookup curves.
const name = 'YardPost';
const fragment = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform vec2 uPixel;
uniform vec2 uViewport;
uniform vec2 uFx;
uniform vec3 uLut0, uLut1, uLut2, uLut3, uLut4;
varying vec2 outTexCoord;

vec3 highlights(vec2 xy) {
  return max(texture2D(uMainSampler, xy).rgb - vec3(.72), vec3(0.0));
}

void main() {
  vec2 uv = outTexCoord;
  vec4 base = texture2D(uMainSampler, uv);
  vec2 tap = uPixel * 4.0;
  vec3 bloom = highlights(uv + tap) + highlights(uv - tap)
    + highlights(uv + vec2(tap.x, -tap.y)) + highlights(uv + vec2(-tap.x, tap.y));
  vec3 index = clamp(base.rgb + bloom * uFx.x, 0.0, 1.0) * 4.0;
  vec3 grade = uLut0
    + (uLut1 - uLut0) * clamp(index, 0.0, 1.0)
    + (uLut2 - uLut1) * clamp(index - 1.0, 0.0, 1.0)
    + (uLut3 - uLut2) * clamp(index - 2.0, 0.0, 1.0)
    + (uLut4 - uLut3) * clamp(index - 3.0, 0.0, 1.0);
  vec2 frame = uv / uViewport;
  float edge = smoothstep(.15, .72, length(frame - vec2(.5)));
  gl_FragColor = vec4(grade * (1.0 - edge * uFx.y), base.a);
}
`;

export function postProcessing(Phaser, look) {
  class YardPost extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
    constructor(manager) {
      super(name, manager, null, fragment);
    }

    setupUniforms(controller, drawingContext) {
      const { width, height } = drawingContext;
      const uniforms = this.programManager;
      uniforms.setUniform('uPixel', [1 / width, 1 / height]);
      uniforms.setUniform('uViewport', [controller.camera.width / width, controller.camera.height / height]);
      uniforms.setUniform('uFx', [look.bloom, look.vignette]);
      look.lut.forEach((sample, index) => uniforms.setUniform('uLut' + index, sample));
    }
  }
  return { nodes: { [name]: YardPost }, attach(camera) {
    camera.filters.external.add(new Phaser.Filters.Controller(camera, name));
  } };
}
