import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const TAU = Math.PI * 2
export { holeX, holeZ, pitch } from './iron'
export const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function surface(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, color = true) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new T.CanvasTexture(c)
  if (color) t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}

export function environment() {
  const t = surface(1024, 512, (c) => {
    const b = c.createLinearGradient(0, 0, 0, 512)
    for (const [i, color] of ['#fff7e5', '#929393', '#45403c', '#221b18', '#171717'].entries())
      b.addColorStop(0.25 * i, color)
    c.fillStyle = b
    c.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 25; i++) {
      c.fillStyle = ['#19120b', '#f9b958', '#55514c', '#090c0e', '#b3c0c6'][i % 5]
      c.fillRect(i * 43, 162 + (i % 3) * 24, 15 + (i % 4) * 5, 129)
    }
    c.fillStyle = '#fff'
    c.fillRect(93, 55, 374, 114)
    c.fillRect(850, 110, 154, 65)
    c.fillRect(530, 195, 275, 14)
    c.fillRect(24, 195, 75, 75)
    c.fillStyle = '#ffe2aa'
    c.fillRect(615, 51, 49, 155)
  })
  t.mapping = T.EquirectangularReflectionMapping
  return t
}
export function grain(wood = false) {
  const rnd = random(458)
  return surface(
    768,
    768,
    (c) => {
      const data = c.createImageData(768, 768)
      for (let y = 0; y < 768; y++)
        for (let x = 0; x < 768; x++) {
          const i = (x + y * 768) * 4
          const streak = wood
            ? Math.sin(y * 0.6 + 3 * Math.sin(y * 0.034) + Math.sin(x * 0.018) + 0.005 * x) * 20
            : Math.sin(0.02 * x + Math.sin(y * 0.21)) * 4
          const v = wood ? 214 + rnd() * 25 + streak : 130 + (rnd() - 0.5) * 127 + (rnd() - 0.5) * 49 + streak
          data.data.set([v, v, v, 255], i)
        }
      c.putImageData(data, 0, 0)
      for (let j = 0; j < 1400; j++) {
        c.strokeStyle = rnd() > 0.5 ? '#ffffff38' : '#130e0926'
        c.lineWidth = rnd() + 0.15
        const x = rnd() * 768,
          y = rnd() * 768
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + 50 + rnd() * 160, y + (rnd() - 0.5) * (wood ? 5 : 158))
        c.stroke()
      }
    },
    false
  )
}

export const metal = (color: string, roughness = 0.35, metalness = 0.8, tex?: T.Texture) =>
  new T.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    ...(tex ? { bumpMap: tex, bumpScale: 0.03 } : {}),
  })
export function place<TObj extends T.Object3D>(group: T.Object3D, obj: TObj, x = 0, y = 0, z = 0) {
  group.add(obj)
  obj.position.set(x, y, z)
  return obj
}
export function mesh<G extends T.BufferGeometry, M extends T.Material>(
  g: T.Object3D,
  geom: G,
  m: M,
  x = 0,
  y = 0,
  z = 0
) {
  return place(g, new T.Mesh(geom, m), x, y, z)
}
export function box(
  g: T.Object3D,
  m: T.Material,
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  r = 0.04
) {
  return mesh(g, new RoundedBoxGeometry(w, h, d, 2, r), m, x, y, z)
}
export function cylinder(
  g: T.Object3D,
  m: T.Material,
  r: number,
  rBottom: number,
  h: number,
  x = 0,
  y = 0,
  z = 0
) {
  return mesh(g, new T.CylinderGeometry(r, rBottom, h, 48), m, x, y, z)
}
export function ring(g: T.Object3D, m: T.Material, r: number, thickness: number, x = 0, y = 0, z = 0) {
  const o = mesh(g, new T.TorusGeometry(r, thickness, 7, 80), m, x, y, z)
  o.rotation.x = -Math.PI / 2
  return o
}
export function rod(g: T.Object3D, m: T.Material, from: T.Vector3, to: T.Vector3, r: number, upper = r) {
  const o = cylinder(g, m, upper, r, from.distanceTo(to))
  o.position.lerpVectors(from, to, 0.5)
  o.quaternion.setFromUnitVectors(vec(0, 1, 0), to.clone().sub(from).normalize())
  return o
}
export function geometry(
  nx: number,
  ny: number,
  fn: (u: number, v: number, i: number, j: number) => number[]
) {
  const points: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    colors: number[] = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx,
        v = j / ny,
        [x, y, z, s = u, t = v, k = 1] = fn(u, v, i, j)
      points.push(x, y, z)
      uv.push(s, t)
      colors.push(k, k, k)
      if (i < nx && j < ny) {
        const a = j * (nx + 1) + i,
          b = a + nx + 1
        indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  const geom = new T.BufferGeometry()
  geom.setIndex(indices)
  geom.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geom.computeVertexNormals()
  return geom
}
export function softShadow(g: T.Object3D, w: number, h: number, y: number, round = false, alpha = 0.83) {
  const tex = surface(256, 256, (c) => {
    // Stack concentric contours for a soft penumbra, including on browsers
    // with no CanvasRenderingContext2D.filter support.
    c.fillStyle = 'rgba(0,0,0,.083)'
    for (let n = 0; n < 42; n++) {
      const inset = 2 + Math.sqrt(n / 42) * 30
      c.beginPath()
      c.roundRect(inset, inset, 256 - 2 * inset, 256 - 2 * inset, round ? 127 - inset : 13)
      c.fill()
    }
  })
  const m = new T.MeshBasicMaterial({ map: tex, opacity: alpha, transparent: true, depthWrite: false })
  const s = mesh(g, new T.PlaneGeometry(w * 1.22, h * 1.22), m, 0, y, 0.06)
  s.rotation.x = -Math.PI / 2
  return s
}
// Combine the many tiny particles sharing one finish into one draw call.
export function scatter(
  g: T.Object3D,
  geo: T.BufferGeometry,
  mat: T.Material,
  n: number,
  fn: (o: T.Object3D, i: number) => void
) {
  const m = new T.InstancedMesh(geo, mat, n),
    o = new T.Object3D()
  for (let i = 0; i < n; i++) {
    o.position.set(0, 0, 0)
    o.rotation.set(0, 0, 0)
    o.scale.setScalar(1)
    fn(o, i)
    o.updateMatrix()
    m.setMatrixAt(i, o.matrix)
  }
  g.add(m)
  return m
}
