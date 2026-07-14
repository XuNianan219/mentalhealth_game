/* Focus Break — lightweight Web Audio engine.
   All sound is synthesized so the app has zero assets and works offline. */
(function (global) {
  'use strict';
  const FB = global.FB || (global.FB = {});

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.enabled = true;
    }
    /* Must be called from a user gesture (browsers gate audio). */
    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) { this.enabled = false; return; }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    setEnabled(on) {
      this.enabled = on;
      if (this.master) this.master.gain.value = on ? 0.5 : 0.0001;
    }
    /* A soft plucked tone with an envelope. */
    tone(freq, dur = 0.28, type = 'sine', gain = 0.5) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
    /* Named cues used across the app. */
    good() { this.tone(660, 0.16, 'sine', 0.35); this.tone(990, 0.14, 'sine', 0.18); }
    great() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 0.2, 'triangle', 0.32), i * 70)); }
    miss() { this.tone(180, 0.18, 'sawtooth', 0.16); }
    tick() { this.tone(1200, 0.05, 'square', 0.08); }
    pad(i) { this.tone([392, 494, 587, 740][i % 4], 0.32, 'sine', 0.4); }
    beat(accent) { this.tone(accent ? 320 : 180, 0.1, 'sine', accent ? 0.4 : 0.25); }
    star() { [660, 880, 1175].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, 'sine', 0.3), i * 90)); }
    breatheIn() { this.tone(330, 1.6, 'sine', 0.12); }
    breatheOut() { this.tone(247, 1.8, 'sine', 0.12); }
  }

  FB.AudioEngine = AudioEngine;
})(window);
