function rect(left, top, right, bottom) {
  return { left, top, right, bottom };
}

/** Project a world-space rectangle through a `phaser` 4 camera after its render pass. */
export function phaserTarget(scene, camera, bounds) {
  return () => {
    const box = bounds();
    if (!box || !camera.visible) return null;
    const canvas = scene.sys.game.canvas.getBoundingClientRect();
    const size = scene.scale.gameSize;
    const xScale = canvas.width / size.width, yScale = canvas.height / size.height;
    const { x, y, width, height } = box;
    const project = (x, y) => camera.matrixCombined.transformPoint(x, y);
    const corners = [project(x, y), project(x + width, y),
      project(x, y + height), project(x + width, y + height)];
    const xs = corners.map((point) => point.x), ys = corners.map((point) => point.y);
    const left = Math.max(camera.x, Math.min(...xs));
    const right = Math.min(camera.x + camera.width, Math.max(...xs));
    const top = Math.max(camera.y, Math.min(...ys));
    const bottom = Math.min(camera.y + camera.height, Math.max(...ys));
    if (right <= left || bottom <= top) return null;
    return rect(canvas.left + left * xScale, canvas.top + top * yScale,
      canvas.left + right * xScale, canvas.top + bottom * yScale);
  };
}

/** Centre a CSS-pixel rectangle on an Object3D rendered in a 3D renderer canvas. */
export function threeTarget(canvas, camera, object, { width = 44, height = 44 } = {}) {
  const point = camera.position.clone();
  return () => {
    for (let node = object; node; node = node.parent) if (!node.visible) return null;
    if (!camera.layers.test(object.layers)) return null;
    object.getWorldPosition(point);
    point.project(camera);
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) return null;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const x = box.left + (point.x + 1) * box.width / 2;
    const y = box.top + (1 - point.y) * box.height / 2;
    return rect(Math.max(box.left, x - width / 2), Math.max(box.top, y - height / 2),
      Math.min(box.right, x + width / 2), Math.min(box.bottom, y + height / 2));
  };
}
