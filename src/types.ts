export interface Artist {
  id: string
  name: string
  image?: string
  followers?: number
}

export interface Track {
  id: string
  title: string
  uri: string
  durationMs: number
  trackNumber: number
}

export interface Album {
  id: string
  title: string
  artist: string
  year?: number
  /** Cover image URL from Spotify (may be undefined). */
  cover?: string
  /** Theme color derived from the album id (Spotify doesn't provide one). */
  accent: string
  /** Spotify URI, e.g. "spotify:album:...". Used to start playback. */
  uri: string
  totalTracks: number
  tracks: Track[]
}

/** Normalized 0..1 energy bands used to drive the visualizer. */
export interface AudioBands {
  bass: number
  mid: number
  treble: number
  level: number
}
