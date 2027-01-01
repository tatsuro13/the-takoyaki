import * as T from 'three/webgpu'
import { geometry, grain, mesh, metal, place, TAU, vec } from './geometry'

// Cross sections in the handle's coordinate system. +Z runs up the shaft
// towards the cook. Mirror the whole grip, keeping the origin at the tip.
type Section = [x: number, y: number, z: number, width: number, depth?: number]
function loft(parent: T.Group, material: T.MeshStandardMaterial, path: Section[], knuckle = false) {
  const line = new T.CatmullRomCurve3(path.map(([x, y, z]) => vec(x, y, z)))
  const tangent = vec(),
    across = vec(),
    normal = vec(),
    center = vec()
  const count = path.length - 1
  let width = 0,
    height = 0
  const shape = geometry(20, count * 4, (u, t, i) => {
    if (!i) {
      const j = Math.min(count - 1, Math.floor(t * count)),
        a = path[j],
        b = path[j + 1]
      const q = t * count - j
      const mix = q * q * (3 - 2 * q)
      width = T.MathUtils.lerp(a[3], b[3], mix)
      height = T.MathUtils.lerp(a[4] ?? a[3], b[4] ?? b[3], mix)
      line.getPoint(t, center)
      line.getTangent(t, tangent)
      if (t === 0) across.copy(knuckle ? vec(0, 0, 1) : vec(1, 0, 0))
      normal.crossVectors(tangent, across).normalize()
      across.crossVectors(normal, tangent)
    }
    const r = width * Math.cos(TAU * u),
      s = height * Math.sin(TAU * u)
    return [
      center.x + across.x * r + normal.x * s,
      center.y + across.y * r + normal.y * s,
      center.z + across.z * r + normal.z * s,
      u,
      t,
    ]
  })
  mesh(parent, shape, material)
}

export function glove(handle: T.Group) {
  const grip = place(handle, new T.Group(), 0, 0, 1.32)
  grip.scale.setScalar(0.84)
  grip.rotation.z = 0.14
  const texture = grain()
  const nitrile = metal('#262d38', 0.46, 0.03, texture)
  nitrile.bumpScale = 0.004
  const twill = metal('#182b40', 0.79, 0, texture)
  twill.bumpScale = 0.036
  const cuff = metal('#324359', 0.68, 0, texture)
  loft(grip, nitrile, [
    [0.45, 0.06, 3.86, 0.015],
    [0.47, 0.04, 4.03, 0.29, 0.35],
    [0.51, 0.01, 4.35, 0.47, 0.59],
    [0.56, -0.04, 4.86, 0.55, 0.71],
    [0.57, -0.1, 5.32, 0.59, 0.72],
    [0.52, -0.15, 5.79, 0.65, 0.65],
    [0.48, -0.21, 6.28, 0.61, 0.56],
    [0.47, -0.25, 6.6, 0.595, 0.53],
    [0.48, -0.23, 6.78, 0.625, 0.56],
    [0.51, -0.23, 7.32, 0.61, 0.52],
  ])
  // The outer knuckles fan out, then each fingertip curls under the wood.
  for (let i = 0; i < 4; i++) {
    const z = 4.06 + i * 0.431,
      w = [0.23, 0.24, 0.219, 0.183][i],
      h = [1, 1, 0.95, 0.83][i]
    loft(
      grip,
      nitrile,
      [
        [0.72, 0.06, z + 0.4, w * 1.27, 0.32],
        [0.6, 0.32 * h, z + 0.17, w * 1.16, 0.293],
        [0.42, 0.385 * h, z, w * 1.05, 0.261],
        [0.14, 0.38 * h, z - 0.045, w, 0.214],
        [-0.132, 0.331 * h, z - 0.034, w * 1.04, 0.229],
        [-0.31, 0.146 * h, z + 0.018, w * 0.935, 0.198],
        [-0.33, -0.096 * h, z + 0.06, w, 0.196],
        [-0.238, -0.28 * h, z + 0.1, w * 0.89, 0.18],
        [-0.085, -0.357 * h, z + 0.14, w * 0.87, 0.15],
        [0.061, -0.36 * h, z + 0.16, 0.118, 0.115],
        [0.116, -0.35 * h, z + 0.16, 0.006],
      ],
      true
    )
  }
  // Thumb opposes the index finger, flattening against the grip.
  loft(grip, nitrile, [
    [0.53, 0.06, 6.17, 0.225],
    [0.317, 0.166, 5.85, 0.474, 0.446],
    [0.111, 0.246, 5.45, 0.459, 0.412],
    [-0.132, 0.304, 5.04, 0.372, 0.356],
    [-0.284, 0.355, 4.81, 0.306, 0.302],
    [-0.397, 0.404, 4.55, 0.267, 0.256],
    [-0.436, 0.438, 4.32, 0.258, 0.237],
    [-0.363, 0.461, 4.08, 0.231, 0.199],
    [-0.306, 0.454, 3.978, 0.168, 0.134],
    [-0.231, 0.448, 3.9, 0.008],
  ])
  // A folded glove edge inside the sleeve keeps the wrist continuous.
  loft(grip, nitrile, [
    [0.475, -0.246, 6.47, 0.588, 0.516],
    [0.48, -0.24, 6.53, 0.638, 0.573],
    [0.48, -0.23, 6.59, 0.613, 0.54],
    [0.48, -0.23, 6.69, 0.672, 0.592],
    [0.48, -0.23, 6.77, 0.607, 0.527],
  ])
  loft(grip, cuff, [
    [0.49, -0.234, 6.83, 0.59, 0.515],
    [0.49, -0.232, 6.886, 0.718, 0.651],
    [0.488, -0.232, 6.98, 0.744, 0.66],
    [0.455, -0.239, 7.36, 0.748, 0.69],
  ])
  loft(grip, metal('#bdb193', 0.76, 0), [
    [0.489, -0.232, 6.99, 0.748, 0.666],
    [0.488, -0.234, 7.035, 0.752, 0.67],
  ])
  loft(grip, twill, [
    [0.47, -0.236, 7.12, 0.712, 0.624],
    [0.46, -0.24, 7.18, 0.805, 0.744],
    [0.45, -0.24, 7.38, 0.88, 0.79],
    [0.41, -0.256, 7.52, 0.853, 0.777],
    [0.34, -0.27, 7.85, 0.931, 0.82],
    [0.144, -0.417, 8.6, 0.969, 0.906],
    [0.06, -0.46, 8.75, 0.928, 0.88],
    [0.022, -0.457, 8.96, 1.016, 0.943],
    [-0.61, -0.83, 11.8, 1.14, 1.034],
    [-2.9, -2.3, 23, 1.27, 1.15],
    [-4.9, -3.45, 44, 1.38, 1.26],
  ])
}
