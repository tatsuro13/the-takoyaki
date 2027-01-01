// One small mechanical system per portion. Lengths are well radii. The pick
// bends a patch of skin first, and transmits torque once the patch peels.
import type { Portion } from './simulation.ts'

export const rollTravel = 0.54
const halfPi = Math.PI / 2
const limit = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
function ease(lo: number, hi: number, x: number) {
  const f = limit((x - lo) / (hi - lo))
  return f * f * (3 - 2 * f)
}

export function makeDough() {
  return {
    // Material frame, stored by rows. Row 1 measures face height over the iron.
    basis: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    held: false,
    support: 0,
    supportX: 0,
    supportZ: 0,
    rolling: false,
    coast: 0,
    resting: 0,
    peeling: false,
    torn: false,
    engaged: false,
    startX: 0,
    startZ: 0,
    x: 0,
    z: 0,
    reach: 0,
    angle: 0,
    arc: 0,
    draw: 0,
    sense: 0,
    axis: 0,
    anchor: 0,
    initial: 0,
    target: 0,
    velocity: 0,
    travel: 0,
    creep: 0,
    resistance: 0,
    adhesion: 0,
    fast: 0,
    work: 0,
    lift: 0,
    rise: 0,
    tension: 0,
    stretch: 0,
    compression: 0,
    // Surface displacement and its damped response to pouring/stirring.
    waveX: 0,
    waveZ: 0,
    dx: 0,
    dz: 0,
    fresh: 0,
    scarX: 0,
    scarZ: 0,
    split: 0,
    bridge: 0,
    detached: 0,
    recoil: 0,
    active: false,
  }
}
export type Dough = ReturnType<typeof makeDough>

// Thin slurry, then a sticky gel, then a firm and increasingly brittle shell.
// Cold batter added to a hot shell temporarily restores the wet upper layer.
export function consistency(p: Portion) {
  const d = p.dough
  const crust = ease(73, 155, p.heat)
  const set = ease(41, 123, p.heat)
  const stiff = ease(138, 288, p.heat)
  const closed = ease(0.25, 1.94, p.turns)
  const tack = limit(set * (1 - stiff) * (0.96 - 0.65 * closed) + d.fresh * 0.56)
  const liquid = limit((1 - ease(42, 209, p.heat)) * (1 - 0.93 * closed) + 0.77 * d.fresh)
  return { crust, stiff, tack, liquid, closed }
}

// Left-multiply by the rotation about the tangent at the actual entry point.
// The three columns remain the original material axes in world space.
export function rollFrame(d: Dough, amount: number, angle: number) {
  const m = d.basis
  const u = Math.cos(angle),
    v = Math.sin(angle)
  const c = Math.cos(amount * halfPi),
    s = Math.sin(amount * halfPi)
  for (let j = 0; j < 3; j++) {
    const radial = u * m[j] + v * m[6 + j],
      y = m[3 + j]
    const shift = (c - 1) * radial - s * y
    m[j] += u * shift
    m[3 + j] = s * radial + c * y
    m[6 + j] += v * shift
  }
}

export function disturb(p: Portion, x: number, z: number, volume: number) {
  const d = p.dough
  const impulse = Math.min(0.3, volume) * 8
  d.dx = limit(d.dx + x * impulse, -2, 2)
  d.dz = limit(d.dz + z * impulse, -2, 2)
  if (p.heat > 40) d.fresh = limit(d.fresh + volume * 1.8)
  d.active = true
}

export function hook(p: Portion, x: number, z: number, attached: number, oil: number, scorch?: number) {
  const d = p.dough
  const { tack, stiff, closed, crust } = consistency(p)
  const angle = Math.atan2(z, x)
  const reach = Math.hypot(x, z)
  // Latch the state at insertion so the last peel can't become a flick
  // midway through the stroke, even if it completes the ball.
  const rolling = scorch !== undefined
  const adhesion = rolling
    ? limit(0.38 * (1 - oil) + 0.62 * attached + 0.72 * scorch + 0.34 * d.fresh)
    : (1 - oil) * (0.19 + 0.12 * tack) + attached * 0.38
  const resistance = rolling
    ? 0.045 + 0.26 * adhesion
    : (0.046 + 0.136 * tack + adhesion + 0.056 * (1 - crust)) * (1 - 0.78 * closed) * (1 - 0.16 * stiff)
  Object.assign(d, {
    held: true,
    support: 0,
    rolling,
    coast: 0,
    active: true,
    peeling: false,
    engaged: false,
    torn: false,
    x,
    z,
    startX: x,
    startZ: z,
    angle,
    anchor: angle,
    reach,
    arc: 0,
    draw: 0,
    sense: 0,
    travel: 0,
    creep: 0,
    fast: 0,
    work: 0,
    initial: p.orientation,
    target: p.orientation,
    axis: angle + (p.turns && p.pickDirection < 0 ? Math.PI : 0),
    velocity: 0,
    resistance,
    adhesion,
    detached: 0,
    bridge: 0,
    tension: 0,
  })
}

export type PickFeedback = 'wet' | 'rip' | 'peel' | 'roll' | ''

// A free ball rolls along the push. Resolve the direction once the tip
// has overcome static friction, then count motion along that line.
function pushBall(d: Dough, sx: number, sz: number, ds: number, seconds: number): PickFeedback {
  const dx = d.startX - d.x,
    dz = d.startZ - d.z
  const distance = Math.hypot(dx, dz)
  const friction = d.resistance * (1 - 0.18 * d.support)
  if (!d.engaged) {
    // Pulling the pick outwards releases the rim without rolling it.
    if (dx * d.startX + dz * d.startZ < -0.2 * distance * d.reach) return ''
    d.tension = 0.24 * limit(distance / friction)
    if (distance < friction) return ''
    d.axis = Math.atan2(dz, dx)
  }
  const ux = Math.cos(d.axis),
    uz = Math.sin(d.axis)
  d.draw = dx * ux + dz * uz
  const speed = limit(-(sx * ux + sz * uz) / Math.max(0.00001, seconds), -24, 24)
  d.resting = 0
  d.fast += (speed - d.fast) * (1 - Math.exp(-10 * (d.engaged ? ds : distance)))
  const push = limit(d.draw - friction, 0, rollTravel - friction)
  d.target = d.initial + push * (1.63 - 0.74 * d.adhesion)
  d.tension = 0.18 * limit(push * 5)
  if (d.engaged) return ''
  d.engaged = true
  return 'roll'
}

export function pull(p: Portion, x: number, z: number, seconds: number): PickFeedback {
  const d = p.dough
  const sx = x - d.x,
    sz = z - d.z,
    ds = Math.hypot(sx, sz)
  if (!d.held || ds < 1e-6) return ''
  const previousDist = Math.hypot(d.x, d.z)
  d.x = x
  d.z = z
  d.travel += ds
  if (d.rolling) return pushBall(d, sx, sz, ds, seconds)
  const { liquid, crust, tack, stiff, closed } = consistency(p)
  const dist = Math.hypot(x, z)
  // Tangential travel at the rim rolls the shell. Near the centre the same
  // motion is a straight scoop and cannot produce an atan2 half-turn jump.
  const a = Math.atan2(z, x)
  const da = a - d.angle
  const arm = limit((previousDist + dist) / 1.7, 0, 1.06)
  d.arc +=
    (Math.atan2(Math.sin(da), Math.cos(da)) * ease(0.22, 0.6, Math.min(previousDist, dist)) * arm) / halfPi
  d.angle = a
  const inward = Math.max(0, d.reach - dist)
  const lever = inward * (1.42 + 0.12 * closed)
  // A nearly straight pull keeps its direction through tiny shakes of
  // the hand. Ease out the leverage as the tangential stroke reverses.
  if (!d.sense && (Math.abs(d.arc) > 0.035 || lever > 0.04))
    d.sense = Math.abs(d.arc) > 0.025 ? Math.sign(d.arc) : p.pickDirection
  const primary = d.sense || p.pickDirection
  const forward = primary * d.arc
  const draw =
    forward >= 0
      ? primary * Math.hypot(d.arc, lever)
      : d.arc + primary * lever * (1 - ease(0, 0.32, -forward))
  const sign = Math.sign(draw)
  const change = draw - d.draw
  d.draw = draw
  // Estimate speed by distance along the stroke. A subdivided pointer event
  // has the same effect as a series of small events with equivalent timing.
  const speed = limit(ds / Math.max(0.00001, seconds), 0, 27)
  d.fast += (speed - d.fast) * (1 - Math.exp(-ds * 4.2))
  d.dx = limit(d.dx + sx * liquid * 2.3, -2.5, 2.5)
  d.dz = limit(d.dz + sz * liquid * 2.3, -2.5, 2.5)
  if (d.torn) return ''
  // Opposing pressure shares the peel load. The other tip contributes
  // most while prying up the first lip and lets go as it rolls over.
  const brace = d.support * crust * (1 - ease(0.38, 1.08, Math.abs(draw)))
  const force = Math.abs(draw) * (1 + 0.31 * brace)
  const strain = limit(force / Math.max(0.04, d.resistance))
  const threshold =
    d.resistance * (1 - 0.22 * brace) * (1 + 0.25 * ease(7, 22, d.fast) * tack - 0.31 * d.creep)
  // Wet batter slips off the pin. The load on a partially cooked membrane
  // accumulates until its strength is exceeded or the rim lets go.
  d.work +=
    Math.abs(change) *
    (1 - 0.32 * brace) *
    (0.5 + 0.54 * ease(4, 20, d.fast) + d.adhesion) *
    (0.5 + strain * 0.5)
  if (!d.engaged) {
    d.tension = strain * (0.52 + 0.48 * tack)
    if (force > 0.022) d.peeling = true
    const strength =
      0.088 + 0.78 * crust + 0.24 * closed - 0.09 * d.adhesion + 0.114 * (1 - ease(32, 89, p.heat))
    if (d.work > Math.max(0.064, strength) && closed < 0.65) {
      d.torn = true
      d.support = 0
      d.tension = 0
      d.recoil = 0.95
      d.scarX = x
      d.scarZ = z
      d.split = limit(d.split + 0.4 + 0.48 * tack)
      return p.heat < 78 ? 'wet' : 'rip'
    }
    if (force < threshold || crust < 0.095) return ''
    d.engaged = true
    // Lock the rotation axis to the chord between the tips at breakaway.
    // Repositioning the resting hand alone never rotates the shell.
    if (d.support) {
      d.axis += Math.atan2(d.startZ - d.supportZ * d.support, d.startX - d.supportX * d.support) - d.anchor
    }
    // Lift the hooked side first, even for a counterclockwise first turn.
    if (!p.turns && draw < 0) d.axis += Math.PI
    d.bridge = (0.25 + 0.75 * tack) * (1 - 0.85 * closed) * (1 - 0.76 * stiff)
  }
  const lag = threshold * (0.16 + 0.57 * Math.exp(-Math.max(0, force - threshold) * 6))
  const bite = limit(0.85 + 0.15 * crust + 0.07 * closed - 0.12 * d.adhesion, 0.64, 1.04)
  const target = d.initial + sign * Math.max(0, force - lag) * bite
  const justReleased = d.target === d.initial && target !== d.initial
  d.target = target
  d.tension = limit(Math.abs(d.target - p.orientation) * 1.42 + 0.26 * strain) * (0.35 + 0.65 * tack)
  if (justReleased) return closed > 0.72 ? 'roll' : 'peel'
  return ''
}

export function unhook(p: Portion, cancel = false) {
  const d = p.dough
  if (!d.held) return
  d.held = false
  d.support = 0
  d.tension = 0
  if (cancel) {
    d.target = p.orientation
    d.velocity = 0
    d.coast = 0
    d.bridge = 0
  } else if (d.rolling && d.engaged) {
    // A quick flick may finish between animation frames. Use the pin's
    // speed even if the shell hasn't started moving on screen yet.
    const impulse = 1 - Math.exp(-Math.max(0, d.fast - 0.52) / 4.3)
    d.coast = impulse * ease(0, 0.15, d.draw - d.resistance) * (0.88 - 0.72 * d.adhesion)
    d.rise -= 0.16
  } else if (d.engaged) {
    const { stiff, tack } = consistency(p)
    // The moving pin imparts momentum, a stationary pin does not.
    d.target += limit(d.velocity * 0.024, -0.14, 0.14) * (0.45 + 0.65 * stiff) * (1 - 0.4 * tack)
    d.rise -= 0.34
  }
  d.peeling = false
}

// Return the actual angular travel, in quarter turns. Integrate the fast
// contact springs at 120 Hz independently of the browser's refresh rate.
export function integrate(p: Portion, dt: number) {
  const d = p.dough
  if (!d.active) return 0
  const { tack, stiff, closed, liquid } = consistency(p)
  // Under sustained load the warm gel creeps. It takes less extra
  // displacement to peel it after pausing with the lip under tension.
  const load = d.held && !d.engaged && !d.torn ? tack * d.tension : 0
  d.creep += (load - d.creep) * (1 - Math.exp(-dt * (load > d.creep ? 2.6 : 5)))
  const mass = limit(0.5 + p.amount * 0.48 + p.filling.tako * 0.071, 0.55, 1.55)
  const frequency = (32 + 7 * stiff - 11 * tack) / Math.sqrt(mass)
  const damping = 0.83 + 0.32 * tack - 0.16 * stiff
  let q = p.orientation
  const h = dt / 4
  for (let k = 0; k < 4; k++) {
    if (d.coast > 0) {
      const loss = d.coast < 0.0001 ? d.coast : d.coast * (1 - Math.exp(-h * (10 + 10 * d.adhesion)))
      d.target += loss
      d.coast -= loss
    }
    const accel = (d.target - q) * frequency ** 2 - 2 * frequency * damping * d.velocity
    d.velocity = limit(d.velocity + accel * h, -10, 10)
    q += h * d.velocity
    const wiggle = 13 - 6 * tack
    d.dx -= h * (wiggle * wiggle * d.waveX + (8 + 13 * tack) * d.dx)
    d.dz -= h * (wiggle * wiggle * d.waveZ + (8 + 13 * tack) * d.dz)
    d.waveX += h * d.dx
    d.waveZ += h * d.dz
    const rolling = limit(Math.abs(d.velocity) * 0.19)
    const lever = d.held && d.engaged ? limit(Math.abs(q - d.initial) * 2) : 0
    const high = (0.23 * rolling + 0.205 * lever + 0.073 * d.tension) * (1 - 0.32 * closed)
    d.rise += h * ((high - d.lift) * 410 - 24 * d.rise)
    d.lift += h * d.rise
    if (d.lift < 0) {
      d.compression = limit(-d.rise * 0.64)
      d.lift = 0
      d.rise *= -0.16 - 0.18 * stiff
    }
    d.compression *= Math.exp(-h * 14)
    d.stretch +=
      (d.tension * (1 + 0.19 * d.creep) - d.stretch) * (1 - Math.exp(-h * (d.held ? 34 : 9 + 9 * stiff)))
    d.recoil *= Math.exp(-h * 9)
  }
  d.fresh *= Math.exp(-dt * (0.065 + 0.055 * stiff))
  // Preserve flick speed across the gap between successive input events.
  // A deliberate pause before release should stop the follow-through.
  if (!d.rolling) d.fast *= Math.exp(-dt * 5)
  else if (d.held && (d.resting += dt) > 0.065) d.fast *= Math.exp(-dt * 17)
  const slip = Math.abs(q - d.initial)
  if (d.bridge && (!d.held || slip > 0.36 + 0.62 * tack || d.torn)) {
    d.detached = limit(d.detached + dt * (5 + 5 * stiff))
    if (d.detached === 1) d.bridge = 0
  }
  if (!d.held) {
    d.split *= Math.exp(-dt * (0.09 + 2.55 * liquid))
    if (!d.coast && Math.abs(d.target - q) < 0.0004 && Math.abs(d.velocity) < 0.012) {
      q = d.target
      d.velocity = 0
      d.engaged = false
    }
    if (
      !d.engaged &&
      Math.abs(d.velocity) +
        Math.abs(d.rise) +
        d.lift +
        d.stretch +
        d.compression +
        Math.abs(d.waveX) +
        Math.abs(d.waveZ) +
        Math.abs(d.dx) +
        Math.abs(d.dz) +
        d.recoil +
        d.fresh +
        d.split <
        0.001 &&
      !d.bridge
    ) {
      d.active = false
      d.waveX =
        d.waveZ =
        d.dx =
        d.dz =
        d.stretch =
        d.lift =
        d.rise =
        d.compression =
        d.split =
        d.fresh =
        d.recoil =
          0
    }
  }
  return q - p.orientation
}
