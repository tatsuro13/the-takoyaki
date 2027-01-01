import type { Portion } from './simulation.ts'

const ease = (a: number, b: number, x: number) => {
  const f = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return f * f * (3 - 2 * f)
}

// Heat drives nucleation, and a skin retains steam until the first turn.
// Gas changes volume, never batter mass.
export function boilState() {
  return { clock: 0, puff: 0, activity: 0, vents: 0, kick: 0 }
}
export function bubbleStage(phase: number) {
  const growth = ease(0, 0.57, phase)
  return {
    cap: growth * (1 - ease(0.57, 0.608, phase)),
    opening: ease(0.577, 0.625, phase) * (1 - ease(0.68, 1, phase)),
    wave: ease(0.58, 0.63, phase) * (1 - ease(0.64, 0.85, phase)),
  }
}
export function boil(p: Portion, dh: number, dt: number) {
  const f = p.boil
  const open = (1 - ease(0.03, 0.91, p.turns)) * ease(0.025, 0.53, p.amount)
  const heat = p.heat
  const fresh = p.dough.fresh
  const steam = Math.min(
    1,
    ease(9, 74, heat) * (1 - ease(101, 202, heat)) + 0.76 * fresh * ease(36, 100, heat)
  )
  const intensity = steam * open
  f.activity = intensity
  const set = ease(36, 130, heat)
  const pressure =
    (0.04 * ease(9, 45, heat) + 0.298 * set) * open * (1 - 0.35 * ease(169, 298, heat)) * (1 - 0.41 * fresh)
  f.puff += (pressure - f.puff) * (1 - Math.exp(-dt * (p.turns ? 4.1 : 0.31)))
  const previous = f.clock
  f.clock += dh * (0.095 + 0.53 * steam) * (0.93 + 0.16 * p.oil)
  f.kick *= Math.exp(-dt * 6.4)
  if (intensity > 0.15 && Math.floor(previous * 3.17) !== Math.floor(f.clock * 3.17)) {
    f.kick = Math.sin(7 * f.clock + p.index) * intensity
    f.vents++
  }
}

// Local unevenness shared by the crust mesh and its bubbles.
export function topSkin(p: Portion, x: number, y: number, z: number, set: number) {
  return (
    0.012 * y +
    0.009 * Math.sin(x * 12 + p.index + z * 5) * Math.cos(z * 18 + x * x * 14) * set +
    0.003 * Math.sin(23 * z + x * x * 17 + p.index) * Math.sin(19 * x - 11 * z) +
    0.008 * Math.cos(4 * x + p.index * z)
  )
}
export function crown(p: Portion, x: number, z: number, reduce = false) {
  const f = p.boil
  if (!f.puff) return 0
  const radial = Math.max(0, 1 - x * x - z * z)
  const local = 0.14 * Math.sin(x * 5 + z * 2 + p.index) * Math.cos(6 * z + x * 2)
  return f.puff * radial * (1 + local + (reduce ? 0 : 0.092 * f.kick * Math.sin(x * 4 + z * 7)))
}
