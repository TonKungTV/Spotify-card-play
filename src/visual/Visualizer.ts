import * as THREE from 'three'
import type { Album, AudioBands } from '../types'

/**
 * Three.js scene: a floating album cover above a circular spectrum of bars,
 * wrapped in a drifting particle field. Everything reacts to live audio bands.
 */
export class Visualizer {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly clock = new THREE.Clock()
  private readonly texLoader = new THREE.TextureLoader()

  private readonly cover: THREE.Mesh
  private readonly coverMat: THREE.MeshBasicMaterial
  private readonly bars: THREE.InstancedMesh
  private readonly particles: THREE.Points
  private readonly dummy = new THREE.Object3D()

  private readonly barCount = 72
  private accent = new THREE.Color('#7c5cff')

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100)
    this.camera.position.set(0, 0.6, 9)
    this.camera.lookAt(0, 0, 0)

    // --- Album cover (a plane facing the camera) ---
    this.coverMat = new THREE.MeshBasicMaterial({ color: 0x20202e, transparent: true })
    this.cover = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), this.coverMat)
    this.scene.add(this.cover)

    // --- Circular spectrum of bars (InstancedMesh for performance) ---
    const barGeo = new THREE.BoxGeometry(0.13, 1, 0.13)
    barGeo.translate(0, 0.5, 0) // pivot at the base so scaling Y grows upward
    this.bars = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: this.accent }), this.barCount)
    this.bars.position.y = -2.4
    this.scene.add(this.bars)

    // --- Drifting particle field ---
    this.particles = this.buildParticles(1400)
    this.scene.add(this.particles)

    window.addEventListener('resize', () => this.resize())
    this.resize()
  }

  private buildParticles(count: number): THREE.Points {
    const pos = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 6 + Math.random() * 11
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      pos[i * 3 + 2] = r * Math.cos(phi) - 4
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({
      color: this.accent,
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

  /** Theme the scene for an album (accent + cover). Pass null for an idle/home state. */
  setAlbum(album: Album | null) {
    if (!album) {
      this.coverMat.map = null
      this.coverMat.color.set(0x20202e)
      this.coverMat.needsUpdate = true
      return
    }

    this.accent = new THREE.Color(album.accent || '#7c5cff')
    ;(this.bars.material as THREE.MeshBasicMaterial).color.copy(this.accent)
    ;(this.particles.material as THREE.PointsMaterial).color
      .copy(this.accent)
      .lerp(new THREE.Color('#ffffff'), 0.3)

    const useFallback = () => {
      // No/failed cover -> generate a gradient placeholder so the scene still looks intentional.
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

  /** Call every frame. `freq` is byte frequency data (0..255), `bands` are normalized 0..1. */
  update(bands: AudioBands, freq: Uint8Array) {
    const t = this.clock.getElapsedTime()

    // Cover: gentle float + a bass "punch"
    this.cover.scale.setScalar(1 + bands.bass * 0.16)
    this.cover.rotation.y = Math.sin(t * 0.3) * 0.22
    this.cover.rotation.x = Math.sin(t * 0.21) * 0.07
    this.cover.position.y = Math.sin(t * 0.6) * 0.12

    // Bars around a ring, height from frequency bins
    const radius = 3.1
    const usableBins = Math.min(freq.length, 168)
    for (let i = 0; i < this.barCount; i++) {
      const bin = ((i / this.barCount) * usableBins + 2) | 0
      const v = (freq[bin] || 0) / 255
      const ang = (i / this.barCount) * Math.PI * 2
      this.dummy.position.set(Math.cos(ang) * radius, 0, Math.sin(ang) * radius)
      this.dummy.scale.set(1, 0.18 + v * 4.4, 1)
      this.dummy.rotation.set(0, -ang, 0)
      this.dummy.updateMatrix()
      this.bars.setMatrixAt(i, this.dummy.matrix)
    }
    this.bars.instanceMatrix.needsUpdate = true
    this.bars.rotation.y = t * 0.06

    // Particles: pulse with overall level + sparkle on treble
    const pm = this.particles.material as THREE.PointsMaterial
    pm.size = 0.04 + bands.level * 0.13
    pm.opacity = 0.4 + bands.treble * 0.5
    this.particles.rotation.y = t * 0.02
    this.particles.scale.setScalar(1 + bands.bass * 0.07)

    this.renderer.render(this.scene, this.camera)
  }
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
