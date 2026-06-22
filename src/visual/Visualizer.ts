import * as THREE from 'three'
import type { Album, AudioBands } from '../types'

/**
 * Three.js scene: a floating album cover with a glow halo, a ground ring of
 * color-reactive spectrum bars, an oscilloscope "waveform" ring facing the
 * camera, and a drifting particle field. Everything reacts to the (generated)
 * audio bands / spectrum / waveform.
 *
 * Kept deliberately cheap (no post-processing, capped pixel ratio) for smooth
 * playback on lower-end machines — the glow comes from additive sprites/colors.
 */
export class Visualizer {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly clock = new THREE.Clock()
  private readonly texLoader = new THREE.TextureLoader()

  private readonly cover: THREE.Mesh
  private readonly coverMat: THREE.MeshBasicMaterial
  private readonly glow: THREE.Sprite
  private readonly bars: THREE.InstancedMesh
  private readonly waveLine: THREE.LineLoop
  private readonly particles: THREE.Points
  private readonly dummy = new THREE.Object3D()
  private readonly tmpColor = new THREE.Color()

  private readonly barCount = 96
  private readonly waveCount = 128
  private accent = new THREE.Color('#7c5cff')
  private accentBright = new THREE.Color('#b9a6ff')

  private readonly pointer = new THREE.Vector2(0, 0)
  private readonly camTarget = new THREE.Vector3(0, 0.6, 9)

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))

    this.scene.background = this.makeBackground('#7c5cff')

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100)
    this.camera.position.copy(this.camTarget)

    // --- Glow halo behind the cover (additive sprite) ---
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: this.accent,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    )
    this.glow.scale.setScalar(7)
    this.glow.position.z = -0.5
    this.scene.add(this.glow)

    // --- Album cover ---
    this.coverMat = new THREE.MeshBasicMaterial({ color: 0x20202e, transparent: true })
    this.cover = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), this.coverMat)
    this.scene.add(this.cover)

    // --- Ground ring of spectrum bars (per-instance color) ---
    const barGeo = new THREE.BoxGeometry(0.12, 1, 0.12)
    barGeo.translate(0, 0.5, 0) // pivot at base
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
    this.bars = new THREE.InstancedMesh(barGeo, barMat, this.barCount)
    this.bars.position.y = -2.4
    this.bars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.barCount * 3), 3)
    this.scene.add(this.bars)

    // --- Oscilloscope ring facing the camera ---
    const wavePos = new Float32Array(this.waveCount * 3)
    const waveGeo = new THREE.BufferGeometry()
    waveGeo.setAttribute('position', new THREE.BufferAttribute(wavePos, 3))
    this.waveLine = new THREE.LineLoop(
      waveGeo,
      new THREE.LineBasicMaterial({ color: this.accentBright, transparent: true, opacity: 0.9, toneMapped: false })
    )
    this.scene.add(this.waveLine)

    // --- Particle field ---
    this.particles = this.buildParticles(800)
    this.scene.add(this.particles)

    window.addEventListener('resize', () => this.resize())
    window.addEventListener('pointermove', (e) => {
      this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
    })
    this.resize()
  }

  private buildParticles(count: number): THREE.Points {
    const pos = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 6 + Math.random() * 12
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      pos[i * 3 + 2] = r * Math.cos(phi) - 4
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({
      color: this.accentBright,
      size: 0.05,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
    return new THREE.Points(geo, mat)
  }

  resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** Theme the scene for an album (accent + cover + background). Pass null for idle. */
  setAlbum(album: Album | null) {
    const accentHex = album?.accent || '#7c5cff'
    this.accent.set(accentHex)
    this.accentBright.copy(this.accent).lerp(new THREE.Color('#ffffff'), 0.35)
    ;(this.glow.material as THREE.SpriteMaterial).color.copy(this.accent)
    ;(this.waveLine.material as THREE.LineBasicMaterial).color.copy(this.accentBright)
    ;(this.particles.material as THREE.PointsMaterial).color.copy(this.accentBright)
    this.scene.background = this.makeBackground(accentHex)

    if (!album) {
      this.coverMat.map = null
      this.coverMat.color.set(0x20202e)
      this.coverMat.needsUpdate = true
      return
    }

    const useFallback = () => {
      this.coverMat.map = this.makeFallbackCover(album)
      this.coverMat.color.set(0xffffff)
      this.coverMat.needsUpdate = true
    }
    if (!album.cover) {
      useFallback()
      return
    }
    this.texLoader.setCrossOrigin('anonymous')
    this.texLoader.load(
      album.cover,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace
        this.coverMat.map = tex
        this.coverMat.color.set(0xffffff)
        this.coverMat.needsUpdate = true
      },
      undefined,
      useFallback
    )
  }

  /** Call every frame. freq: 0..255 spectrum, wave: ~[-1,1] samples, bands: 0..1. */
  update(bands: AudioBands, freq: Uint8Array, wave: Float32Array) {
    const t = this.clock.getElapsedTime()

    // Camera parallax (eases toward a pointer-offset target)
    this.camTarget.set(this.pointer.x * 1.1, 0.6 - this.pointer.y * 0.6, 9)
    this.camera.position.lerp(this.camTarget, 0.04)
    this.camera.lookAt(0, 0, 0)

    // Cover: float + bass punch
    this.cover.scale.setScalar(1 + bands.bass * 0.16)
    this.cover.rotation.y = Math.sin(t * 0.3) * 0.2
    this.cover.rotation.x = Math.sin(t * 0.21) * 0.06
    this.cover.position.y = Math.sin(t * 0.6) * 0.12

    // Glow halo pulses with level
    this.glow.scale.setScalar(6.2 + bands.level * 3.2 + bands.bass * 1.2)
    ;(this.glow.material as THREE.SpriteMaterial).opacity = 0.35 + bands.level * 0.5
    this.glow.position.y = this.cover.position.y

    // Spectrum bars: height + brightness from each bin
    const usable = Math.min(freq.length, this.barCount)
    const radius = 3.1
    for (let i = 0; i < this.barCount; i++) {
      const v = (freq[i % usable] || 0) / 255
      const ang = (i / this.barCount) * Math.PI * 2
      this.dummy.position.set(Math.cos(ang) * radius, 0, Math.sin(ang) * radius)
      this.dummy.scale.set(1, 0.12 + v * 4.6, 1)
      this.dummy.rotation.set(0, -ang, 0)
      this.dummy.updateMatrix()
      this.bars.setMatrixAt(i, this.dummy.matrix)
      this.tmpColor.copy(this.accent).multiplyScalar(0.35 + v * 2.2)
      this.bars.setColorAt(i, this.tmpColor)
    }
    this.bars.instanceMatrix.needsUpdate = true
    if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true
    this.bars.rotation.y = t * 0.06

    // Oscilloscope ring: radius displaced by waveform samples
    const wpos = this.waveLine.geometry.getAttribute('position') as THREE.BufferAttribute
    const baseR = 2.05
    for (let i = 0; i < this.waveCount; i++) {
      const ang = (i / this.waveCount) * Math.PI * 2
      const r = baseR + (wave[i % wave.length] || 0) * 0.85
      wpos.setXYZ(i, Math.cos(ang) * r, Math.sin(ang) * r, 0.1)
    }
    wpos.needsUpdate = true
    this.waveLine.rotation.z = -t * 0.08
    ;(this.waveLine.material as THREE.LineBasicMaterial).opacity = 0.5 + bands.treble * 0.5

    // Particles
    const pm = this.particles.material as THREE.PointsMaterial
    pm.size = 0.04 + bands.level * 0.13
    pm.opacity = 0.4 + bands.treble * 0.5
    this.particles.rotation.y = t * 0.02
    this.particles.scale.setScalar(1 + bands.bass * 0.07)

    this.renderer.render(this.scene, this.camera)
  }

  // ---- Texture helpers --------------------------------------------------------

  private makeBackground(accentHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = 16
    c.height = 256
    const ctx = c.getContext('2d')!
    const accent = new THREE.Color(accentHex)
    const top = accent.clone().lerp(new THREE.Color('#05050b'), 0.72)
    const grad = ctx.createLinearGradient(0, 0, 0, 256)
    grad.addColorStop(0, `#${top.getHexString()}`)
    grad.addColorStop(0.55, '#08070f')
    grad.addColorStop(1, '#05050b')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 16, 256)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  private makeFallbackCover(album: Album): THREE.Texture {
    const size = 512
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')!
    const grad = ctx.createLinearGradient(0, 0, size, size)
    grad.addColorStop(0, album.accent || '#7c5cff')
    grad.addColorStop(1, '#0a0a14')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(255,255,255,0.94)'
    ctx.font = '600 46px "Space Grotesk", system-ui, sans-serif'
    wrapText(ctx, album.title, size / 2, 250, 440, 54)
    ctx.font = '400 26px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.fillText(album.artist, size / 2, 360)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
}

function makeGlowTexture(): THREE.Texture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,0.9)')
  grad.addColorStop(0.25, 'rgba(255,255,255,0.35)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(c)
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ')
  let line = ''
  const lines: string[] = []
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  const startY = y - ((lines.length - 1) * lineHeight) / 2
  lines.forEach((l, i) => ctx.fillText(l, x, startY + i * lineHeight))
}
