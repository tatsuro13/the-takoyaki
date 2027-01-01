import { crown } from './boil.ts'
import { clamp, level, roundness, smooth, type Portion } from './simulation.ts'
import { consistency } from './dough.ts'

// The simulation and the renderer use the same contact points without a
// graphics context. Both Vector3 and the lightweight fluid points fit here.
type Point = { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }

// Transform the food and embedded ingredients through the same deforming
// material frame. Only the patch near the pick carries the initial load.
export function pose(p: Portion, onTray = false, reduce = false) {
  const d = p.dough
  const { liquid, tack, stiff } = consistency(p)
  const rigid = onTray || !d.active
  const shaped = onTray ? 1 : smooth(0.27, 2, p.turns)
  const folding = onTray ? 0 : smooth(0.025, 0.57, p.turns) * (1 - smooth(1.03, 1.91, p.turns))
  const surface = level(p)
  const size = clamp(Math.sqrt(Math.max(0, 1 - (surface / 0.93) ** 2)), 0.04, 0.986)
  const r = (0.984 - 0.11 * (1 - roundness(p))) * clamp(Math.cbrt(p.amount / 1.19), 0.19, 1.024)
  const xScale = size + (r - size) * shaped
  const sink = (1 - r) * shaped * (onTray ? 0.87 : 0.77)
  const lift = rigid ? 0 : d.lift * (reduce ? 0.56 : 1)
  const stretch = rigid ? 0 : d.stretch
  const compression = rigid || reduce ? 0 : d.compression
  const soft = liquid * (1 - 0.7 * shaped)
  const shoulder = stretch * (0.08 + 0.31 * tack + 0.07 * soft) * (1 - 0.83 * shaped)
  const relief = rigid ? 0 : d.split * (1 - shaped)
  const wave = rigid || reduce ? 0 : soft
  const sway = (lift * 0.47 + stretch * 0.065) * (1 - stiff * 0.44)
  return {
    p,
    d,
    folding,
    reduce,
    liquid,
    tack,
    stiff,
    surface,
    shaped,
    r,
    xScale,
    lift,
    sink,
    stretch,
    compression,
    shoulder,
    relief,
    wave,
    tx: sway * (d.x - d.startX),
    tz: sway * (d.z - d.startZ),
  }
}
export type Pose = ReturnType<typeof pose>
export function deform<V extends Point>(f: Pose, x: number, y: number, z: number, weight: number, out: V) {
  const d = f.d,
    m = d.basis
  if (weight && f.shaped < 1) y += (1 - f.shaped) * weight * crown(f.p, x / f.xScale, z / f.xScale, f.reduce)
  let X = x * m[0] + y * m[1] + z * m[2]
  let Y = x * m[3] + y * m[4] + z * m[5]
  let Z = x * m[6] + y * m[7] + z * m[8]
  if (f.folding && weight) {
    // Bend the still-soft lip over the core. The upper edge gives way
    // more than the supported base and crinkles in material coordinates.
    const edge = smooth(0.38, 0.98, x * x + z * z)
    const phase = f.p.index * 3.74
    const crease =
      0.053 * Math.sin(10 * x + 5 * z + phase) * Math.cos(7 * z - 3 * x) +
      0.023 * Math.sin(23 * z - 12 * x + phase)
    const amount = weight * f.folding
    const curl = amount * (0.18 * (1 - edge) - edge * (0.058 + 0.14 * Math.max(0, Y)) + (1 + edge) * crease)
    X += curl * m[1]
    Z += curl * m[7]
    Y += curl * m[4] - amount * edge * (0.052 + 0.123 * f.liquid) * Math.max(0, Y)
  }
  if (f.wave) Y += weight * f.wave * (d.waveX * X + d.waveZ * Z) * 1.12
  if (f.shoulder > 0) {
    const dx = (d.torn ? d.scarX : d.x) - X,
      dz = (d.torn ? d.scarZ : d.z) - Z
    const near = 1 / (1 + 8 * (dx * dx + dz * dz))
    const patch = near * near * (0.26 + 0.74 * weight)
    const drag = f.shoulder * patch
    X += drag * (dx * 0.7 + 0.53 * (d.x - d.startX))
    Z += drag * (dz * 0.7 + 0.53 * (d.z - d.startZ))
    Y += drag * (1.12 + 0.08 * Math.cos(39 * X + 11 * Z))
  }
  if (d.support && f.shoulder > 0) {
    const r2 = (X - d.supportX) ** 2 + (Z - d.supportZ) ** 2
    const pressure = (d.support * f.shoulder * (0.32 + 0.68 * weight)) / (1 + 14 * r2)
    Y -= 0.46 * pressure
    X -= d.supportX * pressure * 0.24
    Z -= d.supportZ * pressure * 0.24
  }
  if (f.relief > 0) {
    const dist = (X - d.scarX) ** 2 + (Z - d.scarZ) ** 2
    const nick = (f.relief * weight) / (1 + 32 * dist)
    Y -= nick * (0.235 + 0.072 * Math.sin(47 * Z + 27 * X))
    X -= nick * 0.123 * d.scarX
    Z -= nick * 0.123 * d.scarZ
  }
  const squish = 0.114 * f.compression
  X = X * (1 + squish) + f.tx
  Z = Z * (1 + squish) + f.tz
  Y = Y * (1 - 1.7 * squish) + f.lift - f.sink
  // Keep the free surface of the runny core close to horizontal while
  // the outer skin folds over it. Constrain the bottom to the concave well.
  if (f.shaped < 1) {
    Y += (f.surface - Y) * weight * f.liquid * 0.49 * smooth(0.06, 0.52, f.p.turns)
    if (Y < 0) {
      const r2 = X * X + Z * Z + (Y / 0.94) ** 2
      if (r2 > 0.98) {
        const s = Math.sqrt(0.98 / r2)
        X *= s
        Y *= s
        Z *= s
      }
    }
  }
  out.set(X, Y, Z)
  return out
}

export function pinHeight(f: Pose) {
  const d = f.d
  const radius = Math.hypot(d.x - f.tx, d.z - f.tz)
  const shell = Math.sqrt(Math.max(0.004, f.r * f.r - radius * radius))
  return (
    f.lift -
    f.sink +
    (f.surface + crown(f.p, d.x / f.xScale, d.z / f.xScale, f.reduce)) * (1 - f.shaped) +
    shell * f.shaped +
    f.shoulder * 0.94 +
    (d.waveX * d.x + d.waveZ * d.z) * f.wave -
    0.035 -
    d.recoil * 0.055
  )
}

export function pinPosition<V extends Point>(f: Pose, out: V) {
  const d = f.d
  const contact = deform(f, d.startX, f.surface, d.startZ, 1, out)
  const grip = d.engaged ? (1 - f.shaped) * 0.56 : 0
  const x = d.x + (contact.x - d.x) * grip,
    z = d.z + (contact.z - d.z) * grip
  const wall = -0.93 * Math.sqrt(Math.max(0, 1 - x * x - z * z))
  const tip = pinHeight(f)
  out.set(x, Math.max(wall, tip + grip * Math.max(0, contact.y - tip - 0.05)), z)
  return out
}
