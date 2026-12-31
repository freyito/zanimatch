'use strict';
// Mêmes sons que Sound.cs, joués par Web Audio : le calcul se fait hors du fil d'affichage.
const Sound = (() => {
  let ctx, out, hiss;
  const api = { enabled: true };

  function ready() {
    if (!api.enabled) return false;
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const shaper = ctx.createWaveShaper(), curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(4 * (i / 1024 - 1));    // arrondit les pics
      shaper.curve = curve;
      out = ctx.createGain();
      out.gain.value = .25;
      out.connect(shaper).connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running' && !document.hidden) ctx.resume();
    return true;
  }

  const note = i => 523.25 * Math.pow(2, Math.floor(i / 5) + [0, 2, 4, 7, 9][i % 5] / 12);

  function osc(freq, at, seconds, gain) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq, at);
    o.connect(gain).connect(out);
    o.start(at);
    o.stop(at + seconds);
    o.onended = () => gain.disconnect();
    return o;
  }

  function bell(freq, seconds, volume, delay) {
    const at = ctx.currentTime + delay;
    for (const [times, part, fade] of [[1, 1, 5], [2, .3, 9], [4, .22, 22]]) {
      if (freq * times > 18000) continue;       // inaudible
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(volume * part, at + .003);
      g.gain.setTargetAtTime(0, at + .003, seconds / fade);
      osc(freq * times, at, seconds, g);
    }
  }

  function slide(from, to, seconds, volume, delay) {
    const at = ctx.currentTime + delay, g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(volume, at + .003);
    g.gain.linearRampToValueAtTime(0, at + seconds);
    osc(from, at, seconds, g).frequency.exponentialRampToValueAtTime(to, at + seconds);
  }

  function noise(seconds, volume) {
    const at = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = hiss;
    f.type = 'lowpass';
    f.Q.value = 0;
    f.frequency.setValueAtTime(3000, at);
    f.frequency.linearRampToValueAtTime(200, at + seconds);
    g.gain.setValueAtTime(volume * 1.6, at);
    g.gain.linearRampToValueAtTime(0, at + seconds);
    s.connect(f).connect(g).connect(out);
    s.start(at);
    s.stop(at + seconds);
    s.onended = () => g.disconnect();
  }

  const sounds = {
    select() { bell(note(7), .12, .16, 0); },
    swap() { slide(320, 560, .11, .2, 0); },
    refuse() { slide(210, 150, .13, .3, 0); slide(170, 110, .16, .3, .1); },
    land() { slide(150, 62, .1, .32, 0); },
    tick(i) { bell(note(5 + i), .09, .12, 0); },
    joker() { bell(note(9), .25, .16, 0); bell(note(12), .35, .16, .06); },
    pop(chain, count) {         // chaque réaction part plus haut dans la gamme
      const start = Math.min(2 * (chain - 1), 12);
      for (let i = 0; i < Math.min(count, 7); i++) bell(note(start + i), .38, .2, i * .042);
      slide(130 + 20 * Math.min(chain, 8), 55, .16, .24, 0);
      if (chain >= 3) for (let i = 0; i < 3; i++) bell(note(start + 2 * i) / 2, .8, .1, .05);
    },
    rocket() { noise(.45, .26); slide(900, 140, .4, .16, 0); },
    star() { for (let i = 0; i < 14; i++) bell(note(4 + i), .5, .11, i * .035); noise(.7, .12); },
    boom() { noise(.6, .5); slide(120, 34, .5, .5, 0); },
    crack() { noise(.12, .3); slide(420, 160, .09, .16, 0); },
    total(chain) { for (const i of [0, 2, 3, 5]) bell(note(Math.min(chain, 6) + i), .9, .13, 0); slide(180, 48, .3, .35, 0); },
    win() { [0, 2, 3, 5, 7, 10].forEach((n, i) => bell(note(n), .8, .2, i * .1)); for (const i of [5, 7, 8]) bell(note(i), 1.2, .13, .62); },
    lose() { for (let i = 0; i < 4; i++) bell(note(4 - i) / 2, .5, .24, i * .17); }
  };
  for (const name of Object.keys(sounds))
    api[name] = (...args) => {
      try { if (ready()) sounds[name](...args); } catch (e) { console.warn('son', e); }     // sans audio, le jeu continue
    };
  // Safari n'autorise le son qu'à la fin d'un toucher, et l'interrompt après un appel ou un passage en arrière-plan.
  document.addEventListener('touchend', () => { try { ready(); } catch (e) { console.warn('son', e); } });
  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
  return api;
})();
