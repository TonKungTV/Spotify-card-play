import type { AudioBands } from '../types'

/**
 * Synthesizes plausible "spectrum" + energy bands so the Three.js visualizer
 * has something musical-looking to react to.
 *
 * Why this exists: Spotify's Web Playback SDK plays DRM-protected audio that
 * cannot be read by the Web Audio API, and the Audio Analysis / Audio Features
 * endpoints were deprecated for new apps (Nov 2024). So we can't read the real
 * waveform or beat grid — instead we animate generatively and gate everything
 * on whether Spotify is currently playing.
 */
export class GenerativeAudio {
  private readonly bins = 128
  private readonly freq = new Uint8Array(128)
  private bands: AudioBands = { bass: 0, mid: 0, treble: 0, level: 0 }

  private playing = false
  private bpm = 120 // no real tempo available; a steady default just looks alive
  private envelope = 0 // smoothed 0..1 "is music happening" factor

  setPlaying(playing: boolean) {
    this.playing = playing
  }

  /** Call once per frame with elapsed seconds. */
  update(t: number) {
    const target = this.playing ? 1 : 0
    this.envelope += (target - this.envelope) * 0.05
    const e = this.envelope

    const beat = (t * this.bpm) / 60
    const beatEnv = Math.pow(1 - (beat - Math.floor(beat)), 2.5) // spike on each beat

    // Bands
    const bass = e * (0.35 + 0.65 * beatEnv)
    const mid = e * (0.3 + 0.25 * osc(t, 1.7) + 0.15 * osc(t, 3.1))
    const treble = e * (0.2 + 0.2 * osc(t, 5.3) + 0.1 * osc(t, 8.1))
    this.bands = { bass, mid, treble, level: (bass + mid + treble) / 3 }

    // Spectrum: energy concentrated in the lows, wobbling per-bin, kicked by the beat
    for (let i = 0; i < this.bins; i++) {
      const norm = i / this.bins
      const falloff = Math.exp(-norm * 2.2)
      const wobble = 0.5 + 0.5 * Math.sin(t * (1.2 + norm * 6) + i * 0.6)
      const lowKick = norm < 0.25 ? beatEnv * 0.9 : 0
      const v = clamp01(e * (falloff * 0.7 + 0.3 * wobble * falloff + lowKick))
      this.freq[i] = Math.round(v * 255)
    }
  }

  getBands(): AudioBands {
    return this.bands
  }
  getFrequencies(): Uint8Array {
    return this.freq
  }
}

function osc(t: number, hz: number): number {
  return 0.5 + 0.5 * Math.sin(t * hz)
}
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}
