/* Focus Break — application controller.
   A small state machine: Welcome -> Check-in -> Play -> Reflect.
   The whole product has one job: within a couple of minutes, pull attention
   out of the anxiety loop and hand it back calmer. */
(function (global) {
  'use strict';
  const FB = global.FB;
  const { h, clamp, choice } = FB;

  class App {
    constructor(root) {
      this.root = root;
      this.audio = new FB.AudioEngine();
      this.soundOn = true;
      this.session = null;
      this.focusMs = 0;
      this.stars = 0;
      this.showWelcome();
    }

    /* ---- helpers -------------------------------------------------- */
    clear() { this.root.innerHTML = ''; }
    screen(cls, ...children) {
      const s = h('section.screen.' + cls, {}, ...children);
      this.clear();
      this.root.appendChild(s);
      requestAnimationFrame(() => s.classList.add('is-in'));
      return s;
    }

    /* ---- 1. Welcome ---------------------------------------------- */
    showWelcome() {
      const start = h('button.big-btn', { type: 'button' }, '开始');
      start.addEventListener('pointerdown', () => { this.audio.unlock(); });
      start.addEventListener('click', () => this.showCheckin());
      this.screen('welcome',
        h('div.brand',
          h('div.brand__mark'),
          h('h1.brand__title', {}, 'Focus Break'),
          h('p.brand__sub', {}, '焦虑截断')),
        h('p.welcome__line', {}, '焦虑时，大脑停不下来地预测、反刍。'),
        h('p.welcome__line.welcome__line--dim', {}, '这个游戏用颜色、数字、记忆和节奏，把注意力从循环里抢回来。'),
        start,
        h('p.welcome__hint', {}, '不用教程 · 直接玩 · 大约 2–5 分钟'),
      );
    }

    /* ---- 2. Check-in --------------------------------------------- */
    showCheckin() {
      this.audio.unlock();
      let anxiety = null;
      const dots = [];
      const scale = h('div.scale');
      const labels = ['很平静', '', '一般', '', '很焦虑'];
      for (let i = 1; i <= 5; i++) {
        const d = h('button.scale__dot', { type: 'button', dataset: { v: i } },
          h('span.scale__num', {}, String(i)));
        d.addEventListener('click', () => {
          anxiety = i;
          dots.forEach((x) => x.classList.toggle('is-sel', +x.dataset.v === i));
          go.disabled = false;
          go.classList.add('is-ready');
        });
        dots.push(d);
        scale.appendChild(d);
      }
      const mind = h('input.mind', {
        type: 'text', maxLength: 40,
        placeholder: '一个词就好，比如：考试、面试、分手…',
        autocomplete: 'off', autocapitalize: 'off',
      });
      const go = h('button.big-btn', { type: 'button', disabled: true }, '开始截断');
      go.addEventListener('click', () => {
        if (!anxiety) return;
        this.startSession(anxiety, mind.value.trim());
      });
      this.screen('checkin',
        h('h2.checkin__q', {}, '现在，脑子里一直在想什么？'),
        mind,
        h('p.checkin__hint', {}, '（不会被分析，只是让你说出来）'),
        h('h2.checkin__q.checkin__q--2', {}, '现在的焦虑程度？'),
        scale,
        h('div.scale__labels', {},
          h('span', {}, labels[0]), h('span', {}, labels[2]), h('span', {}, labels[4])),
        go,
      );
    }

    /* ---- 3. Play ------------------------------------------------- */
    startSession(anxiety, mind) {
      this.session = {
        anxiety, mind,
        challenge: FB.engine.challengeFor(anxiety),
        sequence: FB.engine.planFor(anxiety),
        idx: 0,
        infinite: false,
        lowStreak: 0,
        played: 0,
      };
      this.focusMs = 0;
      this.stars = 0;
      this.buildPlayScreen();
      this.startClock();
      this.runNext();
    }

    buildPlayScreen() {
      this.timerEl = h('div.hud__timer', {}, '0.0');
      this.starsEl = h('div.hud__stars');
      for (let i = 0; i < 5; i++) this.starsEl.appendChild(h('span.hud__star', {}, '★'));
      this.dotsEl = h('div.hud__dots');
      this.nameEl = h('div.gname__name', {}, '');
      this.iconEl = h('div.gname__icon', {}, '');
      this.hintEl = h('div.gname__hint', {}, '');
      const sound = h('button.icon-btn', { type: 'button', title: '声音开关' }, '🔊');
      sound.addEventListener('click', () => {
        this.soundOn = !this.soundOn;
        this.audio.setEnabled(this.soundOn);
        sound.textContent = this.soundOn ? '🔊' : '🔇';
      });
      const quit = h('button.icon-btn', { type: 'button', title: '结束' }, '✕');
      quit.addEventListener('click', () => this.endSession());

      this.stageEl = h('div.stage');
      this.ambient = h('div.ambient');
      this.screen('play',
        this.ambient,
        h('header.hud',
          h('div.hud__left', this.timerEl, h('span.hud__unit', {}, '秒 · 连续专注')),
          this.starsEl,
          h('div.hud__right', sound, quit)),
        h('div.gname', this.iconEl, h('div.gname__text', this.nameEl, this.hintEl)),
        this.stageEl,
        this.dotsEl,
      );
      this.renderDots();
    }

    renderDots() {
      const s = this.session;
      this.dotsEl.innerHTML = '';
      if (s.infinite) {
        this.dotsEl.appendChild(h('span.hud__inf', {}, '∞ 无限模式'));
        return;
      }
      for (let i = 0; i < s.sequence.length; i++) {
        const d = h('span.dot');
        if (i < s.idx) d.classList.add('is-done');
        if (i === s.idx) d.classList.add('is-now');
        this.dotsEl.appendChild(d);
      }
    }

    startClock() {
      this.playStart = performance.now();
      this.stopClock();
      this._clock = setInterval(() => this.tickClock(), 100);
    }
    stopClock() { if (this._clock) clearInterval(this._clock); this._clock = null; }
    tickClock() {
      this.focusMs = performance.now() - this.playStart;
      const secs = this.focusMs / 1000;
      this.timerEl.textContent = secs.toFixed(1);
      const st = FB.engine.stars(secs);
      if (st > this.stars) {
        this.stars = st;
        this.audio.star();
        const stars = this.starsEl.querySelectorAll('.hud__star');
        for (let i = 0; i < st; i++) stars[i].classList.add('is-on');
        stars[st - 1].classList.add('is-pop');
        setTimeout(() => stars[st - 1] && stars[st - 1].classList.remove('is-pop'), 500);
      }
    }

    runNext() {
      const s = this.session;
      let key;
      if (s.idx < s.sequence.length) {
        key = s.sequence[s.idx];
      } else if (s.infinite) {
        key = choice(FB.engine.allKeys());
        s.sequence.push(key); // keep dots/progress meaningful; not shown in infinite
      } else {
        return this.endSession();
      }
      this.mountGame(key);
    }

    mountGame(key) {
      const Game = FB.games[key];
      this.stageEl.innerHTML = '';
      this.stageEl.classList.remove('is-in');
      this.nameEl.textContent = Game.meta.name;
      this.iconEl.textContent = Game.meta.icon;
      this.hintEl.textContent = Game.meta.hint;
      this.renderDots();
      const host = {
        stage: this.stageEl,
        audio: this.audio,
        difficulty: this.session.challenge,
        setHint: (t) => { this.hintEl.textContent = t; },
        finish: (res) => this.onGameFinish(res),
        pulse: () => this.pulse(),
      };
      this.current = new Game(host);
      requestAnimationFrame(() => {
        this.stageEl.classList.add('is-in');
        this.current.mount();
      });
    }

    pulse() {
      this.ambient.classList.add('is-pulse');
      setTimeout(() => this.ambient && this.ambient.classList.remove('is-pulse'), 320);
    }

    onGameFinish(res) {
      const s = this.session;
      // normalized performance for adaptation
      let ratio = null;
      if (res && res.max) ratio = clamp(res.score / res.max, 0, 1);
      else if (res && typeof res.score === 'number') ratio = clamp(res.score / 8, 0, 1);
      if (ratio != null) {
        s.challenge = FB.engine.adapt(s.challenge, ratio);
        // light "distraction" heuristic: two weak rounds -> ease off with a grabby game
        if (ratio < 0.4) s.lowStreak++; else s.lowStreak = 0;
        if (s.lowStreak >= 2 && !s.infinite && s.idx + 1 < s.sequence.length) {
          s.sequence.splice(s.idx + 1, 0, choice(['colorHunter', 'rhythmTap']));
          s.challenge = clamp(s.challenge - 1, 1, 5);
          s.lowStreak = 0;
        }
      }
      s.played++;
      if (this.current) { this.current.destroy(); this.current = null; }
      s.idx++;
      this.renderDots();
      // brief calm beat between hijacks
      this.stageEl.classList.remove('is-in');
      setTimeout(() => this.runNext(), 380);
    }

    /* ---- 4. Reflect ---------------------------------------------- */
    endSession() {
      this.stopClock();
      if (this.current) { this.current.destroy(); this.current = null; }
      const s = this.session;
      const secs = this.focusMs / 1000;
      const stars = FB.engine.stars(secs);
      const starRow = h('div.reflect__stars');
      for (let i = 0; i < 5; i++) {
        const st = h('span.reflect__star', {}, '★');
        if (i < stars) st.classList.add('is-on');
        starRow.appendChild(st);
      }
      const mindLine = s.mind
        ? h('p.reflect__mind', {}, '刚才占据你的是「', h('b', {}, s.mind), '」。它安静了一会儿。')
        : null;

      const again = h('button.big-btn', { type: 'button' }, '再来一次');
      again.addEventListener('click', () => this.showCheckin());
      const inf = h('button.ghost-btn', { type: 'button' }, '进入无限模式');
      inf.addEventListener('click', () => this.startInfinite());
      const done = h('button.ghost-btn', { type: 'button' }, '就到这里');
      done.addEventListener('click', () => this.showWelcome());

      this.screen('reflect',
        h('div.reflect__badge', {}, '✓'),
        h('p.reflect__lead', {}, '你的大脑已经连续专注了'),
        h('div.reflect__secs', {}, secs.toFixed(0), h('span.reflect__secsUnit', {}, '秒')),
        starRow,
        h('p.reflect__note', {}, '焦虑通常已经下降了一些。'),
        h('p.reflect__reframe', {}, '你没有失败 —— 你刚刚成功地把注意力从焦虑里移了出来。'),
        mindLine,
        h('div.reflect__actions', again, inf, done),
      );
      this.audio.great();
    }

    startInfinite() {
      // Fresh continuous session, endless.
      const anxiety = this.session ? this.session.anxiety : 3;
      const mind = this.session ? this.session.mind : '';
      this.session = {
        anxiety, mind,
        challenge: FB.engine.challengeFor(anxiety),
        sequence: [],
        idx: 0,
        infinite: true,
        lowStreak: 0,
        played: 0,
      };
      this.focusMs = 0;
      this.stars = 0;
      this.buildPlayScreen();
      this.startClock();
      this.runNext();
    }
  }

  FB.App = App;
  document.addEventListener('DOMContentLoaded', () => {
    new App(document.getElementById('app'));
  });
})(window);
