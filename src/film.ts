import * as T from 'three/webgpu'
import { geometry, mesh, random, place, grain as surfaceGrain } from './geometry'
import { halfWidth, halfDepth, width, height, gx, gz, edge, grain, drain, wellAt, type Iron } from './iron'
import { clamp, smooth } from './simulation'

// One continuous sheet, including the raised edge, the vertical drips and
// the part of the counter within reach. The texture follows cell centres.
export class Film {
  root = new T.Group()
  private pixels = new Uint8Array(width * height * 4)
  private map = new T.DataTexture(this.pixels, width, height)
  private surf = geometry(width - 1, height - 1, (_u, _v, i, j) => {
    const k = i + (height - 1 - j) * width
    return [gx(k), 0, gz(k), (i + 0.5) / width, (height - 0.5 - j) / height]
  })
  private trails = place(
    this.root,
    new T.InstancedMesh(
      geometry(12, 18, (u, v) => {
        const a = u * Math.PI * 2
        const w =
          (0.52 + 0.61 * (1 - v) ** 7 + 0.4 * Math.exp(-((v - 0.89) ** 2) / 0.012)) * Math.sqrt(1 - v ** 28)
        return [Math.cos(a) * w + 0.11 * Math.sin(7 * v), -v, Math.sin(a) * w]
      }),
      new T.MeshStandardMaterial({ color: '#ead4a7', roughness: 0.25, side: T.DoubleSide }),
      2 * (height + width)
    )
  )
  private drops = place(
    this.root,
    new T.InstancedMesh(
      new T.SphereGeometry(1, 8, 5),
      new T.MeshStandardMaterial({ color: '#b78139', roughness: 0.14, metalness: 0.36 }),
      1400
    )
  )
  private spots = place(
    this.root,
    new T.InstancedMesh(
      new T.SphereGeometry(1, 8, 6),
      new T.MeshStandardMaterial({ color: '#fff4d5', roughness: 0.38 }),
      2600
    )
  )
  private tint = new T.Color()
  private matrix = new T.Matrix4()
  private last: Iron | undefined
  private rev = -1
  private inner = new Uint8Array(width * height)
  private noise = new Float32Array(width * height)
  constructor() {
    // Break the mesh at the ledge. Interpolating the upper sheet into
    // the puddle below used to generate a solid wall of batter.
    const triangles: number[] = []
    const index = this.surf.index!.array
    const ironSide = (i: number) => edge[(i % width) + (height - 1 - Math.floor(i / width)) * width] < 0.34
    for (let j = 0; j < index.length; j += 3) {
      const a = index[j],
        b = index[j + 1],
        c = index[j + 2]
      if (ironSide(a) === ironSide(b) && ironSide(b) === ironSide(c)) triangles.push(a, b, c)
    }
    this.surf.setIndex(triangles)
    this.trails.frustumCulled = false
    this.map.colorSpace = T.SRGBColorSpace
    this.map.magFilter = this.map.minFilter = T.LinearFilter
    const mat = new T.MeshStandardMaterial({
      map: this.map,
      roughness: 0.37,
      bumpMap: surfaceGrain(),
      bumpScale: 0.074,
      metalness: 0,
      transparent: true,
      alphaTest: 0.39,
      depthWrite: true,
      side: T.DoubleSide,
    })
    mesh(this.root, this.surf, mat)
    this.drops.frustumCulled = false
    const rnd = random(5277)
    this.spots.frustumCulled = false
    this.spots.setColorAt(0, this.tint)
    for (let k = 0; k < this.noise.length; k++) {
      this.noise[k] = rnd()
      this.inner[k] = Number(wellAt(gx(k), gz(k), 0.902) >= 0)
      const j = (height - 1 - Math.floor(k / width)) * width + (k % width)
      this.surf.attributes.position.setXYZ(j, gx(k) + (rnd() - 0.5) * 0.043, 0, gz(k) + (rnd() - 0.5) * 0.043)
    }
  }
  update(iron: Iron) {
    if (this.last === iron && this.rev === iron.revision) return
    this.last = iron
    this.rev = iron.revision
    const pos = this.surf.attributes.position
    const a = this.pixels
    let count = 0,
      spots = 0
    for (let k = 0; k < width * height; k++) {
      const v = 4 * k
      const oil = Math.min(1, iron.oil[k]),
        mass = iron.crust[k] + iron.liquid[k]
      const fleck = grain[k],
        n = this.noise[k],
        d = edge[k]
      const inside = drain[k] >= 0
      const base = d < 0.14 ? 0.019 : d < 0.34 ? 0.108 : -0.9
      const thick = clamp(mass * 710)
      const y = base + thick * (0.048 + 0.015 * fleck) + 0.072 * clamp(mass * 75)
      const j = (height - 1 - Math.floor(k / width)) * width + (k % width)
      pos.setY(j, y)
      if ((!mass && !oil) || this.inner[k] || (inside && mass <= 0)) {
        a[v + 3] = 0
        continue
      }
      if (mass > 0.000025) {
        const baked = iron.crust[k] / mass
        const dose = iron.heat[k] * (0.6 + 0.6 * fleck) * baked
        const toast = smooth(31, 187, dose)
        const carbon = smooth(146, 304, dose)
        const shade = (0.93 + 0.111 * n - 0.124 * baked * fleck) * (1 - 0.87 * carbon)
        a[v] = clamp((218 - 69 * toast) * shade, 0, 255)
        a[v + 1] = clamp((199 - 122 * toast) * shade, 0, 255)
        a[v + 2] = clamp((157 - 128 * toast) * shade, 0, 255)
        const near =
          iron.liquid[k - 1] +
          iron.crust[k - 1] +
          iron.liquid[k + 1] +
          iron.crust[k + 1] +
          iron.liquid[k + width] +
          iron.crust[k + width] +
          iron.liquid[k - width] +
          iron.crust[k - width]
        const isolated = near < 0.00015 && mass < 0.00028
        a[v + 3] = isolated ? 0 : 255 * smooth(0.000032, 0.000211, mass)
        if (spots < 2600 && (isolated || (baked > 0.15 && n < 0.31) || (mass < 0.00032 && n < 0.24))) {
          const r = 0.019 + 0.046 * fleck
          this.matrix.makeScale(r, r * 0.63, r * (0.65 + 0.55 * grain[(k + 1) % grain.length]))
          this.matrix.setPosition(gx(k) + 0.048 * (n - 0.5), y + 0.005, gz(k))
          this.spots.setMatrixAt(spots, this.matrix)
          this.tint.setRGB(
            0.74 * shade * (1 - 0.49 * toast),
            0.63 * shade * (1 - 0.87 * toast),
            0.44 * shade * (1 - 0.96 * toast)
          )
          this.spots.setColorAt(spots++, this.tint)
        }
      } else {
        a[v] = 49 + 35 * n
        a[v + 1] = 33 + 22 * n
        a[v + 2] = 15 + 17 * n
        a[v + 3] = oil * (125 + 45 * fleck)
      }
      if (
        count < 1400 &&
        (n < oil * 0.36 || (mass > 0.00014 && n < 0.086 && d < 0.26 && iron.heat[k] < 165))
      ) {
        const r = 0.009 + 0.044 * fleck
        this.matrix.makeScale(r, r * 0.56, r * 0.94)
        this.matrix.setPosition(gx(k) + 0.08 * (fleck - 0.5), y + 0.006, gz(k))
        this.drops.setMatrixAt(count++, this.matrix)
      }
    }
    this.trails.count = 0
    for (const [k, trace] of iron.trails) {
      const x = gx(k),
        z = gz(k)
      const side = Math.abs(x) - halfWidth > Math.abs(z) - halfDepth
      const w = 0.062 + 0.074 * clamp(trace.wet * 135)
      const h = 0.108 + 0.93 * trace.length
      this.matrix.makeScale(side ? 0.067 : w, h, side ? w : 0.067)
      this.matrix.setPosition(x, 0.148, z)
      this.trails.setMatrixAt(this.trails.count++, this.matrix)
    }
    this.trails.instanceMatrix.needsUpdate = true
    pos.needsUpdate = true
    this.surf.computeVertexNormals()
    this.map.needsUpdate = true
    this.spots.count = spots
    this.spots.instanceMatrix.needsUpdate = true
    if (this.spots.instanceColor) this.spots.instanceColor.needsUpdate = true
    this.drops.count = count
    this.drops.instanceMatrix.needsUpdate = true
  }
}
