window.__ModuleLoader__.load({
  id: '@local/bubble-arena',
  factory(require) {
    const React = require('react');
    const { createElement: h, useEffect, useRef, useState } = React;
    const width = 480;
    const height = 740;
    const horizon = 202;
    const sight = 950;
    const playerDepth = 65;
    const opening = [[1], [0, 2], [1, 2], [0], [0, 1]];
    const patterns = [[0, 1], [1, 2], [2, 0], [1, 0], [2, 1], [0, 2], [1, 2]];
    const trackSpeed = distance => 265 + Math.min(245, distance / 34);
    const level = distance => 1 + Math.floor(distance / 2800);

    function newRun() {
      return { phase: 'ready', distance: 0, coins: 0, lane: 1, visualLane: 1,
        y: 0, velocity: 0, slide: 0, impact: '', pickupFlash: 0, nextRow: 690, index: 0, objects: [] };
    }

    function jump(run) {
      if (run.phase === 'running' && run.y === 0 && !run.slide) run.velocity = 490;
    }

    function slide(run) {
      if (run.phase === 'running' && run.y === 0 && !run.slide) run.slide = 0.62;
    }

    function changeLane(run, direction) {
      if (run.phase === 'running') run.lane = Math.max(0, Math.min(2, run.lane + direction));
    }

    function update(run, dt) {
      run.slide = Math.max(0, run.slide - dt);
      run.pickupFlash = Math.max(0, run.pickupFlash - dt);
      run.distance += trackSpeed(run.distance) * dt;
      run.visualLane += (run.lane - run.visualLane) * Math.min(1, 15 * dt);
      if (run.velocity || run.y) {
        run.y = Math.max(0, run.y + run.velocity * dt);
        run.velocity = run.y > 0 ? run.velocity - 1200 * dt : 0;
      }
      while (run.nextRow < run.distance + sight) {
        const index = run.index++;
        const advanced = index >= opening.length;
        const blocked = advanced ? patterns[(index - opening.length) % patterns.length] : opening[index];
        const openLane = [1, 0, 2].find(lane => !blocked.includes(lane));
        for (const lane of blocked) {
          run.objects.push({ lane, z: run.nextRow, kind: advanced ? ['train', 'gantry', 'barrier'][(lane + index) % 3] : 'barrier' });
        }
        for (let i = 0; i < 3; i++) {
          run.objects.push({ lane: openLane, z: run.nextRow + i * 42, kind: 'coin' });
        }
        run.nextRow += advanced ? Math.max(265, 360 - 7 * index) : 405;
      }
      run.objects = run.objects.filter(item => {
        const depth = item.z - run.distance;
        if (depth < playerDepth - 45) return false;
        if (Math.abs(depth - playerDepth) > 27 || Math.abs(item.lane - run.visualLane) > 0.36) return true;
        if (item.kind === 'coin' && run.y < 90) { run.coins++; run.pickupFlash = 0.25; return false; }
        const impact = item.kind === 'train' ? '撞上列车，下次提前换道。'
          : item.kind === 'gantry' && !run.slide ? '撞到横杆，按 ↓ 滑过去。'
          : item.kind === 'barrier' && run.y < 46 ? '撞到路障，按空格跳过去。' : '';
        if (impact && !run.impact) { run.impact = impact; run.phase = 'over'; }
        return true;
      });
    }

    function project(lane, depth) {
      const t = Math.max(0, Math.min(1, 1 - depth / sight));
      const scale = 0.09 + 0.91 * t * t;
      return { x: width / 2 + (lane - 1) * 148 * scale,
        y: horizon + (height - horizon) * t * t, scale };
    }

    function polygon(ctx, color, points) {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
    }

    function draw(ctx, run) {
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#0b1323');
      sky.addColorStop(0.45, '#3a4c61');
      sky.addColorStop(1, '#111e2b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      polygon(ctx, '#151c2a', [[0, 0], [width, 0], [282, horizon], [198, horizon]]);
      polygon(ctx, '#26343f', [[0, 0], [198, horizon], [22, height], [0, height]]);
      polygon(ctx, '#26343f', [[width, 0], [282, horizon], [458, height], [width, height]]);
      for (let depth = sight - run.distance % 170; depth > 0; depth -= 170) {
        const { scale, y } = project(1, depth);
        const spread = 300 * scale;
        const top = horizon - 163 * scale;
        ctx.strokeStyle = '#475661';
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(width / 2 - spread, y);
        ctx.lineTo(width / 2 - spread * 0.78, top);
        ctx.lineTo(width / 2 + spread * 0.78, top);
        ctx.lineTo(width / 2 + spread, y);
        ctx.stroke();
        for (const side of [-1, 1]) {
          const wallX = width / 2 + side * spread * 0.91;
          ctx.fillStyle = '#162631';
          ctx.fillRect(wallX - 7 * scale, top + 28 * scale, 14 * scale, 100 * scale);
          ctx.fillStyle = '#faab5b';
          ctx.fillRect(wallX - 3 * scale, top + 55 * scale, 6 * scale, 20 * scale);
        }
        ctx.fillStyle = '#c4e7ef';
        ctx.shadowColor = '#6cd0fa';
        ctx.shadowBlur = 12 * scale;
        ctx.fillRect(width / 2 - 38 * scale, top, 76 * scale, 4 * scale);
        ctx.shadowBlur = 0;
      }
      for (let lane = 0; lane < 3; lane++) {
        const left = lane - 0.5;
        const right = lane + 0.5;
        polygon(ctx, lane === 1 ? '#244448' : '#1a383d', [
          [project(left, sight).x, horizon], [project(right, sight).x, horizon],
          [project(right, 0).x, height], [project(left, 0).x, height],
        ]);
        for (const rail of [lane - 0.33, lane + 0.33]) {
          polygon(ctx, '#61958c', [
            [project(rail - 0.014, sight).x, horizon], [project(rail + 0.014, sight).x, horizon],
            [project(rail + 0.014, 0).x, height], [project(rail - 0.014, 0).x, height],
          ]);
        }
      }
      for (let depth = sight - run.distance % 85; depth > 0; depth -= 85) {
        for (let lane = 0; lane < 3; lane++) {
          const pos = project(lane, depth);
          ctx.fillStyle = '#41645e';
          ctx.fillRect(pos.x - 57 * pos.scale, pos.y, 114 * pos.scale, 4 * pos.scale);
        }
      }

      const objects = run.objects.map(item => ({ ...item, depth: item.z - run.distance }));
      objects.push({ depth: playerDepth, lane: run.visualLane, kind: 'runner' });
      objects.sort((a, b) => b.depth - a.depth);
      for (const item of objects) {
        if (item.depth > sight || item.depth < 0) continue;
        const pos = project(item.lane, item.depth);
        const s = pos.scale;
        if (item.kind === 'train') {
          const train = ctx.createLinearGradient(pos.x - 62 * s, 0, pos.x + 62 * s, 0);
          train.addColorStop(0, '#40516b');
          train.addColorStop(0.5, '#a1acbb');
          train.addColorStop(1, '#465975');
          ctx.fillStyle = train;
          ctx.beginPath();
          ctx.roundRect(pos.x - 64 * s, pos.y - 144 * s, 128 * s, 144 * s, 12 * s);
          ctx.fill();
          ctx.fillStyle = '#132b43';
          ctx.fillRect(pos.x - 49 * s, pos.y - 123 * s, 98 * s, 38 * s);
          ctx.fillStyle = '#d7564d';
          ctx.fillRect(pos.x - 64 * s, pos.y - 66 * s, 128 * s, 11 * s);
          ctx.fillStyle = '#ffe5a7';
          ctx.shadowColor = '#ffce70';
          ctx.shadowBlur = 14 * s;
          for (const offset of [-42, 42]) ctx.fillRect(pos.x + offset * s - 7 * s, pos.y - 31 * s, 14 * s, 9 * s);
          ctx.shadowBlur = 0;
        } else if (item.kind === 'gantry') {
          ctx.fillStyle = '#698ca7';
          ctx.fillRect(pos.x - 57 * s, pos.y - 94 * s, 9 * s, 94 * s);
          ctx.fillRect(pos.x + 48 * s, pos.y - 94 * s, 9 * s, 94 * s);
          ctx.fillStyle = '#f8cc6c';
          ctx.fillRect(pos.x - 57 * s, pos.y - 94 * s, 114 * s, 27 * s);
          ctx.fillStyle = '#253945';
          for (let stripe = -46; stripe < 48; stripe += 18) {
            polygon(ctx, '#253945', [[pos.x + stripe * s, pos.y - 94 * s],
              [pos.x + (stripe + 7) * s, pos.y - 94 * s],
              [pos.x + (stripe - 4) * s, pos.y - 67 * s],
              [pos.x + (stripe - 11) * s, pos.y - 67 * s]]);
          }
        } else if (item.kind === 'barrier') {
          ctx.fillStyle = '#ee9570';
          ctx.fillRect(pos.x - 45 * s, pos.y - 54 * s, 90 * s, 54 * s);
          ctx.fillStyle = '#794647';
          ctx.fillRect(pos.x - 38 * s, pos.y - 44 * s, 76 * s, 11 * s);
          ctx.fillRect(pos.x - 38 * s, pos.y - 19 * s, 76 * s, 8 * s);
        } else if (item.kind === 'coin') {
          ctx.fillStyle = '#ffdb79';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - 28 * s, 12 * s, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const y = pos.y - run.y * s;
          const stride = run.phase === 'running' && run.y < 4 ? Math.sin(run.distance / 13) * 10 * s : 0;
          const bob = Math.abs(stride) * 0.3;
          ctx.fillStyle = '#0c172283';
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y + 4 * s, 32 * s, 10 * s, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.save();
          ctx.translate(pos.x, y - bob);
          ctx.scale(s, run.slide ? s * 0.48 : s);
          function piece(x, y, w, h, color, radius = 5) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, radius);
            ctx.fill();
          }
          piece(-19, -34 + stride, 15, 32, '#243548');
          piece(4, -34 - stride, 15, 32, '#243548');
          piece(-21, -8 + stride, 18, 9, '#e7ebea');
          piece(4, -8 - stride, 18, 9, '#e7ebea');
          piece(-30, -62 - stride, 13, 33, '#e2a478');
          piece(17, -62 + stride, 13, 33, '#e2a478');
          piece(-23, -73, 46, 43, '#db7043', 9);
          piece(-14, -69, 28, 32, '#293d54', 6);
          piece(-10, -60, 20, 14, '#42677a', 3);
          piece(-14, -95, 28, 26, '#bd8059', 9);
          piece(-18, -100, 36, 17, '#283344', 8);
          piece(-17, -89, 34, 5, '#fbad76', 2);
          ctx.restore();
          if (run.pickupFlash) {
            ctx.save();
            ctx.globalAlpha = run.pickupFlash / 0.25;
            ctx.strokeStyle = '#ffdd82';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(pos.x, y - 34 * s, 44 - run.pickupFlash * 70, 25, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }
    const button = { padding: '8px 14px', borderRadius: 8, border: '1px solid #79a8a5',
      background: '#214450', color: '#effaf9', font: 'inherit', cursor: 'pointer' };

    function startMusic() {
      const audio = new AudioContext();
      const volume = audio.createGain();
      volume.gain.value = 0.22;
      volume.connect(audio.destination);
      const melody = [57, 60, 64, 67, 64, 60, 55, 60, 57, 60, 65, 69, 65, 60, 55, 52];
      let beat = 0;
      let next = audio.currentTime + 0.05;
      function tone(note, when, length, strength, type) {
        const oscillator = audio.createOscillator();
        const envelope = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = 440 * Math.pow(2, (note - 69) / 12);
        envelope.gain.setValueAtTime(0.001, when);
        envelope.gain.exponentialRampToValueAtTime(strength, when + 0.02);
        envelope.gain.exponentialRampToValueAtTime(0.001, when + length);
        oscillator.connect(envelope).connect(volume);
        oscillator.start(when);
        oscillator.stop(when + length);
      }
      const schedule = () => {
        if (audio.state !== 'running') return;
        if (next < audio.currentTime) next = audio.currentTime + 0.05;
        while (next < audio.currentTime + 0.12) {
          tone(melody[beat % melody.length], next, 0.19, 0.13, 'triangle');
          if (beat % 4 === 0) tone(beat % 8 === 0 ? 33 : 29, next, 0.28, 0.3, 'sine');
          if (beat % 2 === 0) tone(30, next, 0.08, 0.18, 'sine');
          next += 0.23;
          beat++;
        }
      };
      const timer = window.setInterval(schedule, 45);
      return { ready: audio.resume(), stop() { window.clearInterval(timer); void audio.close(); } };
    }

    function Runner() {
      const canvas = useRef(null);
      const pointer = useRef(null);
      const run = useRef(newRun());
      const best = useRef(0);
      const audio = useRef(null);
      const wakeLoop = useRef(null);
      const [music, setMusic] = useState(false);
      const [audioError, setAudioError] = useState('');
      function toggleMusic() {
        if (audio.current) {
          audio.current.stop();
          audio.current = null;
          setMusic(false);
          return;
        }
        let player;
        try {
          player = startMusic();
          audio.current = player;
          setMusic(true);
          setAudioError('');
          player.ready.catch(() => {
            if (audio.current !== player) return;
            player.stop();
            audio.current = null;
            setMusic(false);
            setAudioError('当前窗口无法播放音乐');
          });
        } catch {
          setAudioError('当前窗口无法播放音乐');
        }
      }
      useEffect(() => () => audio.current?.stop(), []);
      const [display, setDisplay] = useState({ phase: 'ready', score: 0, coins: 0, best: 0 });
      function refresh() {
        const current = run.current;
        const score = Math.floor(current.distance / 10) + current.coins * 5;
        best.current = Math.max(best.current, score);
        setDisplay(previous => previous.phase === current.phase && previous.score === score &&
          previous.coins === current.coins ? previous :
          { phase: current.phase, score, coins: current.coins, best: best.current });
      }

      useEffect(() => {
        let frame = null;
        let previous = 0;
        let lastHud = 0;
        let lastCoins = 0;
        const ctx = canvas.current.getContext('2d', { alpha: false });
        function paint(now) {
          frame = null;
          const current = run.current;
          if (current.phase !== 'running' || document.hidden) {
            previous = 0;
            return;
          }
          if (previous) update(current, Math.min(0.04, (now - previous) / 1000));
          previous = now;
          draw(ctx, current);
          if (current.phase !== 'running' || now - lastHud >= 100 || lastCoins !== current.coins) {
            lastHud = now;
            lastCoins = current.coins;
            refresh();
          }
          if (current.phase === 'running') frame = window.requestAnimationFrame(paint);
          else previous = 0;
        }
        function wake() {
          if (frame === null && !document.hidden) {
            previous = 0;
            frame = window.requestAnimationFrame(paint);
          }
        }
        function pauseWhenHidden() {
          if (document.hidden && run.current.phase === 'running') {
            run.current.phase = 'paused';
            if (frame !== null) window.cancelAnimationFrame(frame);
            frame = null;
            previous = 0;
            refresh();
          }
        }
        wakeLoop.current = wake;
        draw(ctx, run.current);
        document.addEventListener('visibilitychange', pauseWhenHidden);
        return () => {
          wakeLoop.current = null;
          if (frame !== null) window.cancelAnimationFrame(frame);
          document.removeEventListener('visibilitychange', pauseWhenHidden);
        };
      }, []);

      function start() {
        run.current = newRun();
        run.current.phase = 'running';
        wakeLoop.current?.();
        refresh();
        canvas.current.focus();
      }

      function togglePause() {
        run.current.phase = run.current.phase === 'paused' ? 'running' : 'paused';
        refresh();
        if (run.current.phase === 'running') { wakeLoop.current?.(); canvas.current.focus(); }
      }

      const playing = display.phase === 'running';
      const paused = display.phase === 'paused';
      const over = display.phase === 'over';
      const label = over ? '再跑一次' : paused ? '继续跑酷' : '开始跑酷';
      const control = { ...button, background: '#091522b8', borderColor: '#b1d3e754', minHeight: 40 };
      const commands = [
        ['左移', '←', () => changeLane(run.current, -1)],
        ['跳跃', '↑', () => jump(run.current)],
        ['滑铲', '↓', () => slide(run.current)],
        ['右移', '→', () => changeLane(run.current, 1)],
      ];
      function key(event) {
        const name = event.key.toLowerCase();
        if (name === 'escape' && playing) {
          event.preventDefault();
          event.stopPropagation();
          togglePause();
          return;
        }
        if (![' ', 'arrowup', 'arrowdown', 's', 'arrowleft', 'arrowright', 'a', 'd'].includes(name)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        if (name === 'arrowleft' || name === 'a') changeLane(run.current, -1);
        else if (name === 'arrowright' || name === 'd') changeLane(run.current, 1);
        else if (name === 'arrowdown' || name === 's') slide(run.current);
        else jump(run.current);
      }

      return h('section', { 'aria-label': '轨道冲刺', style: {
        position: 'relative', isolation: 'isolate', overflow: 'hidden',
        width: 'min(100%, 480px, max(280px, calc((100dvh - 150px) * 0.6486)))',
        aspectRatio: '480 / 740', margin: '0 auto 12px',
        borderRadius: 18, background: '#101d2a', color: '#f0f7ff',
        boxShadow: '0 14px 36px #09141d55', fontFamily: 'system-ui, sans-serif',
      } },
      h('canvas', { ref: canvas, width, height, tabIndex: 0, 'aria-label': '跑酷赛道',
        style: { width: '100%', height: '100%', display: 'block', outlineOffset: -3, touchAction: 'none' },
        onKeyDown: key,
        onPointerDown(event) {
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        },
        onPointerUp(event) {
          const start = pointer.current;
          if (start?.id !== event.pointerId) return;
          pointer.current = null;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) > 20 && Math.abs(dx) > Math.abs(dy)) changeLane(run.current, Math.sign(dx));
          else if (dy > 20) slide(run.current);
          else if (dy < -20 || Math.hypot(dx, dy) < 12) jump(run.current);
        },
        onPointerCancel() { pointer.current = null; },
      }),
      h('header', { style: {
        position: 'absolute', top: 0, left: 0, right: 0, padding: 12, display: 'flex',
        alignItems: 'flex-start', justifyContent: 'space-between', gap: 6,
        background: 'linear-gradient(#06101ad9, transparent)',
      } },
        h('div', null,
          h('div', { style: { fontSize: 12, color: '#b9d4e3' } }, '得分'),
          h('strong', { style: { fontSize: 24, fontVariantNumeric: 'tabular-nums' } }, display.score)),
        h('div', { style: { display: 'flex', gap: 6 } },
          h('span', { style: { ...control, minHeight: 0 }, 'aria-label': '金币 ' + display.coins }, '● ', display.coins),
          h('button', { type: 'button', style: control, 'aria-pressed': music, onClick() {
            toggleMusic(); if (playing) canvas.current.focus();
          } }, music ? '静音' : '音乐'),
          playing && h('button', { type: 'button', style: control, onClick: togglePause }, '暂停'))),
      audioError && h('div', { role: 'status', style: { position: 'absolute', top: 60, right: 12 } }, audioError),
      playing ? h('nav', { 'aria-label': '跑酷控制', style: {
        position: 'absolute', bottom: 12, left: 12, right: 12,
        display: 'flex', justifyContent: 'space-between',
      } }, ...commands.map(([name, symbol, action]) =>
        h('button', { key: name, type: 'button', 'aria-label': name, style: { ...control, minWidth: 48 },
          onClick() { action(); canvas.current.focus(); } }, symbol)))
        : h('div', { style: {
          position: 'absolute', inset: '24% 0 0', display: 'flex', justifyContent: 'center',
          alignItems: 'center', padding: 24, textAlign: 'center',
          background: 'linear-gradient(transparent, #091321e8 70%)',
        } }, h('div', null,
          h('h2', { style: { margin: '0 0 8px', fontSize: 34, letterSpacing: 1 } },
            over ? '本局结束' : paused ? '已暂停' : '轨道冲刺'),
          h('p', { style: { margin: '0 0 18px', color: '#c8dcea', lineHeight: 1.55, fontSize: 14 } },
            over ? run.current.impact + ' 得分 ' + display.score + ' · 本次最高 ' + display.best
              : '左右键换道 · 空格跳跃 · ↓ 滑铲。也支持滑动操作。'),
          h('button', { type: 'button', onClick: paused ? togglePause : start, style: {
            ...button, background: '#ffc780', color: '#201c27', borderColor: '#ffe5b8',
            fontWeight: 750, padding: '11px 22px',
          } }, label))));
    }
    const games = [
      { id: 'created', title: '我的作品', description: '查看从 DSH 对话生成并发布的游戏', type: '本地创作',
        art: 'art-mint', url: 'http://127.0.0.1:31944/neon/created/index.html' },
      { id: 'track', title: '轨道冲刺', description: '三车道 · 换道、跳跃和滑铲', type: '原创 2D',
        art: 'art-track' },
      { id: 'city', title: '城市跑酷 3D', description: '第三人称 · 迎面列车和车顶金币', type: '本地 3D',
        art: 'art-city', url: 'http://127.0.0.1:31944/city/' },
      { id: 'neon', title: 'Neon Cyberpunk Runner', description: '第一人称 · 霓虹赛道', type: '本地 3D',
        art: 'art-neon', url: 'http://127.0.0.1:31944/neon/' },
    ];
    const builtIn = games.filter(item => item.id !== 'created');

    const workbenchCss = `
.dsh-gw{--ink:#0a1421;--surface:#101e30;--raised:#152740;--line:#22384f;--line2:#2f4a66;--text:#e9f2fb;--muted:#9fb5ca;--dim:#7089a1;--mint:#6fe6cb;--mint-d:#2bb598;--mint-ink:#04231d;--sans:"Segoe UI",system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;--serif:"Iowan Old Style","Palatino Linotype",Georgia,"Songti SC","Noto Serif CJK SC",SimSun,serif;color:var(--text);font:15px/1.6 var(--sans);-webkit-font-smoothing:antialiased}
.dsh-gw *{box-sizing:border-box}
.dsh-gw :focus-visible{outline:2px solid var(--mint);outline-offset:2px}
.dsh-gw .gw-wrap{width:100%;max-width:1080px;margin:0 auto;padding:6px 20px 40px}
.dsh-gw .gw-eyebrow{margin:0 0 6px;font-size:11px;letter-spacing:.2em;color:var(--mint)}
.dsh-gw .gw-title{margin:0;font:600 30px/1.25 var(--serif);letter-spacing:.5px}
.dsh-gw .gw-lead{margin:10px 0 0;max-width:60ch;color:var(--muted)}
.dsh-gw .gw-head{padding:8px 0 22px;border-bottom:1px solid var(--line)}
.dsh-gw .gw-section{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 12px;margin:28px 0 12px}
.dsh-gw .gw-h2{margin:0;font:600 18px/1.3 var(--serif)}
.dsh-gw .gw-count{font-size:12px;color:var(--dim);letter-spacing:.04em}
.dsh-gw .gw-hero{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px;margin-top:22px;padding:22px 24px;border:1px solid var(--line);border-left:3px solid var(--mint);border-radius:14px;background:linear-gradient(180deg,#13243a,#0f1d2e)}
.dsh-gw .gw-hero h2{margin:0 0 6px;font:600 22px/1.3 var(--serif)}
.dsh-gw .gw-hero p{margin:0;max-width:52ch;color:var(--muted)}
.dsh-gw .gw-steps{margin:12px 0 0;padding:0;list-style:none;display:grid;gap:5px;font-size:13px;color:var(--dim)}
.dsh-gw .gw-steps code{font:12px/1.4 ui-monospace,Consolas,monospace;color:var(--mint);background:#0b1826;border:1px solid var(--line);border-radius:5px;padding:1px 6px}
.dsh-gw .gw-cta{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:13px 24px;border:1px solid #a4f5e3;border-radius:10px;background:var(--mint);color:var(--mint-ink);font:inherit;font-size:15px;font-weight:700;cursor:pointer;transition:background .18s,transform .18s}
.dsh-gw .gw-cta:hover{background:#8af0d9}
.dsh-gw .gw-cta:active{transform:translateY(1px)}
.dsh-gw .gw-grid,.dsh-gw .gw-tools{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:14px}
.dsh-gw .gw-card{position:relative;display:flex;flex-direction:column;padding:0;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:inherit;font:inherit;text-align:left;cursor:pointer;overflow:hidden;transition:border-color .18s,background .18s,transform .18s}
.dsh-gw .gw-card:hover{border-color:var(--line2);background:var(--raised);transform:translateY(-2px)}
.dsh-gw .gw-card:focus-visible{outline-offset:-2px}
.dsh-gw .gw-art{position:relative;display:block;height:78px;border-bottom:1px solid var(--line);overflow:hidden}
.dsh-gw .gw-body{display:flex;flex-direction:column;gap:6px;padding:14px 16px 16px;flex:1}
.dsh-gw .gw-tag{font-size:11px;letter-spacing:.14em;color:var(--mint)}
.dsh-gw .gw-name{font:600 17px/1.35 var(--serif)}
.dsh-gw .gw-desc{font-size:13px;color:var(--muted)}
.dsh-gw .gw-go{margin-top:auto;padding-top:8px;font-size:12px;color:var(--dim)}
.dsh-gw .gw-card:hover .gw-go{color:var(--mint)}
.dsh-gw .gw-tool{display:flex;flex-direction:column;gap:4px;padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:border-color .18s,background .18s}
.dsh-gw .gw-tool:hover{border-color:var(--line2);background:var(--raised)}
.dsh-gw .gw-tool strong{font:600 15px/1.4 var(--sans)}
.dsh-gw .gw-tool span{font-size:13px;color:var(--muted)}
.dsh-gw .gw-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:44px;padding:6px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.dsh-gw .gw-btn{padding:7px 12px;border:1px solid var(--line2);border-radius:8px;background:#17293f;color:var(--text);font:inherit;font-size:13px;cursor:pointer;transition:background .18s,border-color .18s}
.dsh-gw .gw-btn:hover{background:#1d3350;border-color:#3d5d7d}
.dsh-gw .gw-btn[aria-pressed="true"]{border-color:var(--mint-d);color:var(--mint)}
.dsh-gw .gw-bar-title{margin-right:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 15px/1.4 var(--serif)}
.dsh-gw .gw-note{font-size:12px;color:var(--dim);font-variant-numeric:tabular-nums}
.dsh-gw .gw-alert{font-size:12px;color:#ffb4a8}
.dsh-gw .gw-frame{position:relative;display:flex;flex:1;min-height:0;margin-top:10px;border:1px solid var(--line);border-radius:10px;background:#05090f;overflow:hidden}
.dsh-gw .gw-frame iframe{border:0;width:100%;flex:1;min-height:0;display:block}
.dsh-gw .gw-paused{position:absolute;inset:0;display:grid;place-items:center;background:#06111cdc}
.dsh-gw .gw-utility-frame{border:0;flex:1;min-height:440;width:100%;margin-top:10px;border-radius:10px;background:#05090f}
.dsh-gw .art-track{background:linear-gradient(180deg,#16324b,#0b1826)}
.dsh-gw .art-track::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 33.1%,#6fe6cb55 33.1% 33.5%,transparent 33.5% 66.5%,#6fe6cb55 66.5% 66.9%,transparent 66.9%)}
.dsh-gw .art-city{background:linear-gradient(180deg,#142b42,#0b1826)}
.dsh-gw .art-city::before{content:"";position:absolute;left:0;right:0;bottom:0;height:40px;background:repeating-linear-gradient(90deg,#2a4c6b 0 14px,transparent 14px 22px),repeating-linear-gradient(90deg,#1d3852 0 8px,transparent 8px 27px)}
.dsh-gw .art-neon{background:linear-gradient(180deg,#0e1d2f,#0b1826)}
.dsh-gw .art-neon::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,#6fe6cb24 0 1px,transparent 1px 11px),repeating-linear-gradient(90deg,#6fe6cb24 0 1px,transparent 1px 11px)}
.dsh-gw .art-mint{background:linear-gradient(135deg,#143247,#0b1826)}
.dsh-gw .art-mint::before{content:"";position:absolute;left:0;right:0;bottom:16px;height:1px;background:linear-gradient(90deg,transparent,#6fe6cb88,transparent)}
@media (max-width:520px){.dsh-gw .gw-wrap{padding:4px 14px 32px}.dsh-gw .gw-title{font-size:25px}.dsh-gw .gw-hero{padding:18px}.dsh-gw .gw-cta{width:100%}.dsh-gw .gw-bar-title{width:100%;margin-right:0}}
@media (prefers-reduced-motion:reduce){.dsh-gw *{transition:none!important}}
`;

    function EmbeddedGame({ game, onBack }) {
      const shell = useRef(null);
      const iframe = useRef(null);
      const [paused, setPaused] = useState(false);
      const [error, setError] = useState('');
      const [timing, setTiming] = useState(null);
      const origin = new URL(game.url).origin;
      useEffect(() => {
        function stats(event) {
          if (event.origin !== origin || event.source !== iframe.current?.contentWindow) return;
          if (event.data?.type === 'dsh-runner-stats') setTiming(event.data);
        }
        window.addEventListener('message', stats);
        return () => window.removeEventListener('message', stats);
      }, [origin]);
      function updatePause(value) {
        iframe.current?.contentWindow?.postMessage({ type: 'dsh-runner-pause', paused: value }, origin);
        setPaused(value);
        if (!value) iframe.current?.focus();
      }
      async function fullscreen() {
        try {
          if (document.fullscreenElement === shell.current) await document.exitFullscreen();
          else await shell.current.requestFullscreen();
          setError('');
        } catch {
          setError('当前窗口未能切换全屏。');
        }
      }

      return h('section', { ref: shell, className: 'dsh-gw', style: {
        display: 'flex', flexDirection: 'column', width: '100%', flex: 1,
        minHeight: 320, color: '#e9f2fb', background: '#0a1421',
      } },
      h('style', null, workbenchCss),
      h('header', { className: 'gw-bar' },
        h('button', { type: 'button', className: 'gw-btn', onClick: onBack }, '← 返回工作台'),
        h('strong', { className: 'gw-bar-title' }, game.title),
        game.id !== 'created' && h('button', { type: 'button', className: 'gw-btn', 'aria-pressed': paused,
          onClick: () => updatePause(!paused) }, paused ? '继续' : '暂停'),
        h('button', { type: 'button', className: 'gw-btn', onClick: fullscreen }, '切换全屏'),
        timing && h('small', { className: 'gw-note' }, '加载 ', timing.load, ' ms · p95 帧间隔 ', timing.p95, ' ms'),
        error && h('span', { className: 'gw-alert', role: 'status' }, error)),
      h('div', { className: 'gw-frame' },
        h('iframe', { ref: iframe, title: game.title, src: game.url, allow: 'fullscreen',
          sandbox: 'allow-scripts allow-same-origin',
          onLoad() {
            iframe.current?.contentWindow?.postMessage({ type: 'dsh-runner-pause', paused }, origin);
          },
          referrerPolicy: 'no-referrer',
        }),
        paused && h('div', { className: 'gw-paused' },
          h('button', { type: 'button', className: 'gw-btn', onClick: () => updatePause(false) }, '继续游戏'))));
    }

    function Toolbox() {
      const [selection, select] = useState(null);
      const game = games.find(item => item.id === selection);
      function back() {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        select(null);
      }
      const root = {
        display: 'flex', flexDirection: 'column', height: '100%', overflow: 'auto',
        boxSizing: 'border-box', background: '#0a1421',
        paddingTop: 'var(--dsh-frame-top-clearance, 48px)',
      };
      const stage = { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 };

      if (selection === 'settings' || selection === 'verification') {
        const utility = selection === 'verification' ? '游戏验收' : '构建后端';
        return h('div', { className: 'dsh-gw', style: root },
          h('style', null, workbenchCss),
          h('div', { className: 'gw-wrap', style: stage },
            h('header', { className: 'gw-bar' },
              h('button', { type: 'button', className: 'gw-btn', onClick: back }, '← 返回工作台'),
              h('strong', { className: 'gw-bar-title' }, utility)),
            h('iframe', { className: 'gw-utility-frame',
              src: 'http://127.0.0.1:31945/' + (selection === 'verification' ? 'verify' : ''),
              title: utility,
              sandbox: 'allow-scripts allow-same-origin allow-forms', referrerPolicy: 'no-referrer' })));
      }

      if (game) {
        return h('div', { className: 'dsh-gw', style: root },
          h('style', null, workbenchCss),
          h('div', { className: 'gw-wrap', style: stage },
            game.url ? h(EmbeddedGame, { game, key: game.id, onBack: back })
              : h(React.Fragment, null,
                h('header', { className: 'gw-bar' },
                  h('button', { type: 'button', className: 'gw-btn', onClick: back }, '← 返回工作台'),
                  h('strong', { className: 'gw-bar-title' }, game.title)),
                h(Runner))));
      }

      return h('div', { className: 'dsh-gw', style: root },
        h('style', null, workbenchCss),
        h('div', { className: 'gw-wrap' },
          h('header', { className: 'gw-head' },
            h('p', { className: 'gw-eyebrow' }, 'DSH · 游戏'),
            h('h1', { className: 'gw-title' }, '游戏工作台'),
            h('p', { className: 'gw-lead' },
              '在这里管理从 DSH 对话生成的作品，直接试玩内置游戏，并调整构建后端与验收流程。')),
          h('section', { className: 'gw-hero', 'aria-labelledby': 'gw-works' },
            h('div', null,
              h('h2', { id: 'gw-works' }, '我的作品'),
              h('p', null, '查看从 DSH 对话生成并发布的游戏，发布后即可在这里打开试玩。'),
              h('ul', { className: 'gw-steps' },
                h('li', null, '在 DSH 聊天输入 ', h('code', null, '/make-game'), ' 加上游戏网址'),
                h('li', null, '构建完成后作品会自动出现在「我的作品」'),
                h('li', null, '在作品列表点「刷新」可同步最新发布的作品'))),
            h('button', { type: 'button', className: 'gw-cta', onClick: () => select('created') },
              '打开我的作品')),
          h('section', { 'aria-labelledby': 'gw-builtin' },
            h('div', { className: 'gw-section' },
              h('h2', { className: 'gw-h2', id: 'gw-builtin' }, '内置游戏'),
              h('span', { className: 'gw-count' }, builtIn.length + ' 款 · 打开即玩')),
            h('nav', { className: 'gw-grid', 'aria-label': '内置游戏' }, ...builtIn.map(item =>
              h('button', { key: item.id, type: 'button', className: 'gw-card', onClick: () => select(item.id) },
                h('span', { className: 'gw-art ' + item.art, 'aria-hidden': true }),
                h('span', { className: 'gw-body' },
                  h('span', { className: 'gw-tag' }, item.type),
                  h('span', { className: 'gw-name' }, item.title),
                  h('span', { className: 'gw-desc' }, item.description),
                  h('span', { className: 'gw-go' }, '开始游玩 →')))))),
          h('section', { 'aria-labelledby': 'gw-tools' },
            h('div', { className: 'gw-section' },
              h('h2', { className: 'gw-h2', id: 'gw-tools' }, '工具'),
              h('span', { className: 'gw-count' }, '构建与验收')),
            h('div', { className: 'gw-tools' },
              h('button', { type: 'button', className: 'gw-tool', onClick: () => select('settings') },
                h('strong', null, '构建后端设置'),
                h('span', null, '配置游戏构建与发布使用的后端地址')),
              h('button', { type: 'button', className: 'gw-tool', onClick: () => select('verification') },
                h('strong', null, '游戏验收'),
                h('span', null, '对已发布作品执行验收检查并查看结果'))))));
    }
    function Icon() {
      return h('span', { 'aria-hidden': true, style: { fontSize: 17 } }, '⚡');
    }

    return { inject: ['slots'], apply(ctx) {
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main', key: 'bubble-arena',
      }, Toolbox));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: 'bubble-arena', order: 1, label: '游戏工具箱',
      }, Icon));
    } };
  },
});
