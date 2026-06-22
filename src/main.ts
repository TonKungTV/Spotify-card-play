import './style.css'
import { albums } from './data/albums'
import { AudioEngine } from './audio/AudioEngine'
import { Visualizer } from './visual/Visualizer'
import { UI } from './ui/UI'
import type { Album, Track } from './types'

const canvas = document.getElementById('scene') as HTMLCanvasElement
const app = document.getElementById('app') as HTMLElement

const audio = new AudioEngine()
const viz = new Visualizer(canvas)
const ui = new UI(app, albums)

let playingAlbum: Album | null = null
let playingTrack: Track | null = null

// ---- UI -> app actions --------------------------------------------------------

ui.onSelectAlbum = (album) => {
  viz.setAlbum(album)
  ui.showAlbum(album)
}

ui.onBack = () => {
  // Keep the visualizer themed to whatever is currently playing (or idle).
  viz.setAlbum(playingAlbum)
  ui.showHome()
}

ui.onPlayTrack = async (album, track) => {
  playingAlbum = album
  playingTrack = track
  viz.setAlbum(album)
  try {
    await audio.loadAndPlay(track.src)
    ui.setNowPlaying(album, track, false)
  } catch {
    // No audio file yet -> fall back to the demo synth so the visualizer still reacts.
    audio.startDemo()
    ui.setNowPlaying(album, track, true)
    ui.toast('ยังไม่มีไฟล์เพลงนี้ — กำลังเล่นเสียงเดโมแทน (ดูวิธีเพิ่มเพลงใน public/music/README.md)')
  }
}

ui.onTogglePlay = () => audio.toggle()

ui.onSeek = (frac) => audio.seek(frac * audio.duration)

ui.onPlayDemo = () => {
  // Theme to the first album so the demo looks intentional.
  const album = playingAlbum ?? albums[0]
  const track = playingTrack ?? album.tracks[0]
  playingAlbum = album
  playingTrack = track
  viz.setAlbum(album)
  audio.startDemo()
  ui.setNowPlaying(album, track, true)
}

// ---- app -> UI state ----------------------------------------------------------

audio.onStateChange = (playing) => ui.setPlaying(playing)
audio.onTimeUpdate = (current, duration) => ui.setProgress(current, duration)

audio.onEnded = () => {
  // Auto-advance to the next track in the album.
  if (!playingAlbum || !playingTrack) return
  const idx = playingAlbum.tracks.findIndex((t) => t.id === playingTrack!.id)
  const next = playingAlbum.tracks[idx + 1]
  if (next) void ui.onPlayTrack(playingAlbum, next)
}

// ---- Render loop --------------------------------------------------------------

function loop() {
  viz.update(audio.getBands(), audio.getFrequencies())
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
