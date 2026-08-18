/* =============================================================================
   sound.js — kit C ("機械 / Mechanical"), chosen by the owner 2026-08-18 from
   the three kits in sound-preview.html.

   Original SFX, synthesised live from oscillators and filtered noise. There are
   no audio files: nothing to download, nothing to license, and every number
   below is tunable. Kits A and B stay in sound-preview.html if you want to
   compare again.

   Browsers refuse to start audio before a real user gesture, so the context is
   created lazily on the first tap and Sound.unlock() is called from the first
   input the player makes.
   ========================================================================== */

const Sound = (function () {
  let AC = null;
  let enabled = true;
  const master = { gain: CONFIG.SOUND_VOLUME };

  function ctx() {
    if (!AC) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;                 // no Web Audio: stay silent, never throw
      try { AC = new Ctor(); } catch (_) { return null; }
    }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }

  const seq = (notes, make) => notes.forEach(make);

/* One shaped oscillator. `f1` sweeps the pitch, `filter` adds a lowpass. */
function tone(o) {
  const ac = ctx();
  const t0 = ac.currentTime + (o.delay || 0);
  const dur = o.dur || 0.08;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = o.type || 'square';
  osc.frequency.setValueAtTime(o.f0, t0);
  if (o.f1 && o.f1 !== o.f0) {
    if (o.glide === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + dur);
    else osc.frequency.linearRampToValueAtTime(o.f1, t0 + dur);
  }
  if (o.detune) osc.detune.setValueAtTime(o.detune, t0);

  const peak = (o.gain === undefined ? 0.3 : o.gain) * master.gain;
  const atk = o.attack === undefined ? 0.004 : o.attack;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  let node = osc;
  if (o.filter) {
    const f = ac.createBiquadFilter();
    f.type = o.filterType || 'lowpass';
    f.frequency.setValueAtTime(o.filter, t0);
    if (o.filterTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.filterTo), t0 + dur);
    f.Q.value = o.q || 1;
    node.connect(f); node = f;
  }
  node.connect(g).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

/* Filtered noise — the basis of clicks, thuds and the tyre sweep. */
function noise(o) {
  const ac = ctx();
  const t0 = ac.currentTime + (o.delay || 0);
  const dur = o.dur || 0.08;
  const frames = Math.max(1, Math.ceil(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, frames, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = o.filterType || 'bandpass';
  f.frequency.setValueAtTime(o.f0 || 1200, t0);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.f1), t0 + dur);
  f.Q.value = o.q === undefined ? 1 : o.q;

  const g = ac.createGain();
  const peak = (o.gain === undefined ? 0.25 : o.gain) * master.gain;
  const atk = o.attack === undefined ? 0.003 : o.attack;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  src.connect(f).connect(g).connect(ac.destination);
  src.start(t0); src.stop(t0 + dur + 0.02);
}


/* --- Kit C: Mechanical — noise-based, tactile, like real switches --------- */
const C = {
  move:       () => noise({ f0: 2600, dur: 0.022, gain: 0.2, q: 3 }),
  rotate:     () => { noise({ f0: 1800, f1: 3200, dur: 0.04, gain: 0.2, q: 2 });
                      tone({ f0: 520, dur: 0.03, type: 'triangle', gain: 0.1 }); },
  softDrop:   () => noise({ f0: 1400, dur: 0.018, gain: 0.12, q: 3 }),
  hardDrop:   () => { noise({ f0: 1600, f1: 160, dur: 0.14, gain: 0.3, q: 0.7 });
                      tone({ f0: 110, f1: 48, dur: 0.16, type: 'triangle', gain: 0.24, glide: 'exp' }); },
  lock:       () => { noise({ f0: 900, dur: 0.035, gain: 0.24, q: 1.6 });
                      tone({ f0: 150, dur: 0.05, type: 'triangle', gain: 0.14 }); },
  clear1:     () => { noise({ f0: 700, f1: 3000, dur: 0.2, gain: 0.22, q: 0.9 });
                      tone({ f0: 440, f1: 660, dur: 0.18, type: 'triangle', gain: 0.14 }); },
  clear3:     () => { noise({ f0: 600, f1: 4200, dur: 0.3, gain: 0.24, q: 0.8 });
                      seq([440, 587, 740], (f, i) => tone({ f0: f, dur: 0.16, type: 'triangle', gain: 0.15, delay: i * 0.06 })); },
  tetris:     () => { noise({ f0: 400, f1: 5200, dur: 0.45, gain: 0.28, q: 0.7 });
                      tone({ f0: 82, dur: 0.5, type: 'triangle', gain: 0.24 });
                      seq([440, 587, 740, 880], (f, i) => tone({ f0: f, dur: 0.2, type: 'triangle', gain: 0.16, delay: i * 0.07 })); },
  powerReady: () => { noise({ f0: 3000, dur: 0.05, gain: 0.16, q: 4 });
                      seq([660, 880], (f, i) => tone({ f0: f, dur: 0.2, type: 'triangle', gain: 0.2, delay: 0.06 + i * 0.1 })); },
  powerFire:  () => { // tyre: low roll + grit + a long release of air
                      tone({ f0: 85, f1: 40, dur: 1.1, type: 'sawtooth', gain: 0.3, filter: 300, filterTo: 90, glide: 'exp' });
                      noise({ f0: 180, f1: 900, dur: 0.9, gain: 0.26, q: 0.5, filterType: 'lowpass' });
                      noise({ f0: 5000, f1: 800, dur: 0.6, gain: 0.14, delay: 0.1 });
                      noise({ f0: 1200, dur: 0.05, gain: 0.3, q: 1.2, delay: 0.02 }); },
  warning:    () => noise({ f0: 3400, dur: 0.05, gain: 0.2, q: 5 }),
  gameOver:   () => { noise({ f0: 1200, f1: 120, dur: 0.7, gain: 0.24, q: 0.6 });
                      seq([220, 175, 131], (f, i) => tone({ f0: f, dur: 0.4, type: 'triangle', gain: 0.2, delay: i * 0.16 })); },
};


  const KIT = C;

  /* Called from the first real user gesture — browsers will not start audio
     before one, and a blocked context must never break the game. */
  function unlock() {
    try { ctx(); } catch (_) { /* audio is optional */ }
  }

  function play(id) {
    if (!enabled || !CONFIG.SOUND_ON) return;
    const fn = KIT[id];
    if (!fn) return;
    try { if (ctx()) fn(); } catch (_) { /* never let audio break gameplay */ }
  }

  function setEnabled(on) {
    enabled = !!on;
    if (!enabled && AC && AC.state === 'running') { try { AC.suspend(); } catch (_) {} }
    if (enabled && AC && AC.state === 'suspended') { try { AC.resume(); } catch (_) {} }
  }

  function isEnabled() { return enabled; }
  function setVolume(v) { master.gain = v; }

  return { play, unlock, setEnabled, isEnabled, setVolume };
})();
