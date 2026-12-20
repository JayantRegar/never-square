/**
 * Optional procedural Web Audio API sound effects (zero external audio files).
 * Muted by default and unlocked lazily only after user interaction.
 */

import { state } from './state.js';

let ctx = null;
let lastTickMs = 0;

function ensureContext() {
  if (!state.soundEnabled) return null;
  if (!ctx && typeof window !== 'undefined') {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function makeNoiseBuffer(audio, durationSec) {
  const length = Math.max(1, Math.floor(audio.sampleRate * durationSec));
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export const sfx = {
  unlock() {
    if (!state.soundEnabled) return;
    ensureContext();
  },

  click() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.032);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.04);
  },

  tick() {
    const now = performance.now();
    if (now - lastTickMs < 75) return;
    lastTickMs = now;
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(910, t);
    gain.gain.setValueAtTime(0.025, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.018);
  },

  snap() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, t);
    gain.gain.setValueAtTime(0.03, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.024);
  },

  hiss() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const src = audio.createBufferSource();
    src.buffer = makeNoiseBuffer(audio, 0.18);
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350, t);
    filter.Q.setValueAtTime(2.4, t);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.175);
    src.connect(filter).connect(gain).connect(audio.destination);
    src.start(t);
  },

  rip() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const src = audio.createBufferSource();
    src.buffer = makeNoiseBuffer(audio, 0.22);
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, t);
    filter.frequency.exponentialRampToValueAtTime(3800, t + 0.2);
    filter.Q.setValueAtTime(1.6, t);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    src.connect(filter).connect(gain).connect(audio.destination);
    src.start(t);
  },

  crack() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const src = audio.createBufferSource();
    src.buffer = makeNoiseBuffer(audio, 0.16);
    const gainN = audio.createGain();
    gainN.gain.setValueAtTime(0.09, t);
    gainN.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(gainN).connect(audio.destination);
    src.start(t);

    const osc = audio.createOscillator();
    const gainO = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.26);
    gainO.gain.setValueAtTime(0.075, t);
    gainO.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
    osc.connect(gainO).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  },

  drill() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.linearRampToValueAtTime(215, t + 0.21);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, t);
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
    osc.connect(filter).connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.24);
  },

  chime() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      const start = t + i * 0.09;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.06, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  },
};
