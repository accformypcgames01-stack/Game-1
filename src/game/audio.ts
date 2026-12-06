import { EliminationEffectConfig, WeaponFireAudioConfig, WeaponId, WeaponSkin } from './types';
import { DEFAULT_FIRE_SOUNDS, WEAPONS } from './weapons';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public masterVolume = 0.65;
  public sfxVolume = 0.85;
  public uiVolume = 0.7;
  public muted = false;
  public hitSoundEnhance = true;
  public footstepBoost = true;
  public tacticalAlerts = true;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.masterVolume <= 0.005) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.0;
      const buf = this.ctx.createBuffer(1, length, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public playGunshot(
    weaponId: WeaponId,
    distance = 0,
    skin?: WeaponSkin | null,
    overrideFireSound?: WeaponFireAudioConfig | null,
    overridePitchMult?: number,
    overrideBassBoost?: number,
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const atten = Math.max(0.08, 1 - distance / 55);
    const vol = this.masterVolume * this.sfxVolume * atten;
    const now = ctx.currentTime;
    const pitchMult = Math.max(0.55, Math.min(1.85, overridePitchMult ?? skin?.soundProfile?.firePitchMult ?? 1));
    const bassBoost = Math.max(0.6, Math.min(1.8, overrideBassBoost ?? skin?.soundProfile?.fireBassBoost ?? 1));
    const profile: WeaponFireAudioConfig =
      overrideFireSound || skin?.soundProfile?.fireSound || DEFAULT_FIRE_SOUNDS[weaponId];

    // 1) Distinct weapon body transient
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = profile.bodyWave || 'triangle';
    const bStart = Math.max(35, Math.min(2800, profile.startFreqHz * pitchMult));
    const bEnd = Math.max(20, Math.min(1800, profile.endFreqHz * pitchMult));
    const bDur = Math.max(0.06, Math.min(0.55, profile.bodyDurSec));
    osc.frequency.setValueAtTime(bStart, now);
    osc.frequency.exponentialRampToValueAtTime(bEnd, now + bDur);
    oscGain.gain.setValueAtTime(Math.max(0.05, Math.min(0.8, profile.bodyGain)) * vol * bassBoost, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + bDur);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + bDur + 0.02);

    // 2) Sub-bass chest thump
    if (profile.subGain > 0.02) {
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = 'sine';
      const sFreq = Math.max(32, Math.min(240, profile.subStartHz * pitchMult));
      const sDur = Math.max(0.06, Math.min(0.6, profile.subDurSec));
      subOsc.frequency.setValueAtTime(sFreq, now);
      subOsc.frequency.exponentialRampToValueAtTime(24, now + sDur);
      subGain.gain.setValueAtTime(Math.max(0.04, Math.min(0.75, profile.subGain)) * vol * bassBoost, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + sDur);
      subOsc.connect(subGain).connect(ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + sDur + 0.02);
    }

    // 3) Weapon/skin harmonic signature (e.g. Locus zing, Outlaw ping, Cyber/Plasma skin shimmer)
    const hasSkinFx =
      skin &&
      (skin.finish === 'cyber_glow' ||
        skin.finish === 'lava' ||
        skin.soundProfile?.inspectToneType === 'cyber_chime' ||
        skin.soundProfile?.inspectToneType === 'plasma_hum' ||
        skin.soundProfile?.inspectToneType === 'crystal_bell');
    const hGainVal = profile.harmonicGain ?? (hasSkinFx ? 0.14 : 0);
    if (hGainVal > 0.01) {
      const hOsc = ctx.createOscillator();
      const hGain = ctx.createGain();
      hOsc.type = profile.harmonicWave || 'sine';
      const hStart = Math.max(120, Math.min(3400, (profile.harmonicStartHz ?? 980) * pitchMult));
      const hEnd = Math.max(60, Math.min(3000, (profile.harmonicEndHz ?? 340) * pitchMult));
      const hDur = Math.max(0.05, Math.min(0.45, profile.harmonicDurSec ?? 0.16));
      hOsc.frequency.setValueAtTime(hStart, now);
      hOsc.frequency.exponentialRampToValueAtTime(hEnd, now + hDur);
      hGain.gain.setValueAtTime(Math.min(0.35, hGainVal) * vol, now);
      hGain.gain.exponentialRampToValueAtTime(0.001, now + hDur);
      hOsc.connect(hGain).connect(ctx.destination);
      hOsc.start(now);
      hOsc.stop(now + hDur + 0.02);
    }

    // 4) Propellant crack / energy blast noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(220, Math.min(3400, profile.crackFreqHz * pitchMult)), now);
    filter.Q.value = Math.max(0.35, Math.min(3.0, profile.crackQ));

    const nGain = ctx.createGain();
    const nDur = Math.max(0.06, Math.min(0.65, profile.crackDurSec));
    nGain.gain.setValueAtTime(Math.max(0.06, Math.min(0.75, profile.crackGain)) * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + nDur);

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + nDur + 0.02);

    // 5) Mechanical follow-up (bolt rack, pump clack, lever snap, or cyber cooldown click)
    if (profile.mechDelaySec && profile.mechGain && distance < 22) {
      const mAt = now + Math.max(0.04, Math.min(0.75, profile.mechDelaySec));
      const mOsc = ctx.createOscillator();
      const mGain = ctx.createGain();
      mOsc.type = 'square';
      mOsc.frequency.setValueAtTime(Math.max(120, (profile.mechStartHz ?? 640) * pitchMult), mAt);
      mOsc.frequency.exponentialRampToValueAtTime(Math.max(80, (profile.mechEndHz ?? 360) * pitchMult), mAt + 0.055);
      mGain.gain.setValueAtTime(Math.min(0.24, profile.mechGain) * vol, mAt);
      mGain.gain.exponentialRampToValueAtTime(0.001, mAt + 0.06);
      mOsc.connect(mGain).connect(ctx.destination);
      mOsc.start(mAt);
      mOsc.stop(mAt + 0.07);
    }
  }

  public playWeaponInspect(weaponId: WeaponId, skin?: WeaponSkin | null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume;

    if (skin?.soundProfile?.inspectNotes && skin.soundProfile.inspectNotes.length > 0) {
      for (const note of skin.soundProfile.inspectNotes.slice(0, 10)) {
        const start = now + Math.max(0, Math.min(3.5, note.delaySec));
        const dur = Math.max(0.04, Math.min(1.4, note.durationSec));
        const freq = Math.max(60, Math.min(3600, note.freqHz));
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = note.wave || 'sine';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.86), start + dur);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(Math.max(0.04, Math.min(0.45, note.gain)) * vol, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      }
      return;
    }

    const spec = WEAPONS[weaponId];
    if (spec?.isMelee) {
      const notes = [
        { delay: 0.02, freq: 240, end: 520, dur: 0.28, wave: 'sawtooth' as OscillatorType },
        { delay: 0.38, freq: 620, end: 360, dur: 0.24, wave: 'triangle' as OscillatorType },
        { delay: 0.85, freq: 440, end: 280, dur: 0.3, wave: 'sine' as OscillatorType },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = n.wave;
        osc.frequency.setValueAtTime(n.freq, now + n.delay);
        osc.frequency.exponentialRampToValueAtTime(n.end, now + n.delay + n.dur);
        gain.gain.setValueAtTime(0.15 * vol, now + n.delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.delay + n.dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.dur + 0.02);
      }
      return;
    }

    // Default mechanical weapon inspection foley
    const steps =
      spec?.category === 'Sniper'
        ? [
            { t: 0.06, f: 520 },
            { t: 0.38, f: 780 },
            { t: 0.92, f: 640 },
            { t: 1.45, f: 920 },
          ]
        : [
            { t: 0.05, f: 460 },
            { t: 0.42, f: 690 },
            { t: 1.15, f: 840 },
          ];
    for (const s of steps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(s.f, now + s.t);
      osc.frequency.exponentialRampToValueAtTime(s.f * 0.48, now + s.t + 0.045);
      gain.gain.setValueAtTime(0.11 * vol, now + s.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + s.t + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + s.t);
      osc.stop(now + s.t + 0.06);
    }
  }

  public playHitmarker(headshot: boolean, killed: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const enhanceScale = this.hitSoundEnhance ? 1.25 : 0.85;
    const vol = this.masterVolume * this.sfxVolume * 0.45 * enhanceScale;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(headshot ? 1950 : 1280, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1320 : 640, now + 0.055);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);

    if (killed && this.tacticalAlerts) {
      const kOsc = ctx.createOscillator();
      const kGain = ctx.createGain();
      kOsc.type = 'triangle';
      kOsc.frequency.setValueAtTime(880, now + 0.03);
      kOsc.frequency.setValueAtTime(1320, now + 0.08);
      kGain.gain.setValueAtTime(this.masterVolume * this.uiVolume * 0.4, now + 0.03);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      kOsc.connect(kGain).connect(ctx.destination);
      kOsc.start(now + 0.03);
      kOsc.stop(now + 0.2);
    }
  }

  public playSlide() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.48);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24 * this.masterVolume * this.sfxVolume, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.54);
  }

  public playClimb(tallVault = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume;

    // Glove / hand ledge grab thud
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(tallVault ? 140 : 175, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    oGain.gain.setValueAtTime(0.24 * vol, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    // Scuff / mantle brush
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(640, now + 0.06);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.26);
    filter.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16 * vol, now + 0.06);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(now + 0.06);
    src.stop(now + 0.3);
  }

  public playFootstep(sprinting: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(sprinting ? 480 : 320, now);

    const boost = this.footstepBoost ? 1.35 : 0.85;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime((sprinting ? 0.13 : 0.08) * this.masterVolume * this.sfxVolume * boost, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.08);
  }

  public playReload() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const clicks = [0, 0.35, 0.78];
    const freqs = [620, 480, 920];
    clicks.forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freqs[i], now + offset);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.5, now + offset + 0.04);
      gain.gain.setValueAtTime(0.14 * this.masterVolume * this.sfxVolume, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });
  }

  public playAmmoPickup() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.masterVolume * this.sfxVolume;
    const notes = [
      { delay: 0, f1: 420, f2: 640, dur: 0.08, wave: 'triangle' as OscillatorType, gain: 0.22 },
      { delay: 0.065, f1: 680, f2: 1020, dur: 0.1, wave: 'triangle' as OscillatorType, gain: 0.24 },
      { delay: 0.135, f1: 960, f2: 1420, dur: 0.16, wave: 'sine' as OscillatorType, gain: 0.22 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.wave;
      osc.frequency.setValueAtTime(n.f1, now + n.delay);
      osc.frequency.exponentialRampToValueAtTime(n.f2, now + n.delay + n.dur);
      gain.gain.setValueAtTime(n.gain * vol, now + n.delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.delay + n.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.delay);
      osc.stop(now + n.delay + n.dur + 0.02);
    }
  }

  public playDamageTaken() {
    if (!this.tacticalAlerts) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    gain.gain.setValueAtTime(0.26 * this.masterVolume * this.uiVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playEliminationEffect(effect: EliminationEffectConfig, distance = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const atten = Math.max(0.14, 1 - distance / 52);
    const vol = this.masterVolume * this.sfxVolume * atten;
    const now = ctx.currentTime;

    const steps = effect.soundEffect?.steps || [];
    for (const step of steps.slice(0, 10)) {
      const start = now + Math.max(0, Math.min(2.8, step.delaySec || 0));
      const dur = Math.max(0.05, Math.min(1.2, step.durationSec || 0.25));
      const fStart = Math.max(35, Math.min(3600, step.freqHz || 440));
      const fEnd = Math.max(28, Math.min(3600, step.endFreqHz || 180));
      const gPeak = Math.max(0.04, Math.min(0.45, step.gain || 0.24)) * vol;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.wave || 'triangle';
      osc.frequency.setValueAtTime(fStart, start);
      osc.frequency.exponentialRampToValueAtTime(fEnd, start + dur);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(gPeak, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);

      if (step.noiseBurst && this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(Math.max(240, fStart * 1.4), start);
        filter.Q.value = 0.85;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(gPeak * 0.85, start);
        nGain.gain.exponentialRampToValueAtTime(0.001, start + Math.min(0.45, dur));
        src.connect(filter).connect(nGain).connect(ctx.destination);
        src.start(start);
        src.stop(start + Math.min(0.48, dur + 0.02));
      }
    }
  }
}

export const audioEngine = new TacticalAudioEngine();
