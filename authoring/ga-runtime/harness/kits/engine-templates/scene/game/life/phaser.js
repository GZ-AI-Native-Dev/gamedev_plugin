import { actorFrame, depthBasis } from './stage.js';

export function phaserStage(camera, project, mode = 'isometric') {
  const screen = (x, y) => camera.matrixCombined.transformPoint(x, y);
  const ground = (x, y, z) => {
    const p = project(x, y, z);
    return screen(p.x, p.y);
  };
  return {
    ground,
    actor(actor, sprite, headHeight) {
      const head = screen(sprite.x, sprite.y - headHeight);
      const foot = screen(sprite.x, sprite.y);
      const onScreen = head.x > 0 && head.x < camera.width && head.y < camera.height && foot.y > 0;
      return actorFrame(actor, head, foot.y - head.y, { visible: onScreen && sprite.visible && sprite.alpha > 0 });
    },
    depth(at) { return depthBasis(mode, ground, [...at, 0]); },
  };
}
