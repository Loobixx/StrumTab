/**
 * Acoustic Guitar Synthesizer & Strumming Sequencer (Web Audio API)
 * Synthesizes warm steel-string acoustic guitar strums (down/up/accent/chuck)
 * and metronome clicks with zero external audio files.
 */

const STANDARD_TUNING_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class GuitarAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isPlaying = false;
    this.timerId = null;
    this.metronomeEnabled = false;
    this.stepIndex = 0;
    this.chordIndex = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.55;

      // Subtle warm acoustic body filter
      this.bodyFilter = this.ctx.createBiquadFilter();
      this.bodyFilter.type = 'lowshelf';
      this.bodyFilter.frequency.value = 240;
      this.bodyFilter.gain.value = 3.2;

      this.masterGain.connect(this.bodyFilter);
      this.bodyFilter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Pluck a single acoustic guitar string at `time`
   */
  pluckString(freq, time, velocity = 0.65, duration = 1.6) {
    const ctx = this.ensureContext();

    // Blend triangle + sawtooth through a decaying low-pass filter to emulate nylon/steel pluck
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.0012, time); // slight string chorus

    const mix1 = ctx.createGain();
    const mix2 = ctx.createGain();
    mix1.gain.value = 0.68;
    mix2.gain.value = 0.32;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    const brightPeak = Math.min(5200, freq * (4.2 + velocity * 3.5));
    filter.frequency.setValueAtTime(brightPeak, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.4), time + 0.45);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.24 * velocity, time + 0.007);
    env.gain.exponentialRampToValueAtTime(0.08 * velocity, time + 0.28);
    env.gain.exponentialRampToValueAtTime(0.0008, time + duration);

    osc1.connect(mix1);
    osc2.connect(mix2);
    mix1.connect(filter);
    mix2.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.05);
    osc2.stop(time + duration + 0.05);
  }

  /**
   * Percussive palm-mute / chuck sound
   */
  playChuck(time, velocity = 0.7) {
    const ctx = this.ensureContext();
    const bufferSize = Math.floor(ctx.sampleRate * 0.065);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const decay = Math.exp(-i / (bufferSize * 0.22));
      data[i] = (Math.random() * 2 - 1) * decay;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1150;
    bandpass.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.55 * velocity, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.065);

    noise.connect(bandpass);
    bandpass.connect(env);
    env.connect(this.masterGain);
    noise.start(time);
  }

  /**
   * Metronome wooden click
   */
  playClick(time, isDownbeat = false) {
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isDownbeat ? 1320 : 880, time);
    env.gain.setValueAtTime(0.18, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  /**
   * Convert 6-string absolute frets + capo into active MIDI notes
   */
  fretsToMidi(absoluteFrets, capo = 0) {
    const notes = [];
    for (let s = 0; s < 6; s++) {
      const f = absoluteFrets[s];
      if (typeof f === 'number' && f >= 0) {
        notes.push({ string: s, midi: STANDARD_TUNING_MIDI[s] + f + capo });
      }
    }
    return notes;
  }

  /**
   * Strum a chord once (used when clicking a diagram or during playback)
   * direction: 'D' | 'A' | 'U' | 'X' | 'ARP'
   */
  strumChord(absoluteFrets, { direction = 'D', capo = 0, arpStringIndex = null } = {}) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime + 0.01;

    if (direction === 'X') {
      this.playChuck(now, 0.85);
      return;
    }

    const notes = this.fretsToMidi(absoluteFrets, capo);
    if (!notes.length) return;

    if (direction === 'ARP' && arpStringIndex !== null) {
      const target = notes.find((n) => n.string === arpStringIndex) || notes[0];
      this.pluckString(midiToFreq(target.midi), now, 0.72, 1.8);
      return;
    }

    const isUp = direction === 'U';
    const isAccent = direction === 'A';
    const velocity = isAccent ? 0.95 : isUp ? 0.56 : 0.72;
    const ordered = isUp ? [...notes].reverse().slice(0, 4) : notes;
    const spread = isAccent ? 0.015 : isUp ? 0.014 : 0.022;
    const duration = isAccent ? 1.9 : isUp ? 1.15 : 1.5;

    ordered.forEach((n, idx) => {
      this.pluckString(midiToFreq(n.midi), now + idx * spread, velocity, duration);
    });
  }

  /**
   * Start looping a chord progression using the given strumming pattern
   */
  startLoop({ getChords, getPattern, getBpm, getCapo, getVoicing, onTick, onStop }) {
    this.stop();
    this.ensureContext();
    this.isPlaying = true;
    this.stepIndex = 0;
    this.chordIndex = 0;
    this._onStop = onStop;

    const tick = () => {
      if (!this.isPlaying) return;

      const pattern = getPattern();
      const chords = getChords();
      const bpm = getBpm();
      const capo = getCapo();

      if (!chords.length || !pattern.steps.length) {
        this.stop();
        return;
      }

      const steps = pattern.steps;
      const stepIdx = this.stepIndex % steps.length;
      const chordIdx = this.chordIndex % chords.length;
      const chordName = chords[chordIdx];
      const stepType = steps[stepIdx];
      const voicing = getVoicing(chordName);

      // Metronome click on quarter-note beats
      if (this.metronomeEnabled) {
        const sub = pattern.subdivision || 8;
        const clickEvery = sub === 16 ? 4 : sub === 6 ? 3 : 2;
        if (stepIdx % clickEvery === 0) {
          this.playClick(this.ctx.currentTime + 0.01, stepIdx === 0);
        }
      }

      // Play guitar sound
      if (stepType !== '-' && voicing) {
        if (pattern.isArpeggio) {
          const activeStrings = voicing.absoluteFrets
            .map((f, i) => (f >= 0 ? i : -1))
            .filter((i) => i >= 0);
          const bassIdx = activeStrings[0] ?? 0;
          const arpOrder = pattern.arpeggioOrder || [0, 2, 3, 4, 5, 4, 3, 2];
          const rawTarget = stepIdx === 0 ? bassIdx : arpOrder[stepIdx % arpOrder.length];
          const strIdx = rawTarget === 0 ? bassIdx : Math.min(5, Math.max(bassIdx, rawTarget));
          this.strumChord(voicing.absoluteFrets, { direction: 'ARP', capo, arpStringIndex: strIdx });
        } else {
          this.strumChord(voicing.absoluteFrets, { direction: stepType, capo });
        }
      }

      if (onTick) {
        onTick({ stepIdx, chordIdx, chordName, stepType });
      }

      // Advance indices
      this.stepIndex++;
      if (this.stepIndex >= steps.length) {
        this.stepIndex = 0;
        this.chordIndex = (this.chordIndex + 1) % chords.length;
      }

      // Compute step duration in ms:
      // 4/4 8th notes  = 2 steps per quarter beat
      // 4/4 16th notes = 4 steps per quarter beat
      // 6/8 compound   = 3 eighth-note steps per dotted-quarter beat (true 6/8 feel!)
      const stepsPerBeat = pattern.subdivision === 16 ? 4 : pattern.subdivision === 6 ? 3 : 2;
      const stepMs = (60 / bpm / stepsPerBeat) * 1000;
      this.timerId = window.setTimeout(tick, stepMs);
    };

    tick();
  }

  stop() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this._onStop) {
      const cb = this._onStop;
      this._onStop = null;
      cb();
    }
  }

  /**
   * Real-time Audio BPM Detection directly on an official iTunes 30-second audio preview.
   * Works 100% statically on GitHub Pages (audio-ssl.itunes.apple.com sends CORS: *)
   * using OfflineAudioContext low-pass filter (150 Hz) + onset autocorrelation.
   */
  async detectBpmFromPreview(previewUrl) {
    if (!previewUrl) return null;
    try {
      const res = await fetch(previewUrl, { mode: 'cors' });
      if (!res.ok) return null;
      const arrayBuf = await res.arrayBuffer();

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const decodeCtx = new AudioCtx();
      const audioBuffer = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
      decodeCtx.close().catch(() => {});

      // Render a low-pass filtered mono signal (150 Hz) to isolate drum/bass beats
      const sampleRate = audioBuffer.sampleRate;
      const offline = new OfflineAudioContext(1, audioBuffer.length, sampleRate);
      const src = offline.createBufferSource();
      src.buffer = audioBuffer;

      const lowpass = offline.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 150;
      lowpass.Q.value = 1;

      src.connect(lowpass);
      lowpass.connect(offline.destination);
      src.start(0);

      const filtered = await offline.startRendering();
      const data = filtered.getChannelData(0);

      // Compute short-window RMS energy envelope (~100 frames/sec)
      const hop = Math.floor(sampleRate / 100);
      const numFrames = Math.floor(data.length / hop);
      const energy = new Float32Array(numFrames);
      for (let i = 0; i < numFrames; i++) {
        let sum = 0;
        const offset = i * hop;
        for (let j = 0; j < hop; j++) {
          const v = data[offset + j];
          sum += v * v;
        }
        energy[i] = Math.sqrt(sum / hop);
      }

      // Onset strength (positive half-wave rectified difference)
      const onset = new Float32Array(numFrames);
      for (let i = 1; i < numFrames; i++) {
        const diff = energy[i] - energy[i - 1];
        onset[i] = diff > 0 ? diff : 0;
      }

      // Autocorrelation across candidate tempos 60..160 BPM (in frames at 100 fps)
      const fps = sampleRate / hop;
      const scores = [];
      for (let bpm = 60; bpm <= 160; bpm++) {
        const lag = Math.round((60 * fps) / bpm);
        let corr = 0;
        for (let i = 0; i < numFrames - lag; i++) {
          corr += onset[i] * onset[i + lag];
        }
        // Also add double-lag harmonic reinforcement (2 beats) for rhythmic stability
        const lag2 = lag * 2;
        if (lag2 < numFrames) {
          let corr2 = 0;
          for (let i = 0; i < numFrames - lag2; i++) {
            corr2 += onset[i] * onset[i + lag2];
          }
          corr += corr2 * 0.5;
        }
        scores.push({ bpm, corr });
      }

      scores.sort((a, b) => b.corr - a.corr);
      const best = scores[0];
      const median = scores[Math.floor(scores.length / 2)]?.corr || 0.0001;
      const confidence = Math.min(99, Math.max(40, Math.round((best.corr / (median * 2.5)) * 100)));

      return { bpm: best.bpm, confidence };
    } catch (err) {
      console.warn('Audio BPM detection skipped:', err);
      return null;
    }
  }
}

export const guitarAudio = new GuitarAudioEngine();
