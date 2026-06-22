import { CLIENT_ID, REDIRECT_URI, SCOPES } from '../config'

/**
 * Authorization Code flow with PKCE — the recommended OAuth flow for
 * browser-only apps. No client secret required, so it's safe in the frontend.
 * Tokens are kept in localStorage and refreshed automatically.
 */

const KEY = {
  verifier: 'sp_verifier',
  access: 'sp_access_token',
  refresh: 'sp_refresh_token',
  expires: 'sp_expires_at'
}

const AUTH_URL = 'https://accounts.spotify.com/authorize'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'

function base64url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function randomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
}

export function isLoggedIn(): boolean {
  return !!localStorage.getItem(KEY.access)
}

/** Redirects the browser to Spotify's consent screen. */
export async function login(): Promise<void> {
  const verifier = randomString(64)
  localStorage.setItem(KEY.verifier, verifier)
  const challenge = base64url(await sha256(verifier))

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    code_challenge_method: 'S256',
    code_challenge: challenge
  })
  window.location.href = `${AUTH_URL}?${params.toString()}`
}

/** If we came back from Spotify with ?code=..., exchange it for tokens. Returns true if handled. */
export async function handleRedirectCallback(): Promise<boolean> {
  const params = new URLSearchParams(window.location.search)
  if (params.get('error')) {
    cleanUrl()
    throw new Error(`Spotify auth error: ${params.get('error')}`)
  }
  const code = params.get('code')
  if (!code) return false

  const verifier = localStorage.getItem(KEY.verifier)
  if (!verifier) return false

  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier
  })
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  })
  if (!res.ok) {
    cleanUrl()
    throw new Error(`Token exchange failed: ${res.status}`)
  }
  storeTokens(await res.json())
  localStorage.removeItem(KEY.verifier)
  cleanUrl()
  return true
}

function cleanUrl() {
  window.history.replaceState({}, document.title, window.location.pathname)
}

interface TokenResponse {
  access_token: string
  refresh_token?: string
  expires_in: number
}

function storeTokens(data: TokenResponse) {
  localStorage.setItem(KEY.access, data.access_token)
  if (data.refresh_token) localStorage.setItem(KEY.refresh, data.refresh_token)
  localStorage.setItem(KEY.expires, String(Date.now() + data.expires_in * 1000))
}

/** Returns a valid access token, refreshing it first if it's about to expire. */
export async function getAccessToken(): Promise<string> {
  const token = localStorage.getItem(KEY.access)
  const expiresAt = Number(localStorage.getItem(KEY.expires) || 0)
  if (token && Date.now() < expiresAt - 30_000) return token
  return refreshToken()
}

async function refreshToken(): Promise<string> {
  const refresh = localStorage.getItem(KEY.refresh)
  if (!refresh) {
    logout()
    throw new Error('No refresh token — please log in again.')
  }
  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    grant_type: 'refresh_token',
    refresh_token: refresh
  })
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  })
  if (!res.ok) {
    logout()
    throw new Error('Token refresh failed — please log in again.')
  }
  storeTokens(await res.json())
  return localStorage.getItem(KEY.access)!
}

export function logout() {
  Object.values(KEY).forEach((k) => localStorage.removeItem(k))
}
