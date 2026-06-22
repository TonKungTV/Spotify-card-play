import type { Album, Artist } from '../types'
import type { PlayerState } from '../spotify/player'

/**
 * All DOM. Views: setup (missing client id), login, browse (artist search),
 * albums (an artist's albums), album detail (track list), plus the persistent
 * now-playing bar. Talks to main.ts only through the on-callbacks and show/set methods.
 */
export class UI {
  onLogin: () => void = () => {}
  onLogout: () => void = () => {}
  onSearch: (query: string) => void = () => {}
  onSelectArtist: (artist: Artist) => void = () => {}
  onSelectAlbum: (album: Album) => void = () => {}
  onPlayTrack: (album: Album, index: number) => void = () => {}
  onToggle: () => void = () => {}
  onNext: () => void = () => {}
  onPrev: () => void = () => {}
  onSeek: (frac: number) => void = () => {}

  private readonly view: HTMLElement
  private readonly nowbar: HTMLElement
  private readonly authSlot: HTMLElement

  private currentAlbum: Album | null = null
  private currentTrackId: string | null = null

  private npFill: HTMLElement | null = null
  private npTime: HTMLElement | null = null
  private npToggle: HTMLElement | null = null
  private searchTimer: number | null = null
  private toastTimer: number | null = null

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <span class="logo" aria-hidden="true"></span>
          <span>SARAN <span class="sub">· Album Visualizer</span></span>
        </div>
        <div id="auth-slot"></div>
      </header>
      <main id="view"></main>
      <footer id="nowbar" class="nowbar hidden"></footer>
      <div id="toast" class="toast hidden"></div>
    `
    this.view = root.querySelector('#view')!
    this.nowbar = root.querySelector('#nowbar')!
    this.authSlot = root.querySelector('#auth-slot')!
  }

  // ---- Setup / Login ----------------------------------------------------------

  showSetup(redirectUri: string) {
    this.authSlot.innerHTML = ''
    this.view.innerHTML = `
      <div class="centered">
        <div class="card-panel">
          <h1>ตั้งค่า Spotify ก่อน 1 ครั้ง</h1>
          <p>ยังไม่ได้ใส่ <code>Client ID</code> — เปิดไฟล์ <code>src/config.ts</code> แล้ววาง Client ID ของคุณ</p>
          <ol class="steps">
            <li>ไปที่ <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a> → <b>Create app</b></li>
            <li>ใส่ <b>Redirect URI</b> ให้ตรงเป๊ะ: <code>${esc(redirectUri)}</code></li>
            <li>เลือกใช้ <b>Web Playback SDK</b> + <b>Web API</b> แล้ว Save</li>
            <li>ก็อป <b>Client ID</b> มาวางใน <code>src/config.ts</code> แล้ว refresh</li>
          </ol>
        </div>
      </div>`
  }

  showLogin() {
    this.setNowPlaying(null)
    this.authSlot.innerHTML = ''
    this.view.innerHTML = `
      <div class="centered">
        <div class="card-panel login">
          <span class="logo big" aria-hidden="true"></span>
          <h1>Album Visualizer</h1>
          <p>ล็อกอินด้วย Spotify แล้วเลือกอัลบั้มของศิลปินที่อยากฟัง<br/>ภาพจะขยับไปตามจังหวะการเล่นเพลง</p>
          <button class="primary-btn" id="login">เข้าสู่ระบบด้วย Spotify</button>
          <p class="fineprint">ต้องใช้บัญชี <b>Spotify Premium</b> เพื่อเล่นเพลงเต็มผ่านเบราว์เซอร์</p>
        </div>
      </div>`
    this.view.querySelector('#login')!.addEventListener('click', () => this.onLogin())
  }

  showAuthed() {
    this.authSlot.innerHTML = `<button class="ghost-btn" id="logout">ออกจากระบบ</button>`
    this.authSlot.querySelector('#logout')!.addEventListener('click', () => this.onLogout())
  }

  // ---- Browse (artist search) -------------------------------------------------

  showBrowse(initialQuery: string) {
    this.currentAlbum = null
    this.view.innerHTML = `
      <div class="browse">
        <h1 class="page-title">เลือกศิลปิน</h1>
        <div class="searchbar">
          <input id="search" type="search" placeholder="ค้นหาศิลปิน เช่น Saran…" value="${esc(initialQuery)}" autocomplete="off" />
        </div>
        <div class="grid" id="artist-grid"><p class="muted-note">กำลังค้นหา…</p></div>
      </div>`
    const input = this.view.querySelector<HTMLInputElement>('#search')!
    input.addEventListener('input', () => {
      if (this.searchTimer != null) clearTimeout(this.searchTimer)
      this.searchTimer = window.setTimeout(() => this.onSearch(input.value), 400)
    })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if (this.searchTimer != null) clearTimeout(this.searchTimer)
        this.onSearch(input.value)
      }
    })
  }

  setArtists(artists: Artist[]) {
    const grid = this.view.querySelector('#artist-grid')
    if (!grid) return
    if (!artists.length) {
      grid.innerHTML = `<p class="muted-note">ไม่พบศิลปิน ลองคำอื่น</p>`
      return
    }
    grid.innerHTML = artists.map(artistCard).join('')
    grid.querySelectorAll<HTMLElement>('[data-artist]').forEach((el) => {
      el.addEventListener('click', () => {
        const a = artists.find((x) => x.id === el.dataset.artist)
        if (a) this.onSelectArtist(a)
      })
    })
  }

  // ---- Albums of an artist ----------------------------------------------------

  showAlbums(artist: Artist, albums: Album[]) {
    this.currentAlbum = null
    this.view.innerHTML = `
      <div class="browse">
        <button class="back" id="back">←&nbsp; ค้นหาศิลปิน</button>
        <div class="artist-head">
          <div class="artist-avatar">${imgOrFallback(artist.image, artist.name)}</div>
          <div>
            <span class="eyebrow">ศิลปิน</span>
            <h1>${esc(artist.name)}</h1>
          </div>
        </div>
        <div class="albums-stage">${
          albums.map(floatCard).join('') || '<p class="muted-note">ไม่พบอัลบั้ม</p>'
        }</div>
      </div>`
    this.view.querySelector('#back')!.addEventListener('click', () => this.onSearch(''))
    this.view.querySelectorAll<HTMLElement>('[data-album]').forEach((el) => {
      el.addEventListener('click', () => {
        const a = albums.find((x) => x.id === el.dataset.album)
        if (a) this.onSelectAlbum(a)
      })
      attachTilt(el)
    })
  }

  // ---- Album detail -----------------------------------------------------------

  showAlbumDetail(album: Album, onBack: () => void) {
    this.currentAlbum = album
    const tracks = album.tracks
      .map(
        (t, i) => `
        <li class="track" data-index="${i}" data-track="${t.id}">
          <span class="num">${t.trackNumber || i + 1}</span>
          <span class="t-title">${esc(t.title)}</span>
          <span class="t-dur">${fmtMs(t.durationMs)}</span>
          <span class="t-icon" aria-hidden="true">▶</span>
        </li>`
      )
      .join('')

    this.view.innerHTML = `
      <div class="album-view" style="--accent:${esc(album.accent)}">
        <button class="back" id="back">←&nbsp; กลับ</button>
        <div class="album-head">
          <div class="cover-wrap">${imgOrFallback(album.cover, album.title, album.accent)}</div>
          <div class="album-meta">
            <span class="eyebrow">${esc(album.artist)}${album.year ? ' · ' + album.year : ''}</span>
            <h1>${esc(album.title)}</h1>
            <p class="count">${album.tracks.length} เพลง</p>
            <button class="play-all" id="playall">▶&nbsp; เล่นทั้งอัลบั้ม</button>
          </div>
        </div>
        <ol class="tracklist">${tracks}</ol>
      </div>`

    this.view.querySelector('#back')!.addEventListener('click', onBack)
    this.view.querySelector('#playall')!.addEventListener('click', () => this.onPlayTrack(album, 0))
    this.view.querySelectorAll<HTMLElement>('[data-index]').forEach((el) => {
      el.addEventListener('click', () => this.onPlayTrack(album, Number(el.dataset.index)))
    })
    this.highlightActiveTrack()
  }

  // ---- Now-playing bar --------------------------------------------------------

  setNowPlaying(state: PlayerState | null) {
    if (!state) {
      this.currentTrackId = null
      this.nowbar.classList.add('hidden')
      this.highlightActiveTrack()
      return
    }
    this.currentTrackId = state.trackId
    this.nowbar.classList.remove('hidden')
    this.nowbar.innerHTML = `
      <div class="np-cover">${imgOrFallback(state.cover, state.albumTitle)}</div>
      <div class="np-info">
        <strong>${esc(state.title)}</strong>
        <span>${esc(state.artist)} · ${esc(state.albumTitle)}</span>
      </div>
      <div class="np-controls">
        <button class="np-skip" id="np-prev" aria-label="เพลงก่อนหน้า">⏮</button>
        <button class="np-toggle" id="np-toggle" aria-label="เล่น/หยุด">${state.paused ? '▶' : '❚❚'}</button>
        <button class="np-skip" id="np-next" aria-label="เพลงถัดไป">⏭</button>
      </div>
      <div class="np-progress">
        <div class="np-track" id="np-seek"><div class="np-fill" id="np-fill"></div></div>
        <span class="np-time" id="np-time">0:00 / 0:00</span>
      </div>`

    this.npFill = this.nowbar.querySelector('#np-fill')
    this.npTime = this.nowbar.querySelector('#np-time')
    this.npToggle = this.nowbar.querySelector('#np-toggle')
    this.npToggle!.addEventListener('click', () => this.onToggle())
    this.nowbar.querySelector('#np-prev')!.addEventListener('click', () => this.onPrev())
    this.nowbar.querySelector('#np-next')!.addEventListener('click', () => this.onNext())

    const seek = this.nowbar.querySelector<HTMLElement>('#np-seek')!
    seek.addEventListener('click', (e) => {
      const rect = seek.getBoundingClientRect()
      this.onSeek(clamp01((e.clientX - rect.left) / rect.width))
    })

    this.setProgress(state.positionMs, state.durationMs)
    this.highlightActiveTrack()
  }

  setProgress(positionMs: number, durationMs: number) {
    const frac = durationMs > 0 ? positionMs / durationMs : 0
    if (this.npFill) this.npFill.style.width = `${clamp01(frac) * 100}%`
    if (this.npTime) this.npTime.textContent = `${fmtMs(positionMs)} / ${fmtMs(durationMs)}`
  }

  private highlightActiveTrack() {
    if (!this.currentAlbum) return
    this.view.querySelectorAll<HTMLElement>('[data-track]').forEach((el) => {
      el.classList.toggle('active', !!this.currentTrackId && el.dataset.track === this.currentTrackId)
    })
  }

  // ---- Toast ------------------------------------------------------------------

  toast(message: string) {
    const el = document.getElementById('toast')!
    el.textContent = message
    el.classList.remove('hidden')
    if (this.toastTimer != null) clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), 4200)
  }
}

// ---- Render helpers -----------------------------------------------------------

function artistCard(a: Artist): string {
  return `
    <button class="album-card" data-artist="${a.id}">
      <span class="card-cover round">${imgOrFallback(a.image, a.name)}</span>
      <span class="card-title">${esc(a.name)}</span>
      <span class="card-sub">ศิลปิน</span>
    </button>`
}

/** A floating, tilt-on-hover 3D album card (used on the artist page). */
function floatCard(a: Album, i: number): string {
  // Stagger the float so the grid doesn't bob in unison.
  const dur = (4.4 + (i % 4) * 0.5).toFixed(2)
  const delay = ((i % 7) * 0.28).toFixed(2)
  return `
    <button class="float-card" data-album="${a.id}" style="--accent:${esc(a.accent)};--dur:${dur}s;--delay:${delay}s">
      <span class="float-card-inner">
        <span class="float-cover">${imgOrFallback(a.cover, a.title, a.accent)}</span>
        <span class="float-glare" aria-hidden="true"></span>
        <span class="float-meta">
          <span class="card-title">${esc(a.title)}</span>
          <span class="card-sub">${a.year ? a.year + ' · ' : ''}${a.totalTracks} เพลง</span>
        </span>
      </span>
      <span class="float-shadow" aria-hidden="true"></span>
    </button>`
}

/** Tilts a float-card's inner toward the pointer for a parallax/3D feel. */
function attachTilt(card: HTMLElement) {
  const inner = card.querySelector<HTMLElement>('.float-card-inner')
  if (!inner) return
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    inner.style.setProperty('--rx', `${(0.5 - py) * 16}deg`)
    inner.style.setProperty('--ry', `${(px - 0.5) * 18}deg`)
    inner.style.setProperty('--gx', `${px * 100}%`)
    inner.style.setProperty('--gy', `${py * 100}%`)
    card.classList.add('tilting')
  })
  card.addEventListener('pointerleave', () => {
    inner.style.setProperty('--rx', '0deg')
    inner.style.setProperty('--ry', '0deg')
    card.classList.remove('tilting')
  })
}

function imgOrFallback(url: string | undefined, alt: string, accent = '#7c5cff'): string {
  // A gradient "frame" is always rendered; the image (if any) sits on top and
  // covers it. If the image 404s, onerror removes it and the gradient shows.
  const img = url
    ? `<img class="cover-img" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()" />`
    : ''
  return `<span class="cover-frame" style="--accent:${esc(accent)}" role="img" aria-label="${esc(alt)}">${img}</span>`
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function fmtMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0:00'
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}
