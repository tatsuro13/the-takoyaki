import * as T from 'three/webgpu'
import {
  box,
  cylinder,
  geometry,
  grain,
  mesh,
  metal,
  place,
  random,
  ring,
  rod,
  scatter,
  surface,
  TAU,
  vec,
} from './geometry'
import { glove } from './glove'
import { takoChunk } from './food'
import { nozzleSpacing, type Tool, type Pan } from './simulation'
import { mayoRadius, slope } from './drizzle'
import { seasonings } from './seasoning'

const brown = metal('#834222', 0.42, 0.05, grain(true))
const bronze = metal('#cc9042', 0.26, 0.76)
const steel = metal('#e3e1d6', 0.16, 0.96)
const ivory = metal('#ffe8b7', 0.28, 0)
const rnd = random(32)
function pick(held = false) {
  const g = new T.Group()
  const d = held ? vec(0, 0, 1.46) : vec(0.78, 0.63, 1)
  const at = (a: number) => d.clone().multiplyScalar(a)
  rod(g, steel, at(0), at(2.03), 0.009, 0.038)
  rod(g, bronze, at(1.995), at(2.25), 0.106, 0.11)
  const endOfGrip = held ? 4.42 : 4.18
  rod(g, brown, at(2.25), at(endOfGrip), 0.13, 0.16)
  if (held) {
    for (const offset of [2.46, 2.505]) rod(g, bronze, at(offset), at(offset + 0.014), 0.137)
  }
  for (const i of [2.042, 2.123, 2.225]) rod(g, bronze, at(i), at(i + 0.023), 0.119)
  const end = mesh(g, new T.SphereGeometry(0.16, 20, 14), brown)
  end.position.copy(at(endOfGrip))
  if (held) {
    glove(g)
    g.rotation.set(-0.31, 0.805, 0, 'YXZ')
  }
  return g
}
function brush() {
  const g = new T.Group()
  const pad = place(g, new T.Group())
  const cotton = ivory.clone()
  cotton.roughness = 0.45
  cylinder(pad, cotton, 0.24, 0.334, 0.54, 0, 0.281)
  scatter(pad, new T.CylinderGeometry(0.018, 0.026, 0.505, 6), cotton, 84, (o, i) => {
    const a = (TAU * i) / 84,
      c = Math.cos(a),
      s = Math.sin(a),
      r = 0.292 + rnd() * 0.025
    o.position.set(r * c, 0.254 + 0.03 * rnd(), r * s)
    o.rotation.set(-0.24 * s, 0, 0.24 * c)
  })
  const head = place(g, new T.Group())
  head.rotation.z = -0.72
  head.rotation.x = 0.28
  cylinder(head, steel, 0.265, 0.305, 0.42, 0, 0.17)
  for (const y of [0, 0.094, 0.338]) ring(head, bronze, 0.286 - y * 0.1, 0.019, 0, y)
  cylinder(head, brown, 0.166, 0.219, 2.88, 0, 1.8)
  ring(head, bronze, 0.177, 0.023, 0, 3.17)
  mesh(head, new T.SphereGeometry(0.165), brown, 0, 3.23)
  const stained = new T.Color('#ce8435')
  function press(force: number, ml: number) {
    pad.scale.set(1 + force * 0.73, 1 - force * 0.53, 1 + force * 0.73)
    head.position.y = 0.475 * pad.scale.y
    cotton.color.copy(ivory.color).lerp(stained, Math.min(1, ml / 4) * 0.79)
    cotton.roughness = 0.65 - 0.45 * Math.min(1, ml / 4)
  }
  return { g, press }
}
function pad() {
  const g = new T.Group()
  const cloth = metal('#dec9a3', 0.88, 0, grain())
  const stripe = metal('#9e4f3a', 0.84, 0)
  for (let i = 0; i < 3; i++) {
    const y = 0.056 + i * 0.079
    box(g, cloth, 1.09, 0.115, 0.78, 0, y, 0, 0.056).rotation.y = i * 0.027
    for (const side of [-1, 1]) box(g, stripe, 0.034, 0.117, 0.779, side * 0.414, y + 0.002, 0, 0.012)
  }
  return g
}
function pitcher() {
  const g = new T.Group()
  const pot = place(g, new T.Group(), 0, 1.53)
  const shell = place(pot, new T.Group(), 1.06, -0.71, 0.55)
  const inside = metal('#dcd9cb', 0.24, 0.91)
  inside.side = T.DoubleSide
  mesh(shell, new T.CylinderGeometry(0.92, 0.81, 1.39, 64, 1, true), inside)
  cylinder(shell, steel, 0.812, 0.81, 0.042, 0, -0.677)
  const mix = metal('#e9d6a6', 0.26, 0)
  mix.side = T.DoubleSide
  ring(shell, steel, 0.919, 0.041, 0, 0.719)
  // Surface intersection of a horizontal plane with the tapered jug wall.
  const fill = mesh(
    shell,
    geometry(64, 6, (u, v) => [v * Math.cos(u * TAU), 0.02, v * Math.sin(u * TAU)]),
    mix
  )
  const lip = mesh(
    shell,
    geometry(9, 6, (u, v) => {
      const r = 0.856 + v * 0.34,
        w = (u - 0.5) * (0.49 - 0.32 * v)
      return [-0.89 * r + 0.456 * w, 0.638 + 0.106 * v + 0.42 * Math.abs(w), -0.456 * r - 0.89 * w]
    }),
    inside
  )
  lip.position.y = 0.009
  const run = mesh(shell, new T.SphereGeometry(0.112, 16, 10), mix, -0.936, 0.713, -0.48)
  run.rotation.y = -0.476
  run.scale.set(1.57, 0.39, 0.89)
  rod(shell, steel, vec(0.87, 0.59, 0), vec(1.34, 0.61, 0), 0.08)
  rod(shell, steel, vec(1.34, 0.61, 0), vec(1.34, -0.38, 0), 0.08)
  rod(shell, steel, vec(0.78, -0.38, 0), vec(1.34, -0.38, 0), 0.08)
  return { g, pot, fill, run }
}
function spoon(kind: Tool) {
  const g = new T.Group()
  const bowl = mesh(g, new T.SphereGeometry(0.28, 24, 16), steel, 0, 0.09, 0)
  bowl.scale.set(1.28, 0.26, 0.99)
  rod(g, steel, vec(0.19, 0.143, 0.107), vec(1.94, 1.28, 1.93), 0.041, 0.09)
  if (kind === 'tako') {
    const t = place(g, takoChunk(), 0, 0.282, 0)
    t.rotation.x = 0.91
  } else if (kind === 'bonito' || kind === 'aonori') {
    const flakes = kind === 'bonito'
    const { geometry, material } = seasonings[kind]
    const seed = random(flakes ? 838 : 506)
    scatter(g, geometry, material, flakes ? 43 : 330, (o) => {
      const a = seed() * TAU,
        r = (flakes ? 0.195 : 0.245) * Math.sqrt(seed())
      o.position.set(1.24 * r * Math.cos(a), 0.16 + (0.1 + 0.1 * seed()) * (1 - 12 * r * r), r * Math.sin(a))
      o.rotation.set(seed() - 0.5, seed() * TAU, seed() - 0.5)
      o.scale.setScalar((0.6 + seed() * 0.43) * (flakes ? 1 : 0.033))
    })
  } else {
    const c = metal(
      (
        {
          tenkasu: '#edaf4b',
          beni: '#de3223',
          negi: '#639626',
        } as Record<string, string>
      )[kind],
      0.51,
      0
    )
    scatter(g, new T.IcosahedronGeometry(0.068, 1), c, 24, (o) => {
      const a = rnd() * TAU,
        r = 0.24 * rnd()
      o.position.set(r * Math.cos(a), 0.18 + 0.123 * rnd() - 0.15 * r, r * Math.sin(a))
      o.scale.set(1, rnd() + 0.18, rnd() + 0.15)
    })
  }
  return g
}
function bottle(white: boolean) {
  const g = new T.Group()
  const plastic = metal(white ? '#ffedbc' : '#683018', 0.28, 0)
  const bottom = metal(white ? '#e5d9be' : '#b39068', 0.32, 0)
  const m = new T.MeshPhysicalMaterial({
    roughness: 0.29,
    clearcoat: 0.4,
    clearcoatRoughness: 0.26,
    map: surface(512, 384, (c) => {
      // The fill line seen through the frosted bottle tilts with its axis.
      c.fillStyle = white ? '#ffedbc' : '#683018'
      c.fillRect(0, 0, 512, 384)
      for (let x = 0; x < 512; x++) {
        const y = 49 + 34 * Math.sin((TAU * x) / 512) + 3 * Math.sin((7 * TAU * x) / 512)
        c.fillStyle = white ? '#e5d9be' : '#b39068'
        c.fillRect(x, 0, 1, y)
        c.fillStyle = '#ffe7bb60'
        c.fillRect(x, y, 1, 3)
      }
      for (let i = 0; i < 5; i++) {
        c.fillStyle = white ? '#a789583e' : '#ffdda974'
        for (let j = 0; j < 20; j++) c.fillRect(3 + i * 102, 92 + j * 12, j % 5 === 0 ? 33 : 16, 2)
      }
    }),
  })
  const lid = metal(white ? '#c92a10' : '#e6c588', 0.24, 0)
  const body = place(g, new T.Group(), 0, 0.34, 0)
  const fluid = metal(white ? '#fff0c9' : '#6e2206', 0.17, 0)
  const ports = [-1, 0, 1].map((i) => {
    const tube = place(g, new T.Group())
    cylinder(tube, lid, white ? 0.065 : 0.126, white ? 0.035 : 0.067, 0.298, 0, 0.149)
    const jet = mesh(
      tube,
      geometry(14, 12, (u, v) => {
        const r = 0.76 + 0.24 * v + 0.52 * (1 - v) ** 9 + 0.08 * v ** 9
        return [r * Math.cos(-TAU * u), v - 0.5, r * Math.sin(-TAU * u)]
      }),
      fluid
    )
    const bead = mesh(tube, new T.SphereGeometry(1, 12, 9), fluid)
    const size = white ? 0.032 : 0.057
    bead.scale.set(size, 1.28 * size, size)
    jet.rotation.x = Math.atan(slope)
    return { tube, jet, i }
  })
  cylinder(g, lid, 0.246, 0.23, 0.113, 0, 0.284)
  ring(g, lid, 0.226, 0.018, 0, 0.235)
  cylinder(body, lid, 0.251, 0.256, 0.163, 0, 0.06)
  for (const y of [0.039, 0.124]) ring(body, lid, 0.251, 0.016, 0, y)
  scatter(body, new T.BoxGeometry(0.018, 0.096, 0.022), lid, 38, (o, i) => {
    const a = (TAU * i) / 38
    o.position.set(0.254 * Math.cos(a), 0.08, 0.254 * Math.sin(a))
    o.rotation.y = -a
  })
  cylinder(body, plastic, 0.356, 0.22, 0.307, 0, 0.288)
  const barrel = mesh(
    body,
    geometry(56, 96, (u, v) => {
      const grip = Math.max(0, 1 - ((v - 0.41) / 0.29) ** 2)
      const ridge = 0.015 * grip * (0.5 + 0.5 * Math.cos(24 * v * Math.PI))
      const r = 0.355 + 0.053 * v - 0.034 * grip - 0.071 * v ** 25 + ridge
      return [Math.cos(-u * TAU) * r, 0.436 + v * 1.844, Math.sin(-u * TAU) * r]
    }),
    m
  )
  cylinder(body, bottom, 0.329, 0.347, 0.022, 0, 2.272)
  ring(body, bottom, 0.327, 0.022, 0, 2.283)
  ring(body, bottom, 0.224, 0.009, 0, 2.286)
  ring(body, plastic, 0.355, 0.012, 0, 0.477)
  body.rotation.z = -0.83
  body.rotation.x = -0.08
  function squeeze(pan: Pan, pressed: boolean, heights: number[]) {
    const a = white && pressed ? pan.nozzleAngle : 0
    for (const { tube, jet, i } of ports) {
      tube.visible = i === 0 || (white && pan.triple)
      if (!tube.visible) continue
      tube.position.set(-i * nozzleSpacing * Math.sin(a), 0, i * nozzleSpacing * Math.cos(a))
      const h = heights[i + 1]
      jet.visible = pressed && h > 0
      if (!jet.visible) continue
      const radius = white ? mayoRadius(pan.amounts.mayo) * 0.86 : 0.019 + 0.042 * pan.amounts.sauce
      jet.scale.set(radius, h * Math.hypot(1, slope), radius)
      jet.position.set(0, -h * 0.5, -slope * h * 0.5)
    }
    barrel.scale.z = pressed ? 0.92 : 1
  }
  return { g, squeeze }
}
export class Utensils {
  group = new T.Group()
  hand = pick(true)
  second = new T.Group()
  jug = pitcher()
  swab = brush()
  bottles = { sauce: bottle(false), mayo: bottle(true) }
  tools: Record<Tool, T.Group> = {
    oil: this.swab.g,
    batter: this.jug.g,
    tako: spoon('tako'),
    negi: spoon('negi'),
    tenkasu: spoon('tenkasu'),
    beni: spoon('beni'),
    pick: pick(),
    serve: pick(),
    wipe: pad(),
    sauce: this.bottles.sauce.g,
    mayo: this.bottles.mayo.g,
    aonori: spoon('aonori'),
    bonito: spoon('bonito'),
  }
  constructor() {
    for (const g of Object.values(this.tools)) this.group.add(g)
    this.group.add(this.hand)
    this.second.add(this.hand.clone())
  }
  update(tool: Tool, pressed: boolean, time: number, pressure = 0.55, ml = 0) {
    this.hand.visible = false
    if (tool === 'oil') this.swab.press(pressed ? pressure : 0, ml)
    if (tool === 'batter') {
      const { pot, fill, run } = this.jug
      pot.rotation.z = pressed ? 0.606 + 0.009 * Math.sin(time * 5) : 0.31
      pot.rotation.x = pressed ? -0.31 : -0.25
      const slopeX = -Math.tan(pot.rotation.z)
      const slopeZ = Math.tan(pot.rotation.x) / Math.cos(pot.rotation.z)
      const pos = fill.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const a = ((i % 65) * TAU) / 64,
          s = Math.sin(a),
          c = Math.cos(a)
        const tilt = slopeX * c + slopeZ * s
        const r = ((Math.floor(i / 65) / 6) * 0.865) / (1 - 0.079 * tilt)
        const wave = 0.006 * Math.sin(a * 4 + r * 9 - time * 4) * r
        pos.setXYZ(i, r * c, 0.022 + tilt * r + wave, r * s)
      }
      pos.needsUpdate = true
      fill.geometry.computeVertexNormals()
      run.visible = pressed
    }
    for (const [k, o] of Object.entries(this.tools)) o.visible = k === tool
    this.group.rotation.y = pressed ? -0.083 + 0.016 * Math.sin(time * 9) : 0
    this.group.rotation.x = pressed && tool !== 'batter' ? 0.036 : 0
  }
}
