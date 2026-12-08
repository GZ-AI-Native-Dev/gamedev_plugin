import { point } from './layout.js';
import { depth, softShadow } from './world.js';
import { lit } from './lookdev.js';

const keyFace = [-.66, -.26, .41];

function shape(g, fill, ink, draw, weight = 1.5) {
  g.beginPath();
  draw(g);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (ink) {
    g.strokeStyle = ink;
    g.lineWidth = weight;
    g.stroke();
  }
}

function stroke(g, color, width, ...points) {
  g.beginPath();
  points.forEach(([x, y], index) => index ? g.lineTo(x, y) : g.moveTo(x, y));
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = color;
  g.stroke();
}

function head(g, role, skin, gear, glare, ink) {
  shape(g, skin, ink, (p) => {
    p.moveTo(-12, -8); p.quadraticCurveTo(0, -16, 13, -6);
    p.lineTo(12, 8); p.lineTo(7, 15); p.lineTo(-3, 16);
    p.quadraticCurveTo(-12, 10, -12, -8);
  });
  if (role === 'keeper') {
    shape(g, gear, ink, (p) => {
      p.moveTo(-17, -2); p.lineTo(-13, -11); p.quadraticCurveTo(-2, -22, 11, -16);
      p.lineTo(17, -5); p.lineTo(21, -1); p.lineTo(3, 1); p.lineTo(-11, -1);
    }, 2);
    stroke(g, glare, 2, [-11, -10], [-5, -14], [6, -15]);
    stroke(g, ink, 3, [-11, 4], [3, 4], [11, 3]);
    stroke(g, glare, 1.5, [-9, 3], [-4, 3]);
    stroke(g, ink, 2, [0, 12], [7, 11]);
  } else if (role === 'courier') {
    shape(g, gear, ink, (p) => {
      p.moveTo(-16, 5); p.quadraticCurveTo(-21, -22, -4, -24);
      p.quadraticCurveTo(15, -22, 15, -7); p.lineTo(7, -10);
      p.lineTo(-5, -9); p.lineTo(-7, -1); p.lineTo(-5, 13);
    }, 2);
    stroke(g, glare, 2, [-14, -10], [-12, -16], [-6, -20]);
    stroke(g, ink, 2.6, [-2, 2], [0, 2]);
    stroke(g, ink, 2.6, [7, 0], [9, 0]);
  } else {
    shape(g, gear, ink, (p) => {
      p.moveTo(-17, 0); p.quadraticCurveTo(-17, -22, -1, -23);
      p.quadraticCurveTo(13, -23, 17, -5); p.lineTo(21, -2);
      p.lineTo(14, 1); p.lineTo(-4, -1);
    }, 2);
    stroke(g, glare, 2.5, [-11, -6], [-12, -14], [-4, -20]);
    shape(g, ink, null, (p) => {
      p.moveTo(-12, 1); p.lineTo(15, 0); p.lineTo(11, 8); p.lineTo(-8, 7);
    });
    stroke(g, glare, 1.7, [-8, 3], [2, 3], [6, 2]);
  }
}

function inks(look, light, role) {
  return {
    ink: look.ink,
    cloth: lit(look, light, role === 'keeper' ? 'metal' : 'fabric', keyFace, .05),
    trim: lit(look, light, 'fabric', keyFace, .25),
    skin: lit(look, light, 'concrete', keyFace, .43),
    gear: lit(look, light, role === 'courier' ? 'fabric' : 'enamel', keyFace, .18),
    glare: look.materials.enamel[4],
  };
}

function figure(g, role, pose, step, look, light) {
  const { ink, cloth, trim, skin, gear, glare } = inks(look, light, role);
  const act = pose === 'act', walk = pose === 'walk';
  const swing = walk ? Math.sin(step * Math.PI / 4) : 0;
  const lift = walk ? -Math.abs(swing) * 3 : [0, -1, -2, -1][step % 4];
  const build = role === 'keeper' ? 1.15 : role === 'courier' ? .88 : 1;
  g.save();
  g.translate(49, 101);
  g.scale(build, build);
  const legs = [[-9, -7 + swing * 11, Math.max(swing, 0)], [8, 9 - swing * 10, Math.max(-swing, 0)]];
  for (const [hip, foot, rise] of legs) {
    stroke(g, ink, 13, [hip, -39 + lift], [foot - 1, -14 - rise * 4], [foot, -4 - rise * 8]);
    stroke(g, cloth, 9, [hip, -41 + lift], [foot - 1, -15 - rise * 4]);
    stroke(g, trim, 2, [hip - 2, -38 + lift], [foot - 3, -18 - rise * 4]);
    stroke(g, ink, 8, [foot - 3, -4 - rise * 8], [foot + 6, -4 - rise * 8]);
    stroke(g, trim, 2, [foot - 3, -1 - rise * 8], [foot + 6, -1 - rise * 8]);
  }
  g.translate(0, lift);
  const leftHand = [-23 - 5 * swing, -38 + 5 * swing];
  const rightHand = act ? [role === 'keeper' ? 33 : 30, role === 'keeper' ? -61 - step * 1.4 : -46 - step]
    : [21 + swing * 7, -38 - swing * 4];
  const arm = (start, elbow, hand) => {
    stroke(g, ink, 12, start, elbow, hand);
    stroke(g, cloth, 8, start, elbow, hand);
    stroke(g, trim, 2, start, elbow);
    stroke(g, skin, 7, hand, [hand[0] + 1, hand[1] + 1]);
  };
  arm([-12, -60], [-22, -50], leftHand);
  // Wide tool coat, narrow satchel and safety vest give three different silhouettes.
  const hem = role === 'keeper' ? -26 : -35;
  shape(g, cloth, ink, (p) => {
    p.moveTo(-14, -64); p.quadraticCurveTo(-6, -71, 10, -65); p.lineTo(18, -57);
    p.lineTo(role === 'keeper' ? 18 : 13, hem); p.lineTo(-15, hem - 2); p.lineTo(-18, -52);
  }, 2.3);
  if (role === 'operator') {
    stroke(g, trim, 7, [-10, -62], [-6, -44], [-7, -38]);
    stroke(g, trim, 7, [8, -62], [4, -45], [5, -38]);
    stroke(g, glare, 2, [-13, -45], [11, -44]);
  } else if (role === 'keeper') {
    stroke(g, trim, 4, [-12, -61], [-1, -51], [10, -62]);
    stroke(g, glare, 2, [-14, -35], [11, -33]);
    stroke(g, ink, 1.3, [0, -49], [0, -30]);
  } else {
    stroke(g, ink, 6, [9, -63], [1, -52], [-12, -43]);
    stroke(g, gear, 3, [9, -63], [1, -52], [-12, -43]);
    shape(g, gear, ink, (p) => {
      p.moveTo(-23, -45); p.lineTo(-9, -47); p.lineTo(-7, -33); p.lineTo(-21, -29);
    });
  }
  arm([13, -59], [act ? 25 : 21, -51 + swing * 2], rightHand);
  g.translate(0, -76);
  head(g, role, skin, gear, glare, ink);
  g.restore();
}

function frame(scene, role, pose, step, look, light, phase) {
  const key = `crew-${phase}-${role}-${pose}-${step}`;
  if (!scene.textures.exists(key)) {
    const image = scene.textures.createCanvas(key, 98, 126);
    figure(image.context, role, pose, step, look, light);
    image.refresh();
  }
  return key;
}

export function portrait(canvas, role, look, light) {
  const g = canvas.getContext('2d');
  const { ink, cloth, skin, gear, glare } = inks(look, light, role);
  g.fillStyle = cloth;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.save();
  g.translate(23, 24);
  g.scale(.92, .92);
  head(g, role, skin, gear, glare, ink);
  g.restore();
}

export class Crew {
  constructor(scene, role, look) {
    this.scene = scene;
    this.role = role;
    this.look = look;
    this.sprite = scene.add.image(0, 0, '__WHITE').setOrigin(.5, 101 / 126);
    this.shadow = scene.add.image(0, 0, softShadow(scene)).setScale(.67, .52);
  }

  draw(actor, map, light, phase, animate) {
    const { at, facing, state, age } = actor;
    const foot = point(map, ...at);
    const gaze = point(map, at[0] + facing[0], at[1] + facing[1]);
    const walking = state === 'walk';
    const working = ['work', 'react', 'celebrate', 'fail'].includes(state);
    const pose = working ? 'act' : walking ? 'walk' : 'idle';
    const time = animate ? age : 0;
    const step = walking ? Math.floor(time / 79) % 8 : Math.floor(time / 162) % 4;
    const impact = animate ? Math.max(0, 1 - age / 350) : 1;
    const hop = state === 'celebrate' && animate ? 12 * Math.abs(Math.sin(age / 95)) * impact : 0;
    const slope = state === 'fail' ? -.16 : state === 'react' ? -.09 : state === 'work' ? .09 : 0;
    if (Math.abs(gaze.x - foot.x) > .3) this.sprite.setFlipX(gaze.x < foot.x);
    this.sprite.setPosition(foot.x, foot.y - hop).setDepth(depth(map, ...at))
      .setTexture(frame(this.scene, this.role, pose, step, this.look, light, phase))
      .setRotation(slope * impact).setScale(map ? .79 : 1);
    this.shadow.setPosition(foot.x + 7, foot.y + 3).setDepth(-5);
    return foot;
  }
}
