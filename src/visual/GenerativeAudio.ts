import type { AudioBands } from '../types'

/**
 * Synthesizes plausible "spectrum" + "waveform" + energy bands so the Three.js
 * visualizer has something musical-looking to react to.
 *
 * Why this exists: Spotify's Web Playback SDK plays DRM-protected audio that the
 * Web Audio API cannot read, and the Audio Analysis / Features endpoints are
 * deprecated for new apps. So we can't read the real waveform or beat grid — we
 * animate generatively and gate everything on whether Spotify is playing.
 */
export class GenerativeAudio {
  /** Number of spectrum bars — keep in sync with the visualizer's bar count. */
  readonly bins = 96
  private readonly freq = new Uint8Array(this.bins)
  private readonly freqSmooth = new Float32Array(this.bins)
  /** Oscilloscope samples in roughly [-1, 1]. */
  private readonly wave = new Float32Array(128)

  private bands: AudioBands = { bass: 0, mid: 0, treble: 0, level: 0 }
  private playing = false
  private bpm = 120 // no real tempo available; a steady default keeps it alive

  private envelope = 0 // smoothed "is music happening"
  private bassS = 0
  private midS = 0
  private trebS = 0

  setPlaying(playing: boolean) {
    this.playing = playing
  }

  /** Call once per frame with elapsed seconds. */
  update(t: number) {
    const target = this.playing ? 1 : 0
    this.envelope += (target - this.envelope) * 0.04
    const e = this.envelope

    const beat = (t * this.bpm) / 60
    const beatEnv = Math.pow(1 - (beat - Math.floor(beat)), 2.2) // spike each beat
    const groove = 0.6 + 0.4 * Math.sin(t * 0.5) // slow swell so it's not monotone

    // Band targets with fast attack / slow decay (feels percussive)
    const bassT = e * (0.3 + 0.7 * beatEnv) * groove
    const midT = e * (0.28 + 0.22 * osc(t, 1.7) + 0.16 * osc(t, 3.3) + 0.1 * osc(t, 5.0))
    const trebT = e * (0.18 + 0.18 * osc(t, 5.3) + 0.12 * osc(t, 9.1) + 0.08 * Math.random())
    this.bassS = approach(this.bassS, bassT, bassT > this.bassS ? 0.5 : 0.12)
    this.midS = approach(this.midS, midT, midT > this.midS ? 0.4 : 0.1)
    this.trebS = approach(this.trebS, trebT, trebT > this.trebS ? 0.6 : 0.18)
    this.bands = { bass: this.bassS, mid: this.midS, treble: this.trebS, level: (this.bassS + this.midS + this.trebS) / 3 }

    // Spectrum: low→high shape with wobble + fine detail, kicked by the beat
    for (let i = 0; i < this.bins; i++) {
      const norm = i / this.bins
      const band = norm < 0.18 ? this.bassS : norm < 0.6 ? this.midS : this.trebS
      const falloff = Math.exp(-norm * 1.6)
      const wob = 0.55 + 0.45 * Math.sin(t * (2 + norm * 7) + i * 0.5)
      const detail = 0.5 + 0.5 * Math.sin(t * (6 + norm * 12) + i * 1.7)
      const v = clamp01(band * (0.6 + 0.4 * wob) * (0.7 + 0.3 * detail) * (0.5 + 0.8 * falloff) + (norm < 0.2 ? beatEnv * 0.25 * e : 0))
      // attack fast, release slow → organic motion
      this.freqSmooth[i] += (v - this.freqSmooth[i]) * (v > this.freqSmooth[i] ? 0.5 : 0.16)
      this.freq[i] = Math.round(clamp01(this.freqSmooth[i]) * 255)
    }

    // Waveform: layered sines scaled by energy + beat
    const amp = 0.15 + this.bands.level * 0.9
    const n = this.wave.length
    for (let i = 0; i < n; i++) {
      const x = i / n
      const w =
        Math.sin(x * Math.PI * 8 + t * 6) * 0.5 +
        Math.sin(x * Math.PI * 16 + t * 3) * 0.3 +
        Math.sin(x * Math.PI * 4 - t * 4) * 0.4 +
        (Math.random() - 0.5) * 0.12 * this.trebS
      this.wave[i] = w * amp * (0.6 + 0.6 * beatEnv)
    }
  }

  getBands(): AudioBands {
    return this.bands
  }
  getFrequencies(): Uint8Array {
    return this.freq
  }
  getWaveform(): Float32Array {
    return this.wave
  }
}

function osc(t: number, hz: number): number {
  return 0.5 + 0.5 * Math.sin(t * hz)
}
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}
function approach(cur: number, target: number, factor: number): number {
  return cur + (target - cur) * factor
}
