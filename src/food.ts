import { topSkin } from './boil'
import { MayoLines, ServingSurface } from './finish'
import { Foam } from './foam'
import * as T from 'three/webgpu'
import { Fold } from './shape'
import { pose, deform } from './surface'
import {
  attribute,
  bumpMap,
  color,
  float,
  mix,
  smoothstep,
  texture,
  triplanarTexture,
  uniform,
  vec2,
  uv,
} from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { cylinder, geometry, mesh, metal, place, random, ring, scatter, TAU } from './geometry'
import {
  boatSize,
  clamp,
  depth,
  roundness,
  skin,
  smooth,
  level,
  tan,
  type Portion,
  type Pan,
  type Piece,
} from './simulation'

import { seasonings } from './seasoning'
import { nozzleHeight } from './drizzle'
import { rows } from './sauce'
import { beyond, holeX, holeZ, cellAt } from './iron'

const cream = metal('#ffeab6', 0.32, 0)
const crumb = metal('#efb251', 0.61, 0)
const ginger = metal('#e63923', 0.39, 0)
const spring = metal('#709e25', 0.42, 0)
const octopus = metal('#972d2a', 0.29, 0.01)
const white = metal('#ffe0cd', 0.34, 0)
const droplet = metal('#a26024', 0.12, 0.57)

export const simmerTime = uniform(0)

export function crustMaterial(map: T.Texture, center: T.Texture, finish?: T.Texture) {
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 8
  // The attribute is attached to the dough, so rotating the mesh also rotates
  // the browning pattern. The uncooked upper face stays milky and glossy.
  const dose = attribute('toast', 'float')
  const texel = triplanarTexture(
    texture(map),
    null,
    null,
    float(0.47),
    attribute('bakeUV', 'vec3'),
    attribute('bakeDir', 'vec3').abs().pow(4)
  )
  const flow = vec2(
    uv().x.mul(34).add(simmerTime.mul(2)).sin(),
    uv().y.mul(19).add(simmerTime.mul(3)).cos()
  ).mul(0.008)
  const raw = mix(color('#d9c5a1'), texture(center, uv().add(flow)).rgb.mul(0.61), 0.32)
  const base = mix(raw, texel.rgb.pow(1.15).mul(1.08), smoothstep(0.01, 0.68, dose))
  const burnt = mix(base, texel.rgb.mul(0.085), smoothstep(1.09, 1.82, dose))
  const dry = mix(0.225, 0.265, smoothstep(0, 0.81, dose)).add(texel.g.mul(0.12))
  const baked = burnt.mul(attribute('shade', 'float'))
  if (!finish) {
    const mat = new T.MeshStandardNodeMaterial()
    mat.colorNode = baked
    mat.roughnessNode = dry
    mat.bumpMap = map
    mat.bumpScale = 0.099
    return mat
  }
  // Look up the film per fragment, after interpolating the direction. This
  // keeps the liquid continuous across both seams and the top of the ball.
  const mat = new T.MeshPhysicalNodeMaterial()
  const serving = attribute('serving', 'vec4')
  const dir = serving.xyz.normalize()
  const u = dir.z.atan(dir.x).div(TAU)
  const v = dir.y
    .clamp(-1, 1)
    .acos()
    .div(Math.PI)
    .clamp(0.5 / rows, 1 - 0.5 / rows)
  const film = texture(finish, vec2(u, serving.w.add(v).div(boatSize)))
  const h = film.r.mul(0.85).div(film.r.oneMinus().max(0.07))
  const wet = smoothstep(0.023, 0.062, h.add(texel.g.mul(0.018)))
  // Wavelength-dependent absorption leaves the browned skin visible even
  // under a wet layer. Only the deepest pools approach opaque sauce.
  const thickness = h.mul(2.64).add(0.185)
  const transmission = color('#955c23').rgb.pow(thickness)
  const syrup = baked.mul(transmission).add(color('#340b00').mul(0.57))
  mat.colorNode = mix(baked, syrup, wet).mul(film.g.oneMinus())
  mat.roughnessNode = mix(dry, mix(0.15, 0.075, film.b).add(texel.g.mul(0.086)), wet)
  mat.iorNode = mix(1.5, 1.372, wet)
  mat.specularColorNode = mix(color('#ffffff'), color('#ffedd6'), wet)
  const crust = bumpMap(texture(map).r, mix(0.1, 0.31, wet))
  mat.normalNode = bumpMap(film.b, float(2.0), crust)
  return mat
}

export function takoChunk() {
  const g = new T.Group()
  // Unevenly sliced tentacle with the skin curving around the white core.
  for (const [mat, r, h, off] of [
    [octopus, 0.283, 0.53, 0],
    [white, 0.237, 0.537, 0.022],
  ] as const) {
    const geo = new T.CylinderGeometry(r * 0.87, r, h, 38, 7)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      pos.setXYZ(
        i,
        x + 0.026 * Math.cos(11 * y + z * 9),
        y + 0.25 * x - 0.07 * z + 0.014 * Math.sin(19 * x + 8 * z),
        z * 0.89 + 0.016 * Math.sin(16 * x + 5 * y)
      )
    }
    geo.computeVertexNormals()
    mesh(g, geo, mat, 0, 0, off).rotation.x = 1.46
  }
  for (const s of [-1, 0, 1]) {
    const pos = place(g, new T.Group(), s * 0.106, -0.22 + Math.abs(s) * 0.032, 0.068 + 0.105 * s)
    pos.rotation.z = s * 0.36
    cylinder(pos, octopus, 0.066, 0.084, 0.083, 0, -0.024)
    ring(pos, white, 0.054, 0.016, 0, -0.066)
  }
  return g
}

// All pieces retain their actual impact location. Batches are shared by
// every well, the worktop and the boat, so a pinch costs only a few draws.
function batch(g: T.Group, geo: T.BufferGeometry, mat: T.Material, limit = 2400) {
  const b = place(g, new T.InstancedMesh(geo, mat, limit))
  b.instanceMatrix.setUsage(T.DynamicDrawUsage)
  b.count = 0
  b.frustumCulled = false
  return b
}

export class Garnishes {
  root = new T.Group()
  private obj = new T.Object3D()
  private tint = new T.Color()
  private parts = {
    tenkasu: batch(this.root, new T.IcosahedronGeometry(0.082, 1), crumb),
    negi: batch(this.root, new T.TorusGeometry(0.069, 0.024, 5, 10), spring),
    beni: batch(this.root, new RoundedBoxGeometry(0.224, 0.056, 0.059, 1, 0.018), ginger),
  }
  private chunks: { mesh: T.InstancedMesh; local: T.Matrix4 }[] = []
  private lines = new MayoLines(this.root)
  private coatings = {
    aonori: batch(this.root, seasonings.aonori.geometry, seasonings.aonori.material, 12000),
    bonito: batch(this.root, seasonings.bonito.geometry, seasonings.bonito.material, 3400),
  }
  private tmp = new T.Matrix4()
  private point = new T.Vector3()
  private up = new T.Vector3(0, 1, 0)
  private normal = new T.Vector3()
  private batches: T.InstancedMesh[]
  constructor() {
    const oct = takoChunk()
    oct.updateMatrixWorld()
    oct.traverse((o) => {
      if (o instanceof T.Mesh)
        this.chunks.push({
          mesh: batch(this.root, o.geometry, o.material, 1680),
          local: o.matrixWorld.clone(),
        })
    })
    this.batches = [
      ...Object.values(this.parts),
      ...Object.values(this.coatings),
      ...this.chunks.map((c) => c.mesh),
    ]
    for (const b of this.batches) b.setColorAt(0, this.tint)
  }
  private push(b: T.InstancedMesh, m: T.Matrix4, dark = 1) {
    if (b.count >= b.instanceMatrix.count) return
    b.setMatrixAt(b.count, m)
    b.setColorAt(b.count++, this.tint.setScalar(dark))
  }
  private piece(bit: Piece, x: number, y: number, z: number, heat: number) {
    const o = this.obj,
      k = bit.kind,
      a = bit.angle
    const dark = 1 - 0.89 * smooth(44, 181, heat)
    o.position.set(x, y, z)
    if (k === 'tako') {
      o.rotation.set(-0.68 + Math.sin(a) * 0.44, a, 0.42 * Math.sin(a * 7))
      o.scale.setScalar(0.93)
      o.updateMatrix()
      for (const c of this.chunks) this.push(c.mesh, this.tmp.multiplyMatrices(o.matrix, c.local), dark)
    } else {
      o.rotation.set(k === 'negi' ? 1.58 + 0.31 * Math.sin(a * 5) : 0.21 * Math.cos(a), a, 0.33 * Math.sin(a))
      o.scale.set(
        0.96 + 0.31 * Math.cos(a * 9),
        0.88 + 0.15 * Math.sin(a * 12),
        0.99 + 0.22 * Math.sin(a * 19)
      )
      o.updateMatrix()
      this.push(this.parts[k], o.matrix, dark)
    }
  }
  update(pan: Pan, plate: boolean, t: number, reduce: boolean) {
    for (const b of this.batches) b.count = 0
    const o = this.obj
    this.lines.update(pan.paint)
    if (plate) {
      for (const dot of pan.paint) {
        const { x, y, z, kind: k, angle: a, size: s } = dot
        if (k === 'mayo' || k === 'sauce') continue
        const n = this.normal.set(dot.nx, dot.ny, dot.nz)
        const age = pan.finishTime - dot.when
        const flakes = k === 'bonito'
        const start = dot.release
        if (!start) continue
        const distance = Math.max(0.05, nozzleHeight - y)
        const fall = reduce || start.duration === 0 ? 0 : clamp(1 - age / start.duration)
        const drift = Math.sin(fall * Math.PI) * (flakes ? 0.13 : 0.035)
        const lift = start.bed + (flakes ? 0.026 * s + 0.006 : s * 0.15 + 0.003)
        o.position
          .set(
            x + (start.x - x) * fall + drift * Math.cos(a + 7 * fall),
            y + distance * fall * (2 - fall),
            z + (start.z - z) * fall + drift * Math.sin(a + 7 * fall)
          )
          .addScaledVector(n, lift)
        o.quaternion.setFromUnitVectors(this.up, n)
        o.rotateY(a + (flakes ? 1.8 : 3.3) * fall)
        if (flakes) {
          const flutter =
            reduce || dot.id < 0
              ? 0
              : Math.sin(a * 11 + t * (2.35 + Math.cos(2 * a))) * Math.exp(-age * 0.083)
          o.rotateX(0.28 * Math.sin(a * 38) + flutter * 0.43 + fall * 4.1)
          o.rotateZ(0.12 * Math.cos(9 * a) + flutter * 0.13 + fall * 1.4)
          o.scale.set(
            s,
            s * (0.76 + 0.26 * flutter + 0.23 * Math.cos(11 * a)),
            s * (0.91 + 0.43 * Math.cos(17 * a))
          )
        } else {
          o.rotateX(0.18 * Math.sin(6 * a) + fall * 4.3)
          o.scale.set(s * (1.36 + 0.4 * Math.cos(a * 12)), s, s * (1.17 + 0.55 * Math.cos(a * 18)))
        }
        o.updateMatrix()
        this.push(
          this.coatings[k],
          o.matrix,
          k === 'aonori' ? 0.81 + 0.62 * Math.cos(a * 12) : 0.97 + 0.43 * Math.sin(27 * a)
        )
      }
    } else {
      for (const p of pan.items) {
        if (p.turns > 1.6 || !p.bits.length) continue
        const surface = level(p)
        const form = pose(p, false, reduce)
        for (const bit of p.bits) {
          const tako = bit.kind === 'tako'
          const fall = clamp(1 - (pan.elapsed - bit.when) * 3.8)
          const floor = -Math.sqrt(Math.max(0, 0.865 - bit.x ** 2 - bit.z ** 2)) + (tako ? 0.29 : 0.06)
          const h = Math.max(floor, surface + (tako ? (depth(p) - 0.55) * 0.68 : 0.019))
          const at = deform(form, bit.x, h, bit.z, tako ? 0.54 : 1, this.point)
          const bury = tako ? smooth(0.24, 1.08, p.turns) : smooth(0.52, 1.55, p.turns)
          this.piece(
            bit,
            holeX(p.index) + at.x * (1 - 0.34 * bury),
            at.y * (1 - 0.54 * bury) - (tako ? 0.29 : 0) * bury + fall * fall * 0.84,
            holeZ(p.index) + at.z * (1 - 0.34 * bury),
            0
          )
        }
      }
      for (const bit of pan.loose) {
        const { x, z } = bit
        const k = cellAt(x, z)
        const y = beyond(x, z) > 0.31 ? -0.9 : pan.iron.liquid[k] + pan.iron.crust[k] > 0.00007 ? 0.067 : 0.02
        this.piece(
          bit,
          x,
          y + (bit.kind === 'tako' ? 0.235 : 0.036) + 0.84 * clamp(1 - (pan.elapsed - bit.when) * 3.8) ** 2,
          z,
          bit.heat
        )
      }
    }
    for (const b of this.batches) {
      b.visible = !!b.count
      if (!b.count) continue
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) b.instanceColor.needsUpdate = true
    }
  }
}

function field(a: number, b: number, c: number, seed: number) {
  return (
    0.025 * Math.sin(4.4 * a + 3 * b + seed) * Math.sin(6 * c + 3 * b) +
    0.013 * Math.sin(11 * a + 6 * b) * Math.cos(9 * c + seed) +
    0.007 * Math.sin(18 * a + 18 * b + seed) * Math.cos(17 * c - 7 * b)
  )
}

export class Dumpling {
  root = new T.Group()
  tray = new ServingSurface()
  private fold: Fold
  readonly pickSurfaces: T.Mesh[]
  private point = new T.Vector3()
  ball: T.Mesh<T.BufferGeometry, T.MeshStandardNodeMaterial>
  private original: Float32Array
  private drops: T.InstancedMesh
  private foam: Foam
  private last = ''

  radius = 1

  constructor(
    index: number,
    private material: T.MeshStandardNodeMaterial,
    private plated: T.MeshStandardNodeMaterial,
    batter: T.MeshStandardMaterial
  ) {
    this.fold = new Fold(this.root, batter)
    const rnd = random(index + 9127),
      offset = rnd()
    const geom = geometry(76, 48, (u, v) => {
      const a = u * TAU,
        b = v * Math.PI
      const x = Math.cos(a) * Math.sin(b),
        y = Math.cos(b),
        z = Math.sin(a) * Math.sin(b)
      return [x, y, z, 0.51 * x + 0.13 * y + offset, z * 0.58 + y * 0.14 + index * 0.201]
    })
    this.original = new Float32Array(geom.attributes.position.array)
    const texcoords = this.original.map((v, k) => v + Math.sin(index * 12.9 + (k % 3)) * 2.47)
    geom.setAttribute('bakeDir', new T.BufferAttribute(this.original, 3))
    geom.setAttribute('bakeUV', new T.BufferAttribute(texcoords, 3))
    for (const name of ['shade', 'toast'])
      geom.setAttribute(name, new T.BufferAttribute(new Float32Array(this.original.length / 3), 1))
    this.ball = mesh(this.root, geom, material)
    this.pickSurfaces = [this.ball, this.fold.pool, this.fold.flap]
    this.drops = scatter(this.root, new T.SphereGeometry(1, 8, 6), droplet, 56, (o) => {
      const a = rnd() * TAU,
        r = 0.92 + rnd() * 0.07
      o.position.set(r * Math.cos(a), 0, r * Math.sin(a))
      const s = 0.009 + rnd() ** 2 * 0.035
      o.scale.set(s, s * 0.65, s)
    })
    this.foam = new Foam(this.root, index)
  }

  update(p: Portion, t: number, onTray: boolean, reduce: boolean, preview: boolean, carried = false) {
    this.ball.material = onTray ? this.plated : this.material
    if (!onTray) this.tray.clear()
    this.root.visible = p.amount > 0.0005 && (onTray || !p.plated)
    if (!this.root.visible) {
      this.last = ''
      return
    }
    const n = p.index
    const raised = onTray || carried
    const form = pose(p, raised, reduce)
    const { shaped, surface, r, xScale, d } = form
    this.radius = r
    this.fold.update(form, raised)
    const key = [
      Math.round(p.boil.puff * 100),
      reduce ? 0 : Math.round(p.boil.kick * p.boil.puff * 7),
      n,
      p.turns,
      p.orientation,
      d.axis,
      form.lift.toFixed(3),
      form.stretch.toFixed(3),
      form.relief.toFixed(3),
      form.compression.toFixed(3),
      d.waveX.toFixed(3),
      d.waveZ.toFixed(3),
      d.x,
      d.z,
      form.liquid.toFixed(2),
      p.amount.toFixed(3),
      Math.floor(p.heat + 0.33 * n),
      p.tears,
      p.filling.tako,
      p.takoAt,
      raised,
      preview,
    ].join()
    if (key !== this.last) {
      this.last = key
      const geom = this.ball.geometry,
        attr = geom.attributes,
        pts = this.original
      const tones = [0, 1, 2, 3, 4, 5].map((i) => tan(p, i))
      const distortion = 1 - roundness(p)
      const exposure = 0.65 * (1 - smooth(0.04, 0.65, p.turns))
      for (let k = 0; k < pts.length; k += 3) {
        const i = k / 3,
          x = pts[k],
          y = pts[k + 1],
          z = pts[k + 2]
        const az = ((Math.atan2(-z, -y) / TAU) * 4 + 4) % 4,
          f = Math.floor(az),
          a = smooth(0.05, 0.95, az - f)
        const side = smooth(0.41, 0.95, Math.abs(x)) * (0.27 + 0.73 * shaped)
        const toast =
          (!p.turns ? 0.009 * Math.max(0, p.heat - 44) * (1 - smooth(0.02, 0.4, p.amount)) : 0) +
          (tones[f % 4] * (1 - a) + tones[(f + 1) % 4] * a) * (1 - side) +
          tones[x > 0 ? 4 : 5] * side
        const lump =
          field(x, y, z, 8 * n) * (0.42 + 1.05 * shaped) +
          distortion * 0.124 * Math.cos(6 * x + 5 * z + 2 * y) * shaped
        const sx = 1 + lump,
          sy = 1 + lump * 1.3
        const top = topSkin(p, x, y, z, skin(p))
        const flat = surface + (y > 0 ? top : y * (0.927 + surface))
        const yy = flat * (1 - shaped) + y * r * sy * shaped
        const pt = deform(form, x * sx * xScale, yy, z * sx * xScale, smooth(-0.37, 0.18, y), this.point)
        attr.position.setXYZ(i, pt.x, pt.y, pt.z)
        const up = pt.y + form.sink
        attr.toast.setX(i, toast * (1 + lump * 2.9) + (preview ? 0.04 * Math.sin(x * 8 + z * 4 + n) : 0))
        attr.shade.setX(
          i,
          (raised ? 0.56 : 0.215) + (raised ? 0.44 : 0.785) * smooth(-0.12, 0.55, up + exposure)
        )
      }
      for (const name of ['position', 'toast', 'shade']) attr[name].needsUpdate = true
      geom.computeVertexNormals()
      geom.computeBoundingSphere()
    }
    this.drops.count = Math.round(56 * clamp(p.oil * 0.48 + p.oilMl * 0.34) * (0.56 + 0.44 * p.boil.activity))
    this.drops.visible = !raised && this.drops.count > 0 && p.amount > 0.53 && p.heat > 5 && p.heat < 528
    this.drops.position.y = (p.turns ? 0.009 : surface) + 0.014 * Math.sin(t * 7 + n)
    this.drops.scale.y = 0.76 + 0.41 * Math.sin(t * 12.35 + n)
    if (raised) this.foam.root.visible = false
    else this.foam.update(p, form, reduce)
  }
}

// A cut face is modelled separately so the actual filling height can be seen.
export function crossSection(p: Portion, map: T.Texture, center: T.Texture) {
  const g = new T.Group()
  const outside = new T.MeshStandardMaterial({
    map,
    color: '#e7b06e',
    roughness: 0.41,
    bumpMap: map,
    bumpScale: 0.03,
  })
  const inside = cream.clone()
  inside.userData.section = outside.userData.section = true
  inside.map = center
  inside.bumpMap = center
  inside.bumpScale = 0.065
  inside.vertexColors = true
  inside.color.set('#e7e1d1').lerp(new T.Color('#b7772d'), smooth(390, 600, p.heat))
  inside.roughness = 0.19 + 0.55 * smooth(310, 550, p.heat)
  const rnd = random(p.index + 3855)
  const chunks = p.bits.filter((b) => b.kind === 'tako')
  for (const sign of [-1, 1]) {
    const half = place(g, new T.Group(), sign * 1.14, 0.18, 0)
    half.rotation.x = -0.79
    half.rotation.y = -sign * 0.16
    half.rotation.z = sign * -0.22
    mesh(half, new T.SphereGeometry(1, 64, 36, Math.PI, Math.PI), outside)
    mesh(half, new T.CircleGeometry(1, 64), outside)
    const cut = geometry(120, 31, (u, v) => {
      const a = -u * TAU,
        r = v * (0.921 + 0.023 * Math.cos(13 * a) + 0.017 * Math.sin(27 * a + 1) + 0.015 * Math.sin(39 * a))
      const x = r * Math.cos(a),
        y = r * Math.sin(a)
      const z =
        0.063 +
        0.009 * Math.cos(11 * x + 23 * y) +
        0.006 * Math.sin(28 * x - 8 * y) +
        0.002 * Math.cos(77 * x + 32 * y)
      const shadow = p.filling.tako
        ? smooth(0.07, 0.46, Math.hypot(x, y - (depth(p) - 0.5) * 1.29)) * 0.5 + 0.5
        : 1
      return [
        x,
        y,
        z,
        x * 0.63 + 0.47 + sign * 0.05,
        y * 0.63 + 0.52,
        shadow * (1 - 0.27 * smooth(0.77, 0.94, r)),
      ]
    })
    mesh(half, cut, inside)
    for (const bit of chunks) {
      const chunk = place(
        half,
        takoChunk(),
        -sign * bit.x * 0.69,
        (depth(p) - 0.5) * 1.23 + bit.z * 0.16,
        -0.05
      )
      chunk.rotation.z = sign * 0.61
      chunk.rotation.x = 0.13
      chunk.scale.set(1.31, 1.22, 0.84)
    }
    for (const [mat, amount] of [
      [spring, p.filling.negi],
      [ginger, p.filling.beni],
      [crumb, p.filling.tenkasu],
      [cream, 2],
    ] as const) {
      if (!amount) continue
      const geo =
        mat === spring
          ? new T.TorusGeometry(0.71, 0.22, 6, 10)
          : mat === ginger
            ? new RoundedBoxGeometry(1.62, 0.72, 0.62, 1, 0.08)
            : new T.IcosahedronGeometry(1, 1)
      scatter(half, geo, mat, Math.min(45, Math.round(13 * amount)), (o) => {
        const a = rnd() * TAU,
          r = 0.22 + rnd() * 0.64
        o.position.set(r * Math.cos(a), r * Math.sin(a), 0.045)
        o.scale.set(0.012 + rnd() * 0.072, 0.01 + rnd() * 0.042, 0.046)
        o.rotation.z = rnd() * TAU
      })
    }
  }
  return g
}
