import { getAccessToken } from './auth'
import type { Album, Artist, Track } from '../types'

const BASE = 'https://api.spotify.com/v1'

export class SpotifyError extends Error {
  constructor(public status: number, message: string) {
    super(message)
    this.name = 'SpotifyError'
  }
}

/**
 * The user's market (ISO country code). Spotify's catalog endpoints can return
 * misleading 400 "Invalid limit" errors when no valid market is supplied, so we
 * fetch it from /me right after login and attach it to every catalog request.
 */
let market: string | undefined

export function setMarket(code: string | undefined) {
  market = code
}

function marketParam(prefix: '?' | '&'): string {
  return market ? `${prefix}market=${encodeURIComponent(market)}` : ''
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken()
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  // Only send Content-Type when there's actually a JSON body (GETs must not).
  if (init?.body) headers['Content-Type'] = 'application/json'

  const res = await fetch(BASE + path, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } })
  if (res.status === 204) return undefined as T
  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.json())?.error?.message ?? ''
    } catch {
      /* ignore */
    }
    throw new SpotifyError(res.status, `${detail || `HTTP ${res.status}`} (${init?.method ?? 'GET'} ${path.split('?')[0]})`)
  }
  return (await res.json()) as T
}

// ---- Reads ------------------------------------------------------------------

export interface CurrentUser {
  id: string
  displayName: string
  country?: string
  /** "premium" | "free" | "open" — full playback requires "premium". */
  product?: string
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const me = await request<{ id: string; display_name: string; country?: string; product?: string }>('/me')
  return { id: me.id, displayName: me.display_name, country: me.country, product: me.product }
}

export async function searchArtists(query: string): Promise<Artist[]> {
  if (!query.trim()) return []
  // Development-mode apps are capped at limit=10 on /search since Feb 2026
  // (https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
  // Higher values return 400 "Invalid limit".
  const data = await request<SpotifySearch>(
    `/search?type=artist&limit=10&q=${encodeURIComponent(query)}${marketParam('&')}`
  )
  return data.artists.items.map(mapArtist)
}

export async function getArtistAlbums(artistId: string): Promise<Album[]> {
  // Development-mode apps cap `limit` at 10 (Feb 2026), so page through with
  // offset instead of asking for 50 at once.
  const PAGE = 10
  const MAX = 60
  const items: SpotifyAlbum[] = []
  for (let offset = 0; offset < MAX; offset += PAGE) {
    const page = await request<{ items: SpotifyAlbum[]; next: string | null }>(
      `/artists/${artistId}/albums?include_groups=album,single&limit=${PAGE}&offset=${offset}${marketParam('&')}`
    )
    items.push(...page.items)
    if (!page.next || page.items.length < PAGE) break
  }
  // Spotify returns per-market duplicates; keep one per title.
  const seen = new Set<string>()
  const out: Album[] = []
  for (const a of items) {
    const key = a.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(mapAlbumSummary(a))
  }
  return out
}

export async function getAlbum(albumId: string): Promise<Album> {
  const a = await request<SpotifyAlbum>(`/albums/${albumId}${marketParam('?')}`)
  const album = mapAlbumSummary(a)
  const tracks = (a.tracks?.items ?? []).map(mapTrack)

  // Dev mode caps the inline track list (10); page through for the rest.
  if (a.tracks?.next) {
    const PAGE = 10
    const total = a.tracks.total ?? album.totalTracks
    for (let offset = tracks.length; offset < total; offset += PAGE) {
      const page = await request<{ items: SpotifyTrack[]; next: string | null }>(
        `/albums/${albumId}/tracks?limit=${PAGE}&offset=${offset}${marketParam('&')}`
      )
      tracks.push(...page.items.map(mapTrack))
      if (!page.next || page.items.length < PAGE) break
    }
  }

  album.tracks = tracks
  return album
}

// ---- Playback control (Web API) ---------------------------------------------

/** Start playing an album from a given track index on our SDK device. */
export async function playAlbum(deviceId: string, albumUri: string, offsetIndex = 0): Promise<void> {
  await request(`/me/player/play?device_id=${deviceId}`, {
    method: 'PUT',
    body: JSON.stringify({ context_uri: albumUri, offset: { position: offsetIndex } })
  })
}

/** Move Spotify playback to our in-browser device (without auto-playing). */
export async function transferPlayback(deviceId: string): Promise<void> {
  await request('/me/player', {
    method: 'PUT',
    body: JSON.stringify({ device_ids: [deviceId], play: false })
  })
}

// ---- Mappers ----------------------------------------------------------------

function mapArtist(a: SpotifyArtist): Artist {
  return { id: a.id, name: a.name, image: a.images?.[0]?.url, followers: a.followers?.total }
}

function mapAlbumSummary(a: SpotifyAlbum): Album {
  return {
    id: a.id,
    title: a.name,
    artist: a.artists?.map((x) => x.name).join(', ') ?? '',
    year: a.release_date ? Number(a.release_date.slice(0, 4)) : undefined,
    cover: a.images?.[0]?.url,
    accent: hueAccent(a.id),
    uri: a.uri,
    totalTracks: a.total_tracks ?? a.tracks?.items.length ?? 0,
    tracks: []
  }
}

function mapTrack(t: SpotifyTrack): Track {
  return { id: t.id, title: t.name, uri: t.uri, durationMs: t.duration_ms, trackNumber: t.track_number }
}

/** Deterministic, pleasant accent color from an id (Spotify gives no color). */
function hueAccent(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  const hue = hash % 360
  return `hsl(${hue}, 80%, 64%)`
}

// ---- Minimal Spotify response shapes ----------------------------------------

interface SpotifyImage {
  url: string
  width: number
  height: number
}
interface SpotifyArtist {
  id: string
  name: string
  images?: SpotifyImage[]
  followers?: { total: number }
}
interface SpotifyTrack {
  id: string
  name: string
  uri: string
  duration_ms: number
  track_number: number
}
interface SpotifyAlbum {
  id: string
  name: string
  uri: string
  release_date?: string
  total_tracks?: number
  images?: SpotifyImage[]
  artists?: { name: string }[]
  tracks?: { items: SpotifyTrack[]; total?: number; next?: string | null }
}
interface SpotifySearch {
  artists: { items: SpotifyArtist[] }
}
