import { sample, W, H } from '../_shared/sample.mjs';
import { layer, line, shape, rect, oval } from '../_shared/draw.mjs';
import { canvasTheme } from './style-pack/recipes.mjs';
import tokens from './style-pack/tokens.mjs';

const dark = tokens.palette.ink;
const light = tokens.palette.surface;
const mirrors = [[239,324], [489,324], [489,166], [726,166]];
const source = [239,440];
const target = [726,383];
const winState = [1,1,1,0];

function housing(g, x, y, halfWidth, halfHeight, thickness = 3) {
  const cut = 15;
  shape(g, [
    [x-halfWidth+cut,y-halfHeight], [x+halfWidth-cut,y-halfHeight],
    [x+halfWidth,y-halfHeight+cut], [x+halfWidth,y+halfHeight-cut],
    [x+halfWidth-cut,y+halfHeight], [x-halfWidth+cut,y+halfHeight],
    [x-halfWidth,y+halfHeight-cut], [x-halfWidth,y-halfHeight+cut],
  ], dark, light, thickness);
}

function subjectShade(g, x, y, w, h) {
  canvasTheme(tokens, g).dither(x, y, w, h, .38, 3, 'surface');
}

function monochrome(sprite, cutout = false) {
  return layer(sprite.naturalWidth, sprite.naturalHeight, g => {
    g.drawImage(sprite, 0, 0);
    const image = g.getImageData(0, 0, g.canvas.width, g.canvas.height);
    const colors = [dark, light].map(hex => hex.slice(1).match(/../g).map(byte => parseInt(byte, 16)));
    const { data, width, height } = image;
    if (cutout) {
      const clear = (x, y) => {
        if (x < 0 || x >= width || y < 0 || y >= height) return;
        const i = (y * width + x) * 4;
        if (!data[i+3] || data[i+1] <= 95) return;
        data[i+3] = 0;
        clear(x-1,y); clear(x+1,y); clear(x,y-1); clear(x,y+1);
      };
      for (let x = 0; x < width; x++) { clear(x, 0); clear(x, height-1); }
      for (let y = 1; y < height-1; y++) { clear(0, y); clear(width-1, y); }
    }
    for (let i = 0; i < data.length; i += 4) {
      const [r, green, b] = data.subarray(i, i + 3);
      if (green > r * 1.45 && green > b * 1.45 && r < 95) data[i+3] = 0;
      data.set(colors[Number((green > 95) !== cutout)], i);
    }
    g.putImageData(image, 0, 0);
  });
}

sample({
  words: {
    en: { title:'Mirror Array', hint:'Turn the mirrors to send light to the receiver.', win:'Receiver online', mirrors:['Mirror one','Mirror two','Mirror three','Mirror four'] },
    'zh-CN': { title:'镜面阵列', hint:'翻转镜片，把光束送到接收器。', win:'接收器已启动', mirrors:['一号镜片','二号镜片','三号镜片','四号镜片'] },
  },
  images: { explorer:'explorer.png', step:'step.png', relic:'relic.png' },
  goal: 4,
  hitFile: 'assets/style-monochrome-dither/contact.ogg',
  setup(api) {
    const g = api.canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    const explorer = monochrome(api.sprites.explorer, true);
    const step = monochrome(api.sprites.step, true);
    const relic = monochrome(api.sprites.relic);
    const bg = layer(W, H, c => {
      rect(c, 0, 0, W, H, dark);
      for (const x of [104, 826]) {
        shape(c, [[x,157],[x+15,121],[x+30,111],[x+30,482],[x+16,508],[x,507]], light);
        line(c, [[x+9,164],[x+9,468]], dark, 3);
      }
      line(c, [[96,162],[122,104],[842,104],[866,158]], light, 3);
      line(c, [[104,506],[856,506]], light, 4);
      line(c, [[139,518],[821,518]], light, 2);
      for (const x of [157, 775]) {
        rect(c, x, 113, 31, 5, light);
        rect(c, x+7, 122, 17, 3, light);
      }
      housing(c, ...source, 51, 42);
      subjectShade(c, source[0]-31, source[1]+17, 62, 13);
      oval(c, ...source, 24, 24, light);
      oval(c, ...source, 12, 12, dark);
      housing(c, ...target, 55, 60, 4);
      subjectShade(c, target[0]-36, target[1]+33, 72, 13);
      c.imageSmoothingEnabled = false;
      c.drawImage(relic, target[0]-43, target[1]-47, 86, 86);
    });
    const state = [0,0,0,1];
    const escapes = [[138,324], [489,495], [138,166], [726,109]];
    let glow = -9;
    let lit = 0;
    mirrors.forEach(([x,y],i) => api.button(api.labels.mirrors[i], x, y, () => {
      state[i] ^= 1;
      glow = api.time;
      lit = 0;
      while (lit < state.length && state[lit] === winState[lit]) lit++;
      api.progress(lit);
    }, { text:false, width:108, height:99 }));

    return (t, still) => {
      g.drawImage(bg, 0, 0);
      const walking = !still && t-glow < .4 && Math.floor(t*9)%2;
      const actorX = 376 + Math.min(lit, 4) * 44;
      g.drawImage(walking ? step : explorer, actorX-64, 373, 128, 128);
      const path = [source, ...mirrors.slice(0,lit+1), lit === 4 ? target : escapes[lit]];
      line(g, path, dark, 13);
      line(g, path, light, 5);
      if (!still) {
        g.setLineDash([5, 22]);
        g.lineDashOffset = -t * 39;
        line(g, path, dark, 2);
        g.setLineDash([]);
      }
      for (const [i,[x,y]] of mirrors.entries()) {
        housing(g, x, y, 51, 47, i <= lit ? 4 : 2);
        subjectShade(g, x-33, y+25, 66, 13);
        const tilt = state[i] ? -1 : 1;
        line(g, [[x-28,y-tilt*24],[x+28,y+tilt*24]], light, 11);
        line(g, [[x-25,y-tilt*24-2],[x+25,y+tilt*24-2]], dark, 2);
        oval(g, x, y, 5, 5, dark, light, 2);
      }
      if (lit === 4) {
        oval(g, ...target, 28, 28, light, dark, 3);
        oval(g, ...target, 13, 13, dark);
        if (!still && t-glow < .7) {
          const radius = 29 + (t-glow) * 37;
          oval(g, ...target, radius, radius, null, light, 3);
        }
      }
    };
  },
});
