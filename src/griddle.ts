import type { Portion } from './simulation'
import { cellAt, cellSize, width, gx, gz, type Iron, cols, rows, wells as wellCount } from './iron'
import * as T from 'three/webgpu'
import { stainWidth, stainHeight, boatWidth, boatDepth, floorY, layerHeight } from './runoff'
import { transformNormalToView, color, positionLocal, smoothstep, texture, vec2, vec3, uv } from 'three/tsl'
import {
  box,
  cylinder,
  geometry,
  grain,
  holeX,
  holeZ,
  mesh,
  metal,
  pitch,
  place,
  random,
  ring,
  scatter,
  softShadow,
  TAU,
} from './geometry'

export function griddle() {
  const g = new T.Group()
  const tex = grain()
  const dark = metal('#1b1716', 0.45, 0.49, tex)
  const steel = metal('#b6adb0', 0.32, 0.89, tex)
  const bolt = metal('#a69379', 0.29, 0.85)
  const brass = metal('#b47432', 0.3, 0.74)
  const iron = metal('#3a3433', 0.45, 0.62, tex)
  const rim = metal('#554840', 0.35, 0.75, tex)
  const dished = new T.MeshStandardMaterial({
    color: '#292526',
    metalness: 0.63,
    roughness: 0.37,
    vertexColors: true,
    bumpMap: tex,
    bumpScale: 0.045,
  })
  const w = cols * pitch,
    d = rows * pitch
  softShadow(g, w + 1.36, d + 1.08, -0.96)
  softShadow(g, w + 0.61, d + 0.6, -0.93, false, 0.92)
  for (const [m, over, h, y] of [
    [dark, 0.38, 0.21, -0.795],
    [steel, 0.45, 0.48, -0.52],
    [dark, 0.54, 0.14, -0.338],
    [iron, 0.62, 0.24, -0.17],
  ] as const) {
    for (const s of [-1, 1]) {
      box(g, m, w + over, h, 0.23, 0, y, (s * (d + over - 0.23)) / 2, 0.075)
      box(g, m, 0.23, h, d + over - 0.24, (s * (w + over - 0.23)) / 2, y, 0, 0.067)
    }
  }
  // Leave each well open in the upper surface, including the concave underside.
  for (const side of [-1, 1]) {
    box(g, iron, 0.32, 0.115, d + 0.38, side * (w / 2 + 0.151), -0.044, 0, 0.034)
    box(g, iron, w + 0.47, 0.115, 0.311, 0, -0.044, side * (d / 2 + 0.148), 0.036)
    box(g, rim, w + 0.45, 0.14, 0.112, 0, 0.021, side * (d / 2 + 0.233), 0.051)
    box(g, rim, 0.113, 0.14, d + 0.45, side * (w / 2 + 0.232), 0.021, 0, 0.045)
    for (const end of [-1, 1]) {
      const x = side * (w / 2 + 0.08),
        z = end * (d / 2 + 0.08)
      cylinder(g, dark, 0.084, 0.09, 0.025, x, 0.012, z)
      cylinder(g, bolt, 0.062, 0.067, 0.027, x, 0.021, z)
      box(g, dark, 0.105, 0.009, 0.017, x, 0.036, z, 0.004).rotation.y = end * 0.75
    }
    for (let k = 0; k < 4; k++) {
      const x = side * (w / 2 - 1.6 + k * 0.32)
      box(g, dark, 0.16, 0.19, 0.035, x, -0.542, d / 2 + 0.23, 0.016)
    }
    cylinder(g, bolt, 0.061, 0.07, 0.038, side * (w / 2 - 0.11), -0.53, d / 2 + 0.23).rotation.x = Math.PI / 2
    box(g, dark, 0.091, 0.014, 0.02, side * (w / 2 - 0.11), -0.53, d / 2 + 0.253, 0.005).rotation.z =
      side * 0.4
  }
  // A brass temperature control mounted on the stove front.
  const dial = place(g, new T.Group(), 0, -0.55, d / 2 + 0.268)
  const rotator = place(dial, new T.Group())
  for (const [mat, r, z] of [
    [dark, 0.274, 0],
    [brass, 0.23, 0.018],
    [dark, 0.189, 0.05],
  ] as const) {
    cylinder(dial, mat, r, r, 0.095, 0, 0, z).rotation.x = Math.PI / 2
  }
  box(rotator, bolt, 0.084, 0.315, 0.068, 0, 0, 0.112, 0.032)
  box(rotator, dark, 0.02, 0.065, 0.01, 0, 0.095, 0.15, 0.004)
  for (const sign of [-1, 1]) {
    for (let k = 0; k < 3; k++)
      box(g, bolt, 0.17, 0.018, 0.009, sign * (0.56 + 0.21 * k), -0.53, d / 2 + 0.23)
  }

  const rnd = random(47)
  const wells = []
  const oilSheen = new T.MeshStandardMaterial({
    color: '#69502f',
    metalness: 0.52,
    roughness: 0.145,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const slick = new T.MeshStandardMaterial({
    color: '#583d1e',
    metalness: 0.65,
    roughness: 0.083,
    transparent: true,
    opacity: 0.77,
    depthWrite: false,
  })
  const meniscus = geometry(52, 13, (u, v) => {
    const a = u * TAU,
      r = v * (0.995 + 0.009 * Math.sin(6 * a))
    return [r * Math.cos(a), 0.049 * v ** 10 + 0.005 * Math.cos(11 * v + 3 * a) * v, r * Math.sin(a)]
  })
  const edgeLight = metal('#866638', 0.14, 0.76)
  const residue = metal('#88532c', 0.49, 0.17)
  const drips = metal('#66533b', 0.115, 0.73)
  for (let i = 0; i < wellCount; i++) {
    const x = holeX(i),
      z = holeZ(i)
    const profile: number[][] = []
    for (let j = 0; j < 15; j++) {
      const a = (j * Math.PI) / 30
      profile.push([0.988 * Math.sin(a), -0.93 * Math.cos(a), 0.17 + 0.55 * Math.pow(j / 15, 2)])
    }
    profile.push(
      [0.99, -0.047, 0.72],
      [0.994, -0.018, 0.91],
      [1.012, 0.002, 1.33],
      [1.036, 0.003, 1.17],
      [1.06, 0, 0.97],
      [1.1, 0, 1]
    )
    const geo = geometry(112, profile.length + 1, (u, _v, _i, j) => {
      const a = u * TAU,
        s = Math.sin(a),
        c = Math.cos(a)
      const size = (pitch * 0.5) / Math.max(Math.abs(s), Math.abs(c))
      const [r, y, ao] = profile[j] ?? (j === profile.length ? [size - 0.018, 0, 1] : [size, -0.007, 0.49])
      return [c * r, y, s * r, (c * r + x) / 2.2, (s * r + z) / 2.2, ao * (0.96 + 0.08 * rnd())]
    })
    mesh(g, geo, dished, x, 0, z)
    // Slightly polished lip contrasts with seasoned iron and recess.
    ring(g, rim, 1.008, 0.008, x, 0.008, z)
    const well = place(g, new T.Group(), x, 0, z)
    const wet = geo.clone(),
      pos = wet.attributes.position
    const tone = new T.BufferAttribute(new Float32Array(pos.count * 4), 4).setUsage(T.DynamicDrawUsage)
    wet.setAttribute('color', tone)
    const cells = Int32Array.from({ length: pos.count }, (_, n) =>
      cellAt(pos.getX(n) + x - cellSize * 0.5, pos.getZ(n) + z - cellSize * 0.5)
    )
    const fx = Float32Array.from(cells, (k, n) => (pos.getX(n) + x - gx(k)) / cellSize)
    const fz = Float32Array.from(cells, (k, n) => (pos.getZ(n) + z - gz(k)) / cellSize)
    const lining = mesh(well, wet, oilSheen, 0, 0.009)
    lining.scale.set(0.996, 1, 0.996)
    const pool = place(well, new T.Group())
    mesh(pool, meniscus, slick)
    ring(pool, edgeLight, 0.992, 0.013, 0, 0.042)
    let previous: Iron | undefined,
      revision = -1
    wells.push((pan: Iron, p: Portion) => {
      well.visible = p.oilMl > 0.0001
      if (!well.visible) return
      pool.visible = p.amount < 0.004 && p.pool > 0.013
      if (pool.visible) {
        const radius = Math.min(0.76, 0.46 * Math.pow(p.pool, 0.3))
        pool.position.y = -0.93 * Math.sqrt(1 - radius * radius) + 0.009
        pool.scale.set(radius, 0.56, radius)
      }
      if (previous === pan && revision === pan.oilRevision) return
      previous = pan
      revision = pan.oilRevision
      for (let n = 0; n < pos.count; n++) {
        const k = cells[n],
          o = pan.oil,
          a = fx[n],
          b = fz[n]
        const local =
          (o[k] * (1 - a) + o[k + 1] * a) * (1 - b) + (o[k + width] * (1 - a) + o[k + width + 1] * a) * b
        const light = 0.65 + 0.31 * Math.min(1, local / 3)
        tone.setXYZW(n, light, light, light, 0.72 * (1 - Math.exp(-local * 1.53)))
      }
      tone.needsUpdate = true
    })
  }
  for (const [m, n] of [
    [residue, 80],
    [drips, 150],
  ] as const) {
    scatter(g, new T.IcosahedronGeometry(1, 1), m, n, (o) => {
      let x = 0,
        z = 0
      do {
        x = (rnd() - 0.5) * (w + 0.35)
        z = (rnd() - 0.5) * (d + 0.35)
      } while (Math.hypot((Math.abs(x) % pitch) - pitch / 2, (Math.abs(z) % pitch) - pitch / 2) < 1.022)
      o.position.set(x, 0.009, z)
      const s = (0.003 + 0.031 * Math.pow(rnd(), 3)) * (m === drips ? 1.4 : 0.68)
      o.scale.set(s * (0.8 + rnd()), s * 0.32, s)
      o.rotation.y = TAU * rnd()
    })
  }
  return { g, wells, rotator }
}

export function tray(stains?: T.Texture) {
  const g = new T.Group()
  const wood = grain(true)
  wood.repeat.set(1.43, 1.12)
  const mat = new T.MeshStandardMaterial({
    color: '#e5b97a',
    map: wood,
    bumpMap: wood,
    bumpScale: 0.048,
    side: T.DoubleSide,
    roughness: 0.76,
  })
  const edge = metal('#a87238', 0.75, 0)
  edge.side = T.DoubleSide
  softShadow(g, 10.4, 4.93, -0.74)
  if (stains) sauceFloor(g, wood, stains)
  else box(g, mat, boatWidth, 0.068, boatDepth, 0, -0.527, 0, 0.033)
  // All four sides meet at the same folded corners at every height.
  for (const side of [-1, 1]) {
    for (const end of [false, true]) {
      function wall(u: number, v: number) {
        const a = u * 2 - 1
        const x = 4.185 + v * 0.79,
          z = 2.093 + v * 0.395
        // Fold the near lip lower so the floor remains visible beneath
        // the front row. Taper the end walls to the same corner heights.
        const near = end ? u : (side + 1) * 0.5
        const h = -0.53 + v * (1.138 - 0.49 * near + (end ? 0.134 * (1 - a * a) : 0))
        return end ? [side * x, h, a * z, u, v] : [a * x, h, side * z, u, v]
      }
      mesh(g, geometry(36, 12, wall), mat)
      mesh(
        g,
        geometry(36, 2, (u, v) => wall(u, 1 + v * 0.018)),
        edge
      )
    }
    for (const s of [-1, 1]) {
      mesh(
        g,
        geometry(1, 3, (u, v) => [
          s * (4.182 + v * (0.79 - 0.66 * u)),
          -0.53 + v * (side === 1 ? 0.647 : 1.137),
          side * (2.1 + 0.394 * v),
        ]),
        mat
      )
    }
  }
  return g
}

function sauceFloor(g: T.Group, wood: T.Texture, stains: T.Texture) {
  const base = new T.MeshPhysicalNodeMaterial()
  const grainColor = texture(wood).rgb.mul(color('#e5b97a'))
  const film = texture(stains, positionLocal.xz.div(vec2(boatWidth, boatDepth)).add(0.5))
  const wetWood = smoothstep(0.025, 0.15, film.r.add(film.b))
  base.colorNode = grainColor.mul(film.g.oneMinus()).mul(wetWood.mul(0.44).oneMinus())
  base.roughness = 0.76
  base.bumpMap = wood
  base.bumpScale = 0.048
  box(g, base, boatWidth, 0.068, boatDepth, 0, -0.527, 0, 0.033)

  // One shallow, continuous surface for both bottle spills and runoff.
  // Lift its vertices with the same field that shapes the reflected rim.
  const liquid = new T.MeshPhysicalNodeMaterial()
  const sample = texture(stains, uv())
  const volume = sample.r.add(sample.b)
  const rise = smoothstep(0.078, 0.67, volume).sqrt()
  liquid.positionNode = positionLocal.add(vec3(0, rise.mul(layerHeight), 0))
  liquid.opacityNode = volume
  liquid.alphaTest = 0.135
  // The grain shows through the amber fringe. Attenuate it with depth
  // as on the crust, leaving the center of the pool dark and glossy.
  const woodUnder = texture(wood, vec2(uv().x, uv().y.oneMinus())).rgb.mul(color('#e5b97a'))
  const transmission = color('#8e4c17').rgb.pow(volume.mul(7.5).add(0.8))
  liquid.colorNode = woodUnder.mul(transmission).add(color('#2d0800')).mul(sample.g.oneMinus())
  liquid.roughness = 0.17
  liquid.ior = 1.406
  liquid.specularColorNode = color('#ffead6')
  const heightAt = (x: number, z: number) => {
    const tap = texture(stains, uv().add(vec2(x / stainWidth, z / stainHeight)))
    return smoothstep(0.078, 0.67, tap.r.add(tap.b)).sqrt()
  }
  const slopeX = heightAt(-1, 0).sub(heightAt(1, 0))
  const slopeZ = heightAt(0, -1).sub(heightAt(0, 1))
  liquid.normalNode = transformNormalToView(vec3(slopeX, 0.54, slopeZ).normalize())
  mesh(
    g,
    geometry(stainWidth / 2, stainHeight / 2, (u, v) => {
      const x = (u - 0.5) * 8.36,
        z = (0.5 - v) * 4.18
      return [x, floorY + 0.003, z, 0.5 + x / boatWidth, 0.5 + z / boatDepth]
    }),
    liquid
  )
}
