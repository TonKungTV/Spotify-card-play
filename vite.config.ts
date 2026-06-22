import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    // Spotify requires the redirect URI to use 127.0.0.1 (not "localhost") for http.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    open: true
  },
  build: {
    target: 'es2020'
  }
})
