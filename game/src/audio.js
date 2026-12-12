// Lanterndeep's sound, synthesised with WebAudio: no audio files, no
// network. A soft plucked-string ambience underfoot, chimes for shards,
// a low swell for the gate, and a brush of noise when a wraith lands.

export function createAudio() {
  let ctx = null;
  let master = null;
  let ambientTimer = null;
  let muted = false;

  /** Browsers only allow audio after a gesture; call from key/click. */
  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startAmbience();
  }

  function tone(freq, { type = 'sine', dur = 0.3, gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ dur = 0.25, gain = 0.12, freq = 900, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.value = gain;
    source.connect(filter).connect(env).connect(master);
    source.start(t0);
  }

  // A slow pentatonic pluck pattern, like dripping water in a stone garden.
  const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25];
  let step = 0;
  function startAmbience() {
    const pluck = () => {
      if (!muted) {
        const note = SCALE[[0, 2, 4, 3, 5, 4, 2, 1][step % 8]];
        tone(note, { type: 'triangle', dur: 1.6, gain: 0.045 });
        if (step % 4 === 0) tone(note / 2, { type: 'sine', dur: 2.6, gain: 0.05 });
      }
      step++;
      ambientTimer = setTimeout(pluck, 1150 + (step % 3) * 260);
    };
    pluck();
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    /** One soft footfall; dashing steps are brighter. */
    step(dashing) {
      noise({ dur: 0.07, gain: dashing ? 0.05 : 0.028, freq: dashing ? 1500 : 700 });
    },
    shard() {
      tone(880, { type: 'sine', dur: 0.5, gain: 0.16 });
      tone(1318.5, { type: 'sine', dur: 0.7, gain: 0.13, delay: 0.07 });
      tone(1760, { type: 'sine', dur: 0.9, gain: 0.09, delay: 0.14 });
    },
    flare() {
      noise({ dur: 0.45, gain: 0.14, freq: 2400 });
      tone(523.25, { type: 'triangle', dur: 0.6, gain: 0.12, slide: 420 });
    },
    hurt() {
      tone(196, { type: 'sawtooth', dur: 0.34, gain: 0.13, slide: -90 });
      noise({ dur: 0.2, gain: 0.1, freq: 480 });
    },
    gate() {
      [261.63, 329.63, 392, 523.25, 659.25].forEach((f, i) =>
        tone(f, { type: 'triangle', dur: 1.1, gain: 0.13, delay: i * 0.11 }));
    },
    gameOver() {
      [392, 329.63, 261.63, 196].forEach((f, i) =>
        tone(f, { type: 'triangle', dur: 0.9, gain: 0.12, delay: i * 0.22 }));
    },
    click() {
      tone(660, { type: 'triangle', dur: 0.09, gain: 0.08 });
    },
    stop() {
      if (ambientTimer) clearTimeout(ambientTimer);
    },
  };
}
