import './style.css'
import { Visualizer } from './visual/Visualizer'
import { GenerativeAudio } from './visual/GenerativeAudio'
import { UI } from './ui/UI'
import * as auth from './spotify/auth'
import * as api from './spotify/api'
import { SpotifyPlayer } from './spotify/player'
import { DEFAULT_QUERY, REDIRECT_URI, isConfigured } from './config'
import type { Album, Artist } from './types'

const canvas = document.getElementById('scene') as HTMLCanvasElement
const app = document.getElementById('app') as HTMLElement

const viz = new Visualizer(canvas)
const audio = new GenerativeAudio()
const ui = new UI(app)
const player = new SpotifyPlayer()

let lastArtist: Artist | null = null
let lastAlbums: Album[] = []

// Spotify only emits player_state_changed on changes, so we interpolate the
// progress bar locally between events.
let progress: { positionMs: number; durationMs: number; paused: boolean; at: number } | null = null

// ---- Boot -------------------------------------------------------------------

async function boot() {
  startRenderLoop()

  if (!isConfigured()) {
    ui.showSetup(REDIRECT_URI)
    return
  }

  try {
    await auth.handleRedirectCallback()
  } catch (e) {
    console.error(e)
    ui.toast('เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง')
  }

  if (!auth.isLoggedIn()) {
    ui.showLogin()
    ui.onLogin = () => void auth.login()
    return
  }

  wireAppCallbacks()
  ui.showAuthed()

  // Fetch the profile first: gives us the market (required by catalog endpoints
  // to avoid misleading 400s) and lets us warn non-Premium users early.
  try {
    const me = await api.getCurrentUser()
    api.setMarket(me.country)
    if (me.product && me.product !== 'premium') {
      ui.toast('บัญชีนี้ไม่ใช่ Premium — เลือกอัลบั้ม/ดูเพลงได้ แต่จะเล่นเพลงเต็มไม่ได้')
    }
  } catch (e) {
    handleApiError(e)
  }

  ui.showBrowse(DEFAULT_QUERY)
  void doSearch(DEFAULT_QUERY)
  void initPlayer()
}

async function initPlayer() {
  player.onStateChange = (state) => {
    if (!state) return
    progress = { positionMs: state.positionMs, durationMs: state.durationMs, paused: state.paused, at: performance.now() }
    audio.setPlaying(!state.paused)
    ui.setNowPlaying(state)
  }
  player.onError = (type, message) => {
    if (type === 'account_error') {
      ui.toast('บัญชีนี้ไม่ใช่ Premium — การเล่นเพลงผ่านเบราว์เซอร์ต้องใช้ Spotify Premium')
    } else if (type === 'authentication_error') {
      auth.logout()
      ui.showLogin()
      ui.onLogin = () => void auth.login()
    } else {
      ui.toast(`Spotify: ${message}`)
    }
  }
  try {
    await player.init()
  } catch (e) {
    console.error(e)
  }
}

// ---- UI -> app --------------------------------------------------------------

function wireAppCallbacks() {
  ui.onLogout = () => {
    auth.logout()
    location.reload()
  }

  ui.onSearch = (query) => {
    ui.showBrowse(query)
    void doSearch(query || DEFAULT_QUERY)
  }

  ui.onSelectArtist = async (artist) => {
    try {
      const albums = await api.getArtistAlbums(artist.id)
      lastArtist = artist
      lastAlbums = albums
      ui.showAlbums(artist, albums)
    } catch (e) {
      handleApiError(e)
    }
  }

  ui.onSelectAlbum = async (album) => {
    try {
      const full = await api.getAlbum(album.id)
      viz.setAlbum(full)
      ui.showAlbumDetail(full, goBackFromAlbum)
    } catch (e) {
      handleApiError(e)
    }
  }

  ui.onPlayTrack = async (album, index) => {
    if (!player.deviceId) {
      ui.toast('ตัวเล่นเพลงกำลังเชื่อมต่อ… รออีกครู่แล้วลองใหม่')
      return
    }
    viz.setAlbum(album)
    try {
      await api.playAlbum(player.deviceId, album.uri, index)
    } catch (e) {
      handleApiError(e)
    }
  }

  ui.onToggle = () => player.togglePlay()
  ui.onNext = () => player.next()
  ui.onPrev = () => player.previous()
  ui.onSeek = (frac) => {
    if (progress) player.seek(frac * progress.durationMs)
  }
}

function goBackFromAlbum() {
  if (lastArtist) {
    ui.showAlbums(lastArtist, lastAlbums)
  } else {
    ui.showBrowse(DEFAULT_QUERY)
    void doSearch(DEFAULT_QUERY)
  }
}

async function doSearch(query: string) {
  try {
    const artists = await api.searchArtists(query)
    ui.setArtists(artists)
  } catch (e) {
    handleApiError(e)
  }
}

function handleApiError(e: unknown) {
  console.error(e)
  if (e instanceof api.SpotifyError && e.status === 401) {
    ui.toast('เซสชันหมดอายุ — กำลังพากลับไปล็อกอินใหม่')
    auth.logout()
    setTimeout(() => location.reload(), 1500)
  } else if (e instanceof api.SpotifyError) {
    ui.toast(`เรียก Spotify ไม่สำเร็จ: ${e.message}`)
  } else {
    ui.toast('เกิดข้อผิดพลาดในการเชื่อมต่อ Spotify')
  }
}

// ---- Render loop ------------------------------------------------------------

function startRenderLoop() {
  function frame() {
    const t = performance.now() / 1000
    audio.update(t)
    viz.update(audio.getBands(), audio.getFrequencies(), audio.getWaveform())

    if (progress) {
      const pos = progress.paused ? progress.positionMs : progress.positionMs + (performance.now() - progress.at)
      ui.setProgress(Math.min(pos, progress.durationMs), progress.durationMs)
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

void boot()
