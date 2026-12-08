import { Cast } from './life/cast.js';
import { Dialogue, lifeWitness, makeBubble } from './life/stage.js';
import { phaserStage } from './life/phaser.js';
import { Crew, portrait } from './crew.js';
import { activeBay, bays, HEIGHT, point, route, sectors, stations, WIDTH } from './layout.js';
import { clamp, lightFor, lookFor } from './lookdev.js';
import { postProcessing } from './post.js';
import { ceremonyFor, makeSound, particles, shake } from './staging.js';
import { beaconTexture, buildSite, clearRelays, depth, pigment, relayTexture } from './world.js';

function loadPhaser() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.onload = () => resolve(window.Phaser);
    script.onerror = () => reject(new Error('Cannot load the bundled 2D scene runtime'));
    script.src = new URL('./vendor/phaser-4.2.1.min.js', import.meta.url);
    document.head.append(script);
  });
}

const { kernel: K, query, seed } = window.GAYard;
const fast = query.get('fast') === '1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const look = lookFor(query.get('look'), getComputedStyle(document.documentElement));
const shaded = query.get('renderer') === 'webgl';
const sound = makeSound();
const byId = (id) => document.getElementById(id);
const stage = byId('stage');
const hotspots = byId('hotspots');
const bubble = byId('bubble');
const stamp = byId('stamp');
const sides = ['upper', 'lower'];
const walkStops = [[3.01, 3.87], [4.18, 4.31], [6.57, 4.02], [8.1, 4.43], [10.6, 4.26]];


const [t, Phaser] = await Promise.all([window.GAI18n, loadPhaser()]);
const witness = lifeWitness();
window.__GA_LIFE__ = witness.read;
const post = shaded ? postProcessing(Phaser, look) : null;

// The first frame reconciles the latest snapshot, including any early resets or steps.
let pending = { snap: true, reset: true };
K.on((kind, action) => {
  pending = { kind, action, snap: kind !== 'step' || Boolean(pending?.snap),
    reset: kind === 'reset' || Boolean(pending?.reset) };
});

class YardScene extends Phaser.Scene {
  constructor() { super('yard'); }

  create() {
    this.camera = this.cameras.main;
    const webgl = this.game.renderer.type === Phaser.WEBGL;
    stage.dataset.renderer = webgl ? 'webgl' : 'canvas';
    if (!webgl) stage.classList.add('canvas');

    this.map = query.get('view') === 'map';
    this.buttons = new Map();
    this.target = { x: 0, y: 0, zoom: 1 };
    this.view = { ...this.target };
    this.userZoom = 1;
    this.life = 0;
    this.relays = Array.from({ length: bays.length }, () => sides.map(() =>
      this.add.image(0, 0, '__WHITE').setOrigin(.5, 101 / 136)));
    this.signal = this.add.image(0, 0, beaconTexture(this, look)).setDepth(1600);
    this.traces = this.add.graphics().setDepth(-6);
    this.sparks = this.add.graphics().setDepth(2000);
    this.gesture = this.add.graphics().setDepth(2100);
    this.operator = new Crew(this, 'operator', look);
    this.keeper = new Crew(this, 'keeper', look);
    this.courier = new Crew(this, 'courier', look);
    this.cast = new Cast([
      { id: 'operator', role: 'player', at: [0, 0], speed: 10 },
      { id: 'keeper', at: [0, 0], speed: 9 },
      { id: 'courier', at: [0, 0], speed: 8 },
    ], { route });
    this.dialogue = new Dialogue();
    this.speech = makeBubble(bubble, {
      t, portrait: (canvas, speaker) => portrait(canvas, speaker, look, this.light),
    });
    this.speech.bind(this.dialogue);

    this.bindControls();
    this.bindEditorPlacement();
    this.camera.on(Phaser.Cameras.Scene2D.Events.POST_RENDER, () => this.layout());
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
      byId('locate').parentElement.inert = false;
      stage.dataset.detail = 'base';
      this.game.events.once(Phaser.Core.Events.PRE_STEP, () => {
        this.decorateSites = true;
        this.site.finish();
        if (webgl) post.attach(this.camera);
        this.game.events.once(Phaser.Core.Events.POST_RENDER, () => { stage.dataset.detail = 'full'; });
      });
    });
  }

  get animated() { return !fast && !reducedMotion.matches; }

  sync(change) {
    const S = K.S;
    const bay = activeBay(S);
    const old = this.bay;
    const status = K.api.status();
    const phase = K.api.phase();
    const newRoom = old?.room !== bay.room;
    const instant = change.snap || newRoom || !this.animated;
    const outcomeChanged = this.status !== status;
    this.bay = bay;
    this.status = status;
    if (change.reset) this.userZoom = 1;
    if (change.snap || outcomeChanged || old?.index !== bay.index) this.clearCeremony();
    if (change.snap) this.actionCue = null;

    const last = S.history.at(-1);
    const at = stations(bay.at);
    const previousIndex = S.done - (status === 'lost' && S.failed ? 0 : 1);
    const previous = S.bays[previousIndex];
    const playerAt = previous?.room === bay.room && last
      ? stations(bays[previousIndex - bay.first])[sides[last.side]]
      : at.player;
    const planted = playerAt === at.player ? playerAt
      : [playerAt[0] - .65, playerAt[1] + .55];
    if (change.snap) {
      this.cast.reset();
      this.dialogue.clear();
    }
    this.cast.send('operator', planted, { object: 'relay', instant });
    this.cast.send('keeper', at.keeper, { object: 'watch post', instant });
    if (instant) {
      this.courierIndex = (S.turn + bay.room) % walkStops.length;
      const courierAt = S.turn === 0 ? [at.keeper[0] + 1.4, at.keeper[1] - .72]
        : walkStops[this.courierIndex];
      this.cast.send('courier', courierAt, { object: 'dispatch lane', instant });
      this.nextPatrol = this.life + 3800;
    }
    if (S.turn === 0 && !fast && change.snap) {
      this.dialogue.say([
        { speaker: 'keeper', to: 'courier', key: 'keeper.start', duration: 2300 },
        { speaker: 'courier', to: 'keeper', key: 'life.reply' },
      ]);
    }

    this.phase = status === 'playing' ? phase : status;
    this.light = lightFor(phase, status);
    const count = S.bays.filter((station) => station.room === bay.room).length;
    if (!this.site || newRoom || outcomeChanged) this.refreshSite(count);
    this.refreshRelays(count);
    this.syncHud();
    this.syncButtons();
    if (change.snap || outcomeChanged || old?.index !== bay.index) this.focusBay();

    if (change.snap || !change.action) return;
    const { id, side } = change.action;
    const pose = status === 'won' || S.events.some((event) => event.kind === 'commission') ? 'celebrate'
      : status === 'lost' || (side !== undefined && !last?.linked) ? 'fail'
      : id === 'wait' || id === 'talk' ? 'react' : 'work';
    const target = side === undefined ? 'keeper' : stations(old?.room === bay.room ? old.at : bay.at)[id];
    this.cast.cue('operator', pose, { action: id, look: target });
    this.cast.cue('keeper', pose === 'work' ? 'react' : pose === 'react' ? 'work' : pose,
      { action: id, look: 'operator' });
    if (id === 'talk') {
      this.dialogue.say([
        { speaker: 'keeper', to: 'operator', key: S.keeper.line },
        { speaker: 'operator', to: 'keeper', key: 'life.acknowledge' },
      ], { replace: true });
      this.actionCue = { kind: 'talk', since: this.life };
      if (!fast) sound.play([245, 330], .13);
    } else if (side !== undefined) {
      this.dialogue.say([{ speaker: 'keeper', to: 'operator', key: S.keeper.line }],
        { replace: status !== 'playing' });
      this.actionCue = {
        kind: 'latch', at: stations(old?.room === bay.room ? old.at : bay.at)[id],
        since: this.life, fault: !last?.linked,
      };
      if (!fast && !S.events.length && !outcomeChanged) sound.play(last?.linked ? [326] : [116], .15);
    }
    if (!fast && outcomeChanged && status !== 'playing') {
      this.celebrate(status, sectors[bay.room].gate);
    } else if (!fast && S.events.some((event) => event.kind === 'commission')) {
      this.celebrate('commission', [bay.at[0] + .12, bay.at[1] + .18]);
    }
  }

  refreshSite(count) {
    this.site?.destroy();
    this.count = count;
    this.site = buildSite(this, this.map, look, this.light, this.bay.room, count, this.status);
    if (this.decorateSites) this.site.finish();
    this.relays.flat().forEach((sprite) => sprite.setTexture('__WHITE'));
    clearRelays(this);
  }

  refreshRelays(count) {
    const S = K.S;
    const { index, first } = this.bay;
    const energized = this.status !== 'lost';
    const color = pigment(look.materials.live[energized ? 4 : 1]);
    this.traces.clear();
    for (let i = 0; i < bays.length; i++) {
      const [u, v] = bays[i];
      const at = stations(bays[i]);
      const active = first + i === index && this.status === 'playing';
      const record = S.history[first + i];
      for (const [side, id] of sides.entries()) {
        const sprite = this.relays[i][side];
        sprite.setVisible(i < count);
        if (i >= count) continue;
        const [x, y] = at[id];
        const p = point(this.map, x, y);
        const live = first + i < S.done && record?.linked && side === record.side;
        const mode = active ? 'active' : live ? 'live' : record ? 'idle' : 'sealed';
        const across = mode === 'sealed' ? 0 : Number(S.aligned[first + i] !== side);
        sprite.setPosition(p.x, p.y).setDepth(depth(this.map, x + .34, y + .36))
          .setTexture(relayTexture(this, this.map, look, this.light, mode, across));
      }
      if (i >= count || first + i >= S.done) continue;
      const contact = point(this.map, u, v);
      const linked = record?.linked;
      this.traces.fillStyle(color, linked ? .78 : .35).fillCircle(contact.x, contact.y, 4);
      const [x, y] = at[sides[record?.side ?? 0]];
      const terminal = point(this.map, x, y);
      this.traces.lineStyle(linked ? 3 : 1.4, color, linked ? .82 : .41)
        .lineBetween(contact.x, contact.y, terminal.x, terminal.y);
      if (i === 0) continue;
      const previous = point(this.map, ...bays[i - 1]);
      this.traces.lineStyle(2, color, .78).lineBetween(previous.x, previous.y, contact.x, contact.y);
    }
  }

  syncHud() {
    const { done, turn, maxTurns, bays: board } = K.S;
    const terminal = this.status !== 'playing';
    byId('counter').textContent = terminal ? t(`ending.${this.status}`) : t('hud.progress', {
      sector: t(`sector.${K.api.phase()}`), bay: String(done + 1).padStart(2, '0'), total: board.length,
    });
    byId('charge').textContent = t('hud.charge', { charge: String(Math.max(0, maxTurns - turn)).padStart(2, '0') });
    byId('charge').style.setProperty('--level', (1 - turn / maxTurns) * 100 + '%');
    byId('sectors').dataset.active = this.bay.room;
    byId('sectors').dataset.status = this.status;
    byId('restart').hidden = !terminal;
    byId('view').setAttribute('aria-pressed', String(this.map));
  }

  syncButtons() {
    this.actions = K.api.legalActions();
    const ids = new Set(this.actions.map((action) => action.id));
    for (const [id, button] of this.buttons) {
      if (ids.has(id)) continue;
      button.remove();
      this.buttons.delete(id);
    }
    for (const action of this.actions) {
      if (this.buttons.has(action.id)) continue;
      const button = document.createElement('button');
      button.className = 'ga-button';
      button.type = 'button';
      button.dataset.gaAction = action.id;
      const label = t(`action.${action.id}`);
      if (action.at) {
        button.className = 'hotspot ' + action.at;
        button.dataset.gaWorldObject = action.at;
        button.setAttribute('aria-label', label);
        const mark = document.createElement('i');
        mark.setAttribute('aria-hidden', 'true');
        button.append(mark);
        hotspots.append(button);
      } else {
        button.textContent = label;
        byId('global-actions').append(button);
      }
      this.buttons.set(action.id, button);
    }
  }

  focusBay() {
    const { width, height } = this.camera;
    const center = point(this.map, ...this.bay.at);
    const mobile = width < 640;
    this.target.x = center.x * (mobile ? 1 : .45);
    this.target.y = center.y * (mobile ? .94 : .28) - (mobile ? 30 : 27) * Math.min(1, height / 600);
  }

  clearCeremony() {
    this.ceremony = null;
    stamp.hidden = true;
    stamp.style.removeProperty('--impact');
  }

  celebrate(kind, at) {
    this.ceremony = { kind, at, start: this.life, ...ceremonyFor[kind] };
    stamp.dataset.result = kind;
    stamp.textContent = t(`stamp.${kind}`);
    stamp.hidden = false;
    sound.play(this.ceremony.notes, .39);
  }

  bindEditorPlacement() {
    if (query.get('editor') !== '1' || parent === window) return;
    let editorOrigin, placement;
    const pin = this.add.circle(0, 0, 12, 0xf4c66d).setDepth(3100).setStrokeStyle(2, pigment(look.ink)).setVisible(false);
    const send = (type, extra) => parent.postMessage({ type, version: 1, ...extra }, editorOrigin);
    const positionPin = () => {
      if (!placement) return;
      const { x, y } = point(this.map, placement.record.x, placement.record.y);
      pin.setPosition(x, y);
    };
    this.events.on(Phaser.Scenes.Events.PRE_UPDATE, positionPin);
    window.addEventListener('message', (event) => {
      if (event.source !== parent || !/^http:\/\/127\.0\.0\.1:\d+$/.test(event.origin) || event.data?.version !== 1) return;
      if (event.data.type === 'ga-editor:hello') {
        editorOrigin = event.origin;
        send('ga-editor:ready', { picks: ['tile'] });
      }
      if (event.origin === editorOrigin && event.data.type === 'ga-editor:mode') {
        const { pick, record } = event.data;
        placement = pick === 'tile' && Number.isSafeInteger(record?.x) && Number.isSafeInteger(record?.y) ? event.data : null;
        pin.setVisible(Boolean(placement));
      }
    });
    const surface = byId('world');
    surface.addEventListener('pointerdown', (event) => {
      if (placement) event.stopPropagation();
    }, true);
    surface.addEventListener('click', (event) => {
      if (!placement) return;
      event.stopPropagation();
      const rect = stage.getBoundingClientRect();
      const camera = this.camera;
      const viewX = (event.clientX - rect.left) * camera.width / rect.width;
      const viewY = (event.clientY - rect.top) * camera.height / rect.height;
      const world = camera.matrixCombined.applyInverse(viewX, viewY);
      const zero = point(this.map, 0, 0);
      const east = point(this.map, 1, 0);
      const south = point(this.map, 0, 1);
      const dx = world.x - zero.x, dy = world.y - zero.y;
      const a = east.x - zero.x, b = south.x - zero.x;
      const c = east.y - zero.y, d = south.y - zero.y;
      const det = a * d - b * c;
      const x = Math.round((d * dx - b * dy) / det);
      const y = Math.round((a * dy - c * dx) / det);
      if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) {
        send('ga-editor:pick', { request: placement.request, point: { x, y } });
      }
    }, true);
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && placement) send('ga-editor:cancel', { request: placement.request });
    });
  }

  bindControls() {
    document.body.addEventListener('pointerdown', () => { if (!fast) sound.unlock(); }, { once: true });
    document.body.addEventListener('keydown', () => { if (!fast) sound.unlock(); }, { once: true });
    document.body.addEventListener('click', (event) => {
      const id = event.target.closest('[data-ga-action]')?.dataset.gaAction;
      if (id) K.api.step(id);
    });
    byId('restart').onclick = () => K.api.reset(seed);
    byId('locate').onclick = () => { this.clearCeremony(); this.focusBay(); };
    byId('view').onclick = () => {
      this.map = !this.map;
      this.clearCeremony();
      this.refreshSite(this.count);
      this.refreshRelays(this.count);
      this.focusBay();
      this.syncHud();
      Object.assign(this.view, this.target);
    };
    byId('zoom-out').onclick = () => this.zoom(1 / 1.22);
    byId('zoom-in').onclick = () => this.zoom(1.22);
    stage.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom(event.deltaY > 0 ? 1 / 1.12 : 1.12, event.offsetX, event.offsetY);
    }, { passive: false });

    let drag;
    stage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      this.clearCeremony();
      stage.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    stage.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      this.target.x = clamp(this.target.x - (event.clientX - drag.x) / this.camera.zoom, -660, 660);
      this.target.y = clamp(this.target.y - (event.clientY - drag.y) / this.camera.zoom, -415, 415);
      drag.x = event.clientX;
      drag.y = event.clientY;
    });
    stage.addEventListener('lostpointercapture', (event) => {
      if (drag?.id === event.pointerId) drag = null;
    });
  }

  zoom(factor, x = this.camera.width / 2, y = this.camera.height / 2) {
    this.clearCeremony();
    const next = clamp(this.userZoom * factor, .62, 1.85);
    const ratio = 1 - this.userZoom / next;
    this.target.x += (x - this.camera.width / 2) * ratio / this.camera.zoom;
    this.target.y += (y - this.camera.height / 2) * ratio / this.camera.zoom;
    this.userZoom = next;
  }

  update(time, delta) {
    const dt = Math.min(delta, 44);
    if (!fast) this.life += Math.min(delta, 100);
    this.cast.advance(Math.min(delta, 100));
    const beforeLine = this.dialogue.active;
    this.dialogue.advance(this.drawnAt === undefined ? 0 : Math.max(0, time - this.drawnAt));
    this.drawnAt = time;
    const update = pending;
    if (update) {
      pending = null;
      this.sync(update);
    }
    const { width, height } = this.camera;
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.focusBay();
    }
    const base = Math.min(1.17, width / (width < 640 ? 455 : 1310), height / 690);
    const elapsed = this.ceremony ? this.life - this.ceremony.start : 0;
    if (this.ceremony && elapsed >= this.ceremony.duration) this.clearCeremony();
    const c = this.ceremony;
    const rest = Math.min(1, elapsed / (c?.duration ?? 1));
    const lift = c && this.animated ? Math.min(1, elapsed / 210) * clamp((1 - rest) * 3) : 0;
    const subject = c ? point(this.map, ...c.at, 34) : this.target;
    const ease = this.animated && !update?.snap ? 1 - Math.exp(-dt / 113) : 1;
    const centerX = this.target.x + (subject.x - this.target.x) * lift * .48;
    const centerY = this.target.y + (subject.y - this.target.y) * lift * .48;
    this.view.x += (centerX - this.view.x) * ease;
    this.view.y += (centerY - this.view.y) * ease;
    this.view.zoom += (base * this.userZoom * (1 + lift * (c?.punch ?? 0)) - this.view.zoom) * ease;
    const offset = c && this.animated ? shake(elapsed, c.trauma) : { x: 0, y: 0 };
    this.camera.setZoom(this.view.zoom).centerOn(this.view.x + offset.x, this.view.y + offset.y);
    this.site.scenery.setPosition(width / 2, height / 2)
      .setDisplaySize(Math.max(width / this.view.zoom, 2130), Math.max(height / this.view.zoom, 1340));

    const isPlaying = this.status === 'playing';
    const animLife = this.animated ? this.life : 0;
    if (isPlaying && this.animated && this.life > this.nextPatrol) {
      this.courierIndex = (this.courierIndex + 1) % walkStops.length;
      this.cast.send('courier', walkStops[this.courierIndex],
        { object: 'dispatch lane', lane: 'dispatch' });
      this.nextPatrol = this.life + 2200;
    }
    const cue = this.actionCue;
    const age = cue ? this.life - cue.since : Infinity;
    const act = !!cue && age < 710;
    const line = this.dialogue.active;
    if (line && line !== beforeLine && line.kind === 'exchange') {
      this.cast.cue(line.speaker, 'work', { look: line.to, duration: 730,
        action: this.cast.get(line.speaker).clip?.action });
      this.cast.lookAt(line.to, line.speaker);
    }
    const draw = (crew) => crew.draw(this.cast.get(crew.role), this.map, this.light, this.phase, this.animated);
    draw(this.operator);
    this.keeperFoot = draw(this.keeper);
    draw(this.courier);

    const [u, v] = this.bay.at;
    const factor = this.animated ? (.5 + .5 * Math.sin(animLife / 175)) : .65;
    const signal = point(this.map, u, v, 5);
    this.signal.setPosition(signal.x, signal.y).setAlpha(.56 + .44 * factor)
      .setScale(.62 + .16 * factor).setVisible(isPlaying);
    this.drawEffects(c, elapsed, act && !fast ? cue : null, age);
  }

  drawEffects(ceremony, elapsed, cue, age) {
    this.sparks.clear();
    this.gesture.clear();
    if (ceremony && this.animated) {
      const p = point(this.map, ...ceremony.at, 32);
      particles(this.sparks, p.x, p.y, elapsed, ceremony.particles,
        pigment(look.materials[ceremony.kind === 'lost' ? 'fault' : 'live'][4]), ceremony.kind === 'lost');
      stamp.style.setProperty('--impact', 1 + .21 * Math.max(0, 1 - elapsed / 154));
    }
    if (!cue) return;
    const color = pigment(look.materials[cue.fault ? 'fault' : 'live'][4]);
    if (cue.kind === 'talk') {
      const { x, y } = this.keeperFoot;
      const pulse = 13 + Math.min(age, 260) / 9;
      this.gesture.lineStyle(2.5, color, clamp((710 - age) / 450));
      this.gesture.strokeEllipse(x, y - 6, pulse * 2, pulse * .76);
      this.gesture.lineBetween(x + 16, y - 82, x + 24, y - 92);
      this.gesture.lineBetween(x + 24, y - 76, x + 34, y - 78);
    } else if (!ceremony && this.animated) {
      const p = point(this.map, ...cue.at, 35);
      particles(this.sparks, p.x, p.y, age, cue.fault ? 17 : 11, color, cue.fault);
      const radius = 10 + age / 15;
      this.gesture.lineStyle(2, color, clamp(1 - age / 270))
        .strokeEllipse(p.x, p.y + 22, radius * 3, radius * 1.3);
    }
  }

  layout() {
    const { matrixCombined, zoom, width, height } = this.camera;
    const screen = (x, y) => matrixCombined.transformPoint(x, y);
    for (const action of this.actions) {
      if (!action.at) continue;
      const button = this.buttons.get(action.id);
      const p = action.at === 'keeper'
        ? { x: this.keeperFoot.x, y: this.keeperFoot.y - (this.map ? 37 : 51) }
        : point(this.map, ...stations(this.bay.at)[action.at], 31);
      const { x, y } = screen(p.x, p.y);
      const size = Math.max(44, Math.min(90, (action.at === 'keeper' ? 58 : 68) * zoom));
      const half = size / 2;
      button.hidden = x < half || x > width - half || y < 78 + half || y > height - 55 - half;
      button.style.left = x + 'px';
      button.style.top = y + 'px';
      button.style.width = size + 'px';
      button.style.height = size + 'px';
    }

    const view = phaserStage(this.camera, (x, y, z) => point(this.map, x, y, z * 28),
      this.map ? 'layered' : 'isometric');
    const actors = [this.operator, this.keeper, this.courier].map((crew) =>
      view.actor(this.cast.get(crew.role), crew.sprite, this.map ? 72 : 96));
    const active = this.dialogue.active;
    const speaker = actors.find((actor) => actor?.id === active?.speaker);
    this.speech.draw(active, speaker, { width, height, top: 145, bottom: 86 });
    witness.publish(actors, view.depth(this.bay.at));
    if (this.ceremony) {
      const anchor = point(this.map, ...this.ceremony.at, 129);
      const p = screen(anchor.x, anchor.y);
      const { width: stampWidth, height: stampHeight } = stamp.getBoundingClientRect();
      const gap = 12;
      const halfWidth = stampWidth / 2;
      const halfHeight = stampHeight / 2;
      const inset = Math.min(width / 2, halfWidth + gap);
      const x = clamp(p.x, inset, width - inset);
      const minY = Math.min(125, height / 2);
      const maxY = Math.max(height - 122, height / 2);
      let y = clamp(p.y - 18, minY, maxY);
      if (!bubble.hidden) {
        const speech = bubble.getBoundingClientRect();
        const above = speech.top - halfHeight - gap;
        const below = speech.bottom + halfHeight + gap;
        // Keep the anchored speech and its skip button clear, even during the stamp's impact scale.
        if (x + halfWidth + gap > speech.left && x - halfWidth - gap < speech.right
            && y > above && y < below) {
          y = above >= minY || (below > maxY && above >= halfHeight) ? above : below;
        }
      }
      stamp.style.left = x + 'px';
      stamp.style.top = y + 'px';
    }
  }
}

new Phaser.Game({
  type: shaded ? Phaser.AUTO : Phaser.CANVAS,
  parent: stage,
  width: stage.clientWidth,
  height: stage.clientHeight,
  scale: { mode: Phaser.Scale.RESIZE },
  fps: { limit: fast ? 20 : 45 },
  render: { antialiasGL: false, stencil: false, preserveDrawingBuffer: true },
  renderNodes: post?.nodes ?? {},
  scene: YardScene,
  audio: { noAudio: true },
  banner: false,
});
