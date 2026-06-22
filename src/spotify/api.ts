import { getAccessToken } from './auth'
import type { Album, Artist, Track } from '../types'

const BASE = 'https://api.spotify.com/v1'

export class SpotifyError extends Error {
  constructor(public status: number, message: string) {
    super(message)
    this.name = 'SpotifyError'
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken()
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    }
  })
  if (res.status === 204) return undefined as T
  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.json())?.error?.message ?? ''
    } catch {
      /* ignore */
    }
    throw new SpotifyError(res.status, detail || `HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

// ---- Reads ------------------------------------------------------------------

export async function searchArtists(query: string): Promise<Artist[]> {
  if (!query.trim()) return []
  const data = await request<SpotifySearch>(`/search?type=artist&limit=16&q=${encodeURIComponent(query)}`)
  return data.artists.items.map(mapArtist)
}

export async function getArtistAlbums(artistId: string): Promise<Album[]> {
  const data = await request<{ items: SpotifyAlbum[] }>(
    `/artists/${artistId}/albums?include_groups=album,single&limit=50`
  )
  // Spotify returns per-market duplicates; keep one per title.
  const seen = new Set<string>()
  const out: Album[] = []
  for (const a of data.items) {
    const key = a.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(mapAlbumSummary(a))
  }
  return out
}

export async function getAlbum(albumId: string): Promise<Album> {
  const a = await request<SpotifyAlbum>(`/albums/${albumId}`)
  const album = mapAlbumSummary(a)
  album.tracks = (a.tracks?.items ?? []).map(mapTrack)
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
  tracks?: { items: SpotifyTrack[] }
}
interface SpotifySearch {
  artists: { items: SpotifyArtist[] }
}
