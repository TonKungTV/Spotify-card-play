import { getAccessToken } from './auth'
import { DEVICE_NAME } from '../config'

export interface PlayerState {
  trackId: string
  title: string
  artist: string
  albumTitle: string
  cover?: string
  durationMs: number
  positionMs: number
  paused: boolean
}

export type PlayerErrorType =
  | 'initialization_error'
  | 'authentication_error'
  | 'account_error'
  | 'playback_error'

/**
 * Thin wrapper around Spotify's Web Playback SDK. Creates an in-browser
 * "device" that plays full tracks (Premium only) and reports playback state.
 *
 * Note: the SDK does NOT expose raw audio (DRM/EME), so the visualizer is
 * driven generatively + synced to playback position rather than the waveform.
 */
export class SpotifyPlayer {
  private player: Spotify.Player | null = null
  deviceId: string | null = null

  onReady: (deviceId: string) => void = () => {}
  onStateChange: (state: PlayerState | null) => void = () => {}
  onError: (type: PlayerErrorType, message: string) => void = () => {}

  async init(): Promise<void> {
    await loadSdkScript()
    await new Promise<void>((resolve, reject) => {
      const player = new window.Spotify.Player({
        name: DEVICE_NAME,
        getOAuthToken: (cb) => {
          void getAccessToken().then(cb)
        },
        volume: 0.8
      })
      this.player = player

      player.addListener('ready', ({ device_id }) => {
        this.deviceId = device_id
        this.onReady(device_id)
        resolve()
      })
      player.addListener('not_ready', () => {
        this.deviceId = null
      })
      player.addListener('player_state_changed', (state) => {
        this.onStateChange(state ? mapState(state) : null)
      })

      const errors: PlayerErrorType[] = [
        'initialization_error',
        'authentication_error',
        'account_error',
        'playback_error'
      ]
      for (const type of errors) {
        player.addListener(type, ({ message }) => {
          this.onError(type, message)
          if (type === 'initialization_error' || type === 'account_error') reject(new Error(message))
        })
      }

      void player.connect()
    })
  }

  togglePlay() {
    void this.player?.togglePlay()
  }
  next() {
    void this.player?.nextTrack()
  }
  previous() {
    void this.player?.previousTrack()
  }
  seek(ms: number) {
    void this.player?.seek(Math.max(0, ms))
  }
}

function mapState(s: Spotify.PlaybackState): PlayerState {
  const t = s.track_window.current_track
  return {
    trackId: t.id ?? '',
    title: t.name,
    artist: t.artists.map((a) => a.name).join(', '),
    albumTitle: t.album.name,
    cover: t.album.images?.[0]?.url,
    durationMs: s.duration,
    positionMs: s.position,
    paused: s.paused
  }
}

let sdkPromise: Promise<void> | null = null
function loadSdkScript(): Promise<void> {
  if (window.Spotify) return Promise.resolve()
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise<void>((resolve) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve()
    const script = document.createElement('script')
    script.src = 'https://sdk.scdn.co/spotify-player.js'
    script.async = true
    document.body.appendChild(script)
  })
  return sdkPromise
}
