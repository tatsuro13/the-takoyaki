import * as T from 'three/webgpu'
import { geometry, random, surface } from './geometry'

// Long fibres split at different lengths. Leave fine gaps at the torn ends
// and vary transmission across the grain of a single shaving.
const fibres = surface(256, 96, (c) => {
  const rnd = random(331)
  const tones = ['#fff4db', '#ffdfb8', '#da976b', '#c48658', '#f9b88d', '#ffe6c6']
  for (let j = 0; j < 96; j++) {
    const a = j / 96
    c.strokeStyle = tones[Math.floor(rnd() * tones.length)]
    c.globalAlpha = 0.55 + 0.45 * rnd()
    c.lineWidth = 1.1 + rnd() * 3.7
    const left = 4 + 14 * rnd() + 27 * Math.sin(a * 13) ** 2
    const right = 250 - 37 * rnd() ** 3 - 24 * Math.cos(a * 8) ** 2
    c.beginPath()
    c.moveTo(left, j)
    c.bezierCurveTo(80, j + 4, 152, j - 5, right, j + 2)
    c.stroke()
  }
})
fibres.wrapS = fibres.wrapT = T.ClampToEdgeWrapping
const bonito = new T.MeshStandardMaterial({
  color: '#ffdfc8',
  map: fibres,
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.74,
  transparent: true,
  opacity: 0.91,
  depthWrite: false,
  forceSinglePass: true,
})
const aonori = new T.MeshStandardMaterial({
  color: '#476616',
  vertexColors: true,
  roughness: 0.87,
  side: T.DoubleSide,
})

// Twist the cross section along the grain. The middle touches the sauce
// while the two tips curl upward and catch the light at different angles.
const shaving = geometry(26, 4, (u, v) => {
  const t = 2 * u - 1
  const fold = 0.88 * Math.sin(u * 11) + 0.6 * t
  const w = (v - 0.5) * (0.022 + 0.089 * Math.sin(u * Math.PI) ** 0.57)
  const ripple = Math.sin(u * 31 + v * 1.82)
  return [
    t * (0.26 - 0.096 * t ** 4) + 0.016 * Math.cos(5 * v + 2 * u),
    t * t * (0.106 + 0.03 * t) + w * Math.sin(fold) + 0.017 * ripple + 0.027 * Math.sin(12 * u),
    w * Math.cos(fold) + 0.024 * Math.sin(10 * u) + 0.004 * Math.cos(u * 47 + v * 9),
    u,
    v,
    0.86 + 0.21 * ripple + 0.18 * t * t,
  ]
})
const leaf = geometry(4, 2, (u, v) => [
  (u - 0.5) * 2.78 + 0.17 * Math.sin(8 * v + 12 * u),
  0.3 * Math.sin(4 * u + 3 * v) + (u - 0.5) ** 2,
  (v - 0.5) * (1.04 + 0.42 * Math.sin(15 * u)) + 0.24 * Math.cos(u * 6 + v * 2),
  u,
  v,
  0.92 + 0.31 * Math.sin(u * 16 + 5 * v),
])

export const seasonings = {
  bonito: { geometry: shaving, material: bonito },
  aonori: { geometry: leaf, material: aonori },
}
