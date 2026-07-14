/* Focus Break — the mini-games.
   Every game is a "working-memory hijack": it demands narrow, immediate
   attention so the anxious prefrontal chatter loses its stage time.

   Contract with the host (app.js):
     host.stage       -> empty container element to render into
     host.audio       -> AudioEngine
     host.difficulty  -> 1..5, higher = harder / faster
     host.setHint(t)  -> update the instruction line in the HUD
     host.finish(res) -> signal completion; res may carry {score,max}
   The host constructs `new Game(host)`, then calls `game.mount()`, and
   later `game.destroy()` to tear everything down. */
(function (global) {
  'use strict';
  const FB = global.FB;
  const { h, randInt, rand, choice, shuffle, sample, clamp } = FB;

  class MiniGame {
    constructor(host) {
      this.host = host;
      this.stage = host.stage;
      this.audio = host.audio;
      this.difficulty = host.difficulty || 3;
      this._timers = new Set();
      this._raf = 0;
      this._listeners = [];
      this._done = false;
    }
    setHint(t) { this.host.setHint(t); }
    after(ms, fn) {
      const id = setTimeout(() => { this._timers.delete(id); fn(); }, ms);
      this._timers.add(id); return id;
    }
    every(ms, fn) { const id = setInterval(fn, ms); this._timers.add(id); return id; }
    stop(id) { clearTimeout(id); clearInterval(id); this._timers.delete(id); }
    on(el, ev, fn, opts) { el.addEventListener(ev, fn, opts); this._listeners.push([el, ev, fn, opts]); }
    loop(fn) {
      const step = (t) => { if (this._done) return; fn(t); this._raf = requestAnimationFrame(step); };
      this._raf = requestAnimationFrame(step);
    }
    finish(res) { if (this._done) return; this._done = true; this.host.finish(res || {}); }
    destroy() {
      this._done = true;
      this._timers.forEach((id) => { clearTimeout(id); clearInterval(id); });
      this._timers.clear();
      if (this._raf) cancelAnimationFrame(this._raf);
      this._listeners.forEach(([el, ev, fn, o]) => el.removeEventListener(ev, fn, o));
      this._listeners = [];
    }
    /* A slim countdown bar pinned to the bottom of the stage. */
    countdown(seconds, onEnd) {
      const fill = h('div.game-timer__fill');
      const bar = h('div.game-timer', {}, fill);
      requestAnimationFrame(() => {
        fill.style.transition = `width ${seconds}s linear`;
        fill.style.width = '0%';
      });
      this.after(seconds * 1000, () => onEnd && onEnd());
      return bar;
    }
    tap(el, fn) { this.on(el, 'pointerdown', (e) => { e.preventDefault(); fn(e); }); }
  }

  /* ------------------------------------------------------------------ */
  /* 1. 颜色猎人 — Color Hunter. Tap only blue, faster and faster.        */
  /* ------------------------------------------------------------------ */
  const HUES = {
    red:    '#ef4444', green:  '#22c55e', blue:   '#3b82f6',
    yellow: '#eab308', purple: '#a855f7',
  };
  class ColorHunter extends MiniGame {
    static meta = { name: '颜色猎人', icon: '🎯', hint: '只点蓝色。越快越好。' };
    mount() {
      const cols = 5, rows = this.difficulty >= 4 ? 5 : 4;
      this.n = cols * rows;
      this.cells = [];
      const grid = h('div.ch-grid', { style: { '--cols': cols } });
      for (let i = 0; i < this.n; i++) {
        const c = h('button.ch-cell', { type: 'button' });
        this.tap(c, () => this.hit(i));
        this.cells.push(c);
        grid.appendChild(c);
      }
      this.setHint('只点蓝色 🔵');
      this.stage.append(grid, this.countdown(10, () => this.finish({ score: this.score })));
      this.score = 0;
      this.interval = 1150 - this.difficulty * 90;
      this.paint();
    }
    paint() {
      const keys = Object.keys(HUES);
      // guarantee at least a couple of blues each round
      const blues = randInt(2, 4);
      const order = shuffle([...Array(this.n).keys()]);
      this.isBlue = new Array(this.n).fill(false);
      order.forEach((idx, k) => {
        const color = k < blues ? 'blue' : choice(keys.filter((x) => x !== 'blue'));
        this.isBlue[idx] = color === 'blue';
        const cell = this.cells[idx];
        cell.style.setProperty('--c', HUES[color]);
        cell.classList.remove('is-caught');
        cell.disabled = false;
      });
      this.interval = Math.max(430, this.interval - 45);
      this._paintTimer = this.after(this.interval, () => this.paint());
    }
    hit(i) {
      const cell = this.cells[i];
      if (cell.classList.contains('is-caught')) return;
      if (this.isBlue[i]) {
        this.score++;
        cell.classList.add('is-caught');
        cell.disabled = true;
        this.audio.good();
        this.host.pulse && this.host.pulse();
      } else {
        this.audio.miss();
        cell.classList.add('is-wrong');
        this.after(220, () => cell.classList.remove('is-wrong'));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 2. 数字狙击 — Number Sniper. Hunt targets by a changing rule.        */
  /* ------------------------------------------------------------------ */
  class NumberSniper extends MiniGame {
    static meta = { name: '数字狙击', icon: '🔢', hint: '按提示，找出所有目标数字。' };
    mount() {
      const cols = 6, rows = 5;
      this.digits = [];
      // ensure a spread of digits incl. at least one 7 and one 3
      for (let i = 0; i < cols * rows; i++) this.digits.push(randInt(0, 9));
      this.digits[randInt(0, this.digits.length - 1)] = 7;
      this.digits[randInt(0, this.digits.length - 1)] = 3;
      const max = Math.max(...this.digits);
      this.tasks = [
        { label: '找出所有 7️⃣', test: (d) => d === 7 },
        { label: '找出所有 3️⃣', test: (d) => d === 3 },
        { label: '找出所有偶数', test: (d) => d % 2 === 0 },
        { label: '点出最大的数字', test: (d) => d === max },
      ];
      this.grid = h('div.ns-grid', { style: { '--cols': cols } });
      this.cells = this.digits.map((d, i) => {
        const c = h('button.ns-cell', { type: 'button' }, String(d));
        this.tap(c, () => this.hit(i));
        this.grid.appendChild(c);
        return c;
      });
      this.score = 0;
      this.taskIdx = -1;
      this.stage.append(this.grid, this.countdown(16, () => this.finish({ score: this.score })));
      this.nextTask();
    }
    nextTask() {
      this.taskIdx++;
      if (this.taskIdx >= this.tasks.length) return this.finish({ score: this.score });
      this.task = this.tasks[this.taskIdx];
      this.remaining = this.digits.filter((d) => this.task.test(d)).length;
      this.cells.forEach((c) => c.classList.remove('is-caught', 'is-wrong'));
      this.setHint(this.task.label);
    }
    hit(i) {
      const c = this.cells[i];
      if (c.classList.contains('is-caught')) return;
      if (this.task.test(this.digits[i])) {
        c.classList.add('is-caught');
        this.score++;
        this.remaining--;
        this.audio.good();
        this.host.pulse && this.host.pulse();
        if (this.remaining <= 0) this.after(260, () => this.nextTask());
      } else {
        this.audio.miss();
        c.classList.add('is-wrong');
        this.after(220, () => c.classList.remove('is-wrong'));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 3. 声音记忆 — Sound Memory (Simon). Repeat the growing sequence.     */
  /* ------------------------------------------------------------------ */
  class SoundMemory extends MiniGame {
    static meta = { name: '声音记忆', icon: '🔔', hint: '记住顺序，再点一遍。' };
    mount() {
      this.pads = [];
      const board = h('div.sm-board');
      for (let i = 0; i < 4; i++) {
        const pad = h('button.sm-pad', { type: 'button', dataset: { i } });
        this.tap(pad, () => this.press(i));
        this.pads.push(pad);
        board.appendChild(pad);
      }
      this.status = h('div.sm-status', {}, '仔细听…');
      this.score = 0;
      this.seq = [];
      this.input = [];
      this.locked = true;          // ignore taps until the first round is shown
      this.stage.append(this.status, board, this.countdown(22, () => this.finish({ score: this.score })));
      this.after(500, () => this.nextRound());
    }
    nextRound() {
      this.seq.push(randInt(0, 3));
      this.input = [];
      this.locked = true;
      this.status.textContent = '仔细听…';
      const gap = Math.max(320, 620 - this.difficulty * 40);
      this.seq.forEach((p, k) => this.after(k * gap + 300, () => this.flash(p)));
      this.after(this.seq.length * gap + 400, () => {
        this.locked = false;
        this.status.textContent = '轮到你了 →';
      });
    }
    flash(i) {
      const pad = this.pads[i];
      pad.classList.add('is-lit');
      this.audio.pad(i);
      this.after(300, () => pad.classList.remove('is-lit'));
    }
    press(i) {
      if (this.locked) return;
      this.flash(i);
      this.input.push(i);
      const k = this.input.length - 1;
      if (this.input[k] !== this.seq[k]) {
        this.audio.miss();
        this.status.textContent = '差一点，再来 →';
        this.locked = true;
        // forgiving: replay the same sequence rather than ending
        this.after(700, () => { this.seq.pop(); this.nextRound(); });
        return;
      }
      if (this.input.length === this.seq.length) {
        this.score++;
        this.audio.good();
        this.host.pulse && this.host.pulse();
        this.locked = true;
        this.status.textContent = '👍 记得很准';
        this.after(650, () => this.nextRound());
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 4. 呼吸打节拍 — Breathe. Hold as the ball grows; release as it falls.*/
  /* ------------------------------------------------------------------ */
  class Breathing extends MiniGame {
    static meta = { name: '呼吸', icon: '🫧', hint: '球变大时按住，变小时松开。' };
    mount() {
      this.ball = h('div.br-ball');
      this.label = h('div.br-label', {}, '准备…');
      const zone = h('div.br-zone', {}, this.ball, this.label);
      this.tap(zone, () => { this.held = true; });
      this.on(window, 'pointerup', () => { this.held = false; });
      this.on(zone, 'pointercancel', () => { this.held = false; });
      this.stage.append(zone);
      this.held = false;
      this.score = 0; this.samples = 0;
      this.cycles = 3;                 // ~3 slow breaths
      this.phaseIdx = 0;
      // inhale 4s / hold 1s / exhale 6s
      this.phases = [
        { name: '慢慢吸气…', dur: 4000, from: 0.32, to: 1, hold: true, cue: 'in' },
        { name: '停一下', dur: 1000, from: 1, to: 1, hold: true, cue: null },
        { name: '慢慢呼气…', dur: 6000, from: 1, to: 0.32, hold: false, cue: 'out' },
      ];
      this.start = performance.now();
      this.startPhase();
      this.loop(() => this.frame());
    }
    startPhase() {
      const p = this.phases[this.phaseIdx % this.phases.length];
      this.phaseStart = performance.now();
      this.label.textContent = p.name;
      if (p.cue === 'in') this.audio.breatheIn();
      if (p.cue === 'out') this.audio.breatheOut();
    }
    frame() {
      const p = this.phases[this.phaseIdx % this.phases.length];
      const now = performance.now();
      let t = (now - this.phaseStart) / p.dur;
      if (t >= 1) {
        t = 1;
        this.phaseIdx++;
        if (this.phaseIdx >= this.phases.length * this.cycles) {
          const acc = this.samples ? this.score / this.samples : 0.7;
          return this.finish({ score: Math.round(acc * 100), max: 100 });
        }
        this.startPhase();
      }
      const scale = p.from + (p.to - p.from) * t;
      this.ball.style.transform = `scale(${scale})`;
      // reward being in sync with the guide (hold while inhaling / holding)
      this.samples++;
      if (this.held === !!p.hold) { this.score++; this.ball.classList.add('is-synced'); }
      else this.ball.classList.remove('is-synced');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 5. 找不同 — Spot the Difference. Find the changed tiles.            */
  /* ------------------------------------------------------------------ */
  const SPOT_SET = ['🌸', '🍃', '⭐', '🌙', '🔷', '🟠', '🍀', '❄️', '🌼', '🔺', '💠', '🌿'];
  class SpotDifference extends MiniGame {
    static meta = { name: '找不同', icon: '🔍', hint: '两幅图有 3 处不同，找出来。' };
    mount() {
      const size = 4;
      const base = [];
      for (let i = 0; i < size * size; i++) base.push(choice(SPOT_SET));
      const diffs = sample([...Array(size * size).keys()], 3);
      this.diffSet = new Set(diffs);
      const variant = base.slice();
      diffs.forEach((i) => {
        let alt = choice(SPOT_SET);
        while (alt === base[i]) alt = choice(SPOT_SET);
        variant[i] = alt;
      });
      this.found = new Set();
      const makePanel = (data) => {
        const g = h('div.sd-grid', { style: { '--cols': size } });
        data.forEach((emo, i) => {
          const cell = h('button.sd-cell', { type: 'button' }, emo);
          this.tap(cell, () => this.hit(i, cell));
          cell.dataset.i = i;
          g.appendChild(cell);
        });
        return g;
      };
      this.left = makePanel(base);
      this.right = makePanel(variant);
      const board = h('div.sd-board', {}, this.left, this.right);
      this.setHint('找出 3 处不同 · 0 / 3');
      this.stage.append(board, this.countdown(30, () => this.finish({ score: this.found.size, max: 3 })));
    }
    hit(i, cell) {
      if (this.diffSet.has(i)) {
        if (this.found.has(i)) return;
        this.found.add(i);
        this.audio.good();
        this.host.pulse && this.host.pulse();
        [this.left, this.right].forEach((p) => {
          const c = p.querySelector(`[data-i="${i}"]`);
          if (c) c.classList.add('is-found');
        });
        this.setHint(`找出 3 处不同 · ${this.found.size} / 3`);
        if (this.found.size >= 3) this.after(400, () => this.finish({ score: 3, max: 3 }));
      } else {
        this.audio.miss();
        cell.classList.add('is-wrong');
        this.after(220, () => cell.classList.remove('is-wrong'));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 6. 极速分类 — Speed Sort. Send each falling item to its bin.        */
  /* ------------------------------------------------------------------ */
  const CATS = {
    fruit:   { label: '水果', emos: ['🍎', '🍌', '🍇', '🍓', '🍊', '🍉', '🍑', '🥝'] },
    animal:  { label: '动物', emos: ['🐶', '🐱', '🐰', '🦊', '🐼', '🐨', '🐸', '🐷'] },
    vehicle: { label: '交通', emos: ['🚗', '🚌', '🚲', '✈️', '🚂', '🚀', '🛵', '🚤'] },
  };
  class SpeedSort extends MiniGame {
    static meta = { name: '极速分类', icon: '🗂️', hint: '把掉下来的东西丢进正确的筐。' };
    mount() {
      this.arena = h('div.ss-arena');
      const bins = h('div.ss-bins');
      this.binEls = {};
      ['fruit', 'animal', 'vehicle'].forEach((key) => {
        const b = h('button.ss-bin', { type: 'button', dataset: { key } }, CATS[key].label);
        this.tap(b, () => this.sort(key));
        this.binEls[key] = b;
        bins.appendChild(b);
      });
      this.setHint('水果 · 动物 · 交通');
      this.score = 0;
      this.fallTime = 2600;
      this.stage.append(this.arena, bins, this.countdown(22, () => this.finish({ score: this.score })));
      this.spawn();
    }
    spawn() {
      const key = choice(['fruit', 'animal', 'vehicle']);
      this.current = key;
      const item = h('div.ss-item', {}, choice(CATS[key].emos));
      this.arena.innerHTML = '';
      this.arena.appendChild(item);
      this.item = item;
      const dist = Math.max(90, this.arena.clientHeight - 76);
      item.animate(
        [{ transform: 'translateY(0)' }, { transform: `translateY(${dist}px)` }],
        { duration: this.fallTime, easing: 'linear', fill: 'forwards' },
      );
      this._missTimer = this.after(this.fallTime, () => this.miss());
    }
    sort(key) {
      if (!this.current) return;
      this.stop(this._missTimer);
      if (key === this.current) {
        this.score++;
        this.audio.good();
        this.host.pulse && this.host.pulse();
        this.binEls[key].classList.add('is-hit');
        this.after(160, () => this.binEls[key].classList.remove('is-hit'));
        this.fallTime = Math.max(1100, this.fallTime - 120);
      } else {
        this.audio.miss();
        this.binEls[key].classList.add('is-wrong');
        this.after(220, () => this.binEls[key].classList.remove('is-wrong'));
      }
      this.current = null;
      this.after(180, () => this.spawn());
    }
    miss() {
      this.audio.miss();
      this.current = null;
      this.spawn();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 7. 倒着数 — Reverse Digits. Type the number backwards.              */
  /* ------------------------------------------------------------------ */
  class ReverseDigits extends MiniGame {
    static meta = { name: '倒着数', icon: '🔁', hint: '记住数字，倒着输入。' };
    mount() {
      this.display = h('div.rd-display', {}, '…');
      this.typed = h('div.rd-typed');
      const keys = h('div.rd-keys');
      '789456123'.split('').forEach((d) => keys.appendChild(this.key(d)));
      keys.appendChild(this.key('⌫', 'del'));
      keys.appendChild(this.key('0'));
      keys.appendChild(this.key('✓', 'ok'));
      this.score = 0;
      this.round = 0;
      this.len = this.difficulty >= 4 ? 4 : 3;
      this.stage.append(this.display, this.typed, keys,
        this.countdown(26, () => this.finish({ score: this.score })));
      this.newRound();
    }
    key(label, kind) {
      const b = h('button.rd-key', { type: 'button' }, label);
      if (kind === 'del') b.classList.add('rd-key--fn');
      if (kind === 'ok') b.classList.add('rd-key--ok');
      this.tap(b, () => {
        if (kind === 'del') this.entry = this.entry.slice(0, -1);
        else if (kind === 'ok') return this.submit();
        else if (this.entry.length < this.number.length) { this.entry += label; this.audio.tick(); }
        this.renderEntry();
      });
      return b;
    }
    newRound() {
      this.round++;
      this.number = '';
      for (let i = 0; i < this.len; i++) this.number += randInt(this.round === 1 ? 1 : 0, 9);
      this.entry = '';
      this.answer = this.number.split('').reverse().join('');
      this.display.textContent = this.number;
      this.display.classList.remove('rd-display--hide');
      this.typed.textContent = '';
      this.setHint('记住这个数字…');
      this.after(900 + this.len * 250, () => {
        this.display.textContent = '↺ 倒着输入';
        this.display.classList.add('rd-display--hide');
        this.setHint('现在倒着输进去');
      });
    }
    renderEntry() { this.typed.textContent = this.entry.padEnd(this.number.length, '·'); }
    submit() {
      if (this.entry.length < this.number.length) return;
      if (this.entry === this.answer) {
        this.score++;
        this.audio.good();
        this.host.pulse && this.host.pulse();
        if (this.score % 2 === 0 && this.len < 6) this.len++;
        this.typed.classList.add('is-good');
        this.after(360, () => { this.typed.classList.remove('is-good'); this.newRound(); });
      } else {
        this.audio.miss();
        this.typed.classList.add('is-bad');
        this.after(400, () => { this.typed.classList.remove('is-bad'); this.entry = ''; this.renderEntry(); });
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 8. 灯光迷宫 — Light Maze. Memorize the lit tiles, tap them back.    */
  /* ------------------------------------------------------------------ */
  class LightMaze extends MiniGame {
    static meta = { name: '灯光迷宫', icon: '💡', hint: '记住亮起的格子，再点出来。' };
    mount() {
      const size = 4;
      this.size = size;
      this.grid = h('div.lm-grid', { style: { '--cols': size } });
      this.cells = [];
      for (let i = 0; i < size * size; i++) {
        const c = h('button.lm-cell', { type: 'button' });
        this.tap(c, () => this.hit(i));
        this.cells.push(c);
        this.grid.appendChild(c);
      }
      this.status = h('div.lm-status', {}, '记住亮起的格子');
      this.score = 0;
      this.count = this.difficulty >= 4 ? 4 : 3;
      this.stage.append(this.status, this.grid,
        this.countdown(26, () => this.finish({ score: this.score })));
      this.newRound();
    }
    newRound() {
      this.locked = true;
      this.status.textContent = '记住亮起的格子…';
      this.lit = new Set(sample([...Array(this.size * this.size).keys()], this.count));
      this.picked = new Set();
      this.cells.forEach((c, i) => {
        c.classList.remove('is-on', 'is-good', 'is-wrong');
        if (this.lit.has(i)) c.classList.add('is-on');
      });
      const show = 900 + this.count * 350;
      this.after(show, () => {
        this.cells.forEach((c) => c.classList.remove('is-on'));
        this.locked = false;
        this.status.textContent = '现在点出来 →';
      });
    }
    hit(i) {
      if (this.locked || this.picked.has(i)) return;
      const c = this.cells[i];
      if (this.lit.has(i)) {
        this.picked.add(i);
        c.classList.add('is-good');
        this.audio.good();
        this.host.pulse && this.host.pulse();
        if (this.picked.size === this.lit.size) {
          this.score++;
          this.locked = true;
          this.status.textContent = '👍 全对';
          if (this.score % 2 === 0) this.count = Math.min(7, this.count + 1);
          this.after(650, () => this.newRound());
        }
      } else {
        this.audio.miss();
        c.classList.add('is-wrong');
        this.locked = true;
        this.status.textContent = '差一点，看看正确答案';
        this.lit.forEach((k) => this.cells[k].classList.add('is-on'));
        this.after(900, () => this.newRound());
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 9. 节奏点击 — Rhythm Tap. Tap when the ring meets the target.        */
  /* ------------------------------------------------------------------ */
  class RhythmTap extends MiniGame {
    static meta = { name: '节奏点击', icon: '🥁', hint: '光环缩到中心时，点一下。' };
    mount() {
      this.target = h('div.rt-target');
      this.ringLayer = h('div.rt-rings');
      this.judge = h('div.rt-judge');
      const zone = h('div.rt-zone', {}, this.ringLayer, this.target, this.judge);
      this.tap(zone, () => this.onTap());
      this.setHint('跟着节奏点');
      this.score = 0;
      this.beats = [];        // scheduled beat times (performance.now based)
      this.bpm = 78 + this.difficulty * 6;
      this.stage.append(zone, this.countdown(22, () => this.finish({ score: this.score })));
      this.startT = performance.now();
      this.scheduleNext();
    }
    scheduleNext() {
      const interval = 60000 / this.bpm;
      const when = performance.now() + interval;
      this.beats.push(when);
      // visual ring that shrinks to the centre exactly at `when`
      const ring = h('div.rt-ring');
      this.ringLayer.appendChild(ring);
      requestAnimationFrame(() => {
        ring.style.transition = `transform ${interval}ms linear, opacity ${interval}ms linear`;
        ring.style.transform = 'scale(0.18)';
        ring.style.opacity = '0.15';
      });
      this.after(interval, () => {
        this.audio.beat(true);
        this.target.classList.add('is-pulse');
        this.after(120, () => this.target.classList.remove('is-pulse'));
        ring.remove();
        // clean up beats that are well in the past
        this.beats = this.beats.filter((b) => performance.now() - b < 400);
        this.bpm = Math.min(150, this.bpm + 2);
        this.scheduleNext();
      });
    }
    onTap() {
      const now = performance.now();
      let best = Infinity;
      this.beats.forEach((b) => { best = Math.min(best, Math.abs(now - b)); });
      let txt, cls;
      if (best < 90) { txt = '完美'; cls = 'perfect'; this.score += 2; }
      else if (best < 200) { txt = '不错'; cls = 'good'; this.score += 1; }
      else { txt = '再跟紧点'; cls = 'off'; }
      if (cls !== 'off') { this.audio.good(); this.host.pulse && this.host.pulse(); }
      else this.audio.tick();
      this.judge.textContent = txt;
      this.judge.className = 'rt-judge rt-judge--' + cls + ' is-show';
      this.after(360, () => this.judge.classList.remove('is-show'));
    }
  }

  FB.games = {
    colorHunter: ColorHunter,
    numberSniper: NumberSniper,
    soundMemory: SoundMemory,
    breathing: Breathing,
    spotDifference: SpotDifference,
    speedSort: SpeedSort,
    reverseDigits: ReverseDigits,
    lightMaze: LightMaze,
    rhythmTap: RhythmTap,
  };
  FB.MiniGame = MiniGame;
})(window);
