/**
 * Shared flight/EVA control maths. Touch, keyboard and gamepad all funnel into one ControlIntent
 * that the simulation reads. The helpers here stay free of the DOM so they can be unit tested.
 */

/** Default thumb rest zone, as a fraction of full stick throw. */
export const STICK_DEAD_ZONE = 0.14
/** Quadratic easing: small deflections stay gentle, full throw still reaches 1. */
export const STICK_CURVE = 2
/** Precision mode multiplies thrust and rotation so docking nudges stay small. */
export const PRECISION_SCALE = 0.32
/** Command strength of one RCS-style pulse. */
export const PULSE_TRANSLATE = 0.9
export const PULSE_ROTATE = 0.75
/** How long a pulse command is held, in simulation seconds. */
export const PULSE_SECONDS = 0.14

export type Vec3 = { x: number; y: number; z: number }
export type LookDelta = { x: number; y: number }

export type ControlIntent = {
  /** Body-axis translation in [-1, 1]: x = strafe right, y = forward, z = up. */
  translate: Vec3
  /** Attitude delta for this simulation step (sensitivity already applied). */
  look: LookDelta
  /** Roll command in [-1, 1], right-positive. */
  roll: number
  boost: boolean
  brake: boolean
  precision: boolean
  pulse: boolean
}

export const ZERO_INTENT: ControlIntent = {
  translate: { x: 0, y: 0, z: 0 },
  look: { x: 0, y: 0 },
  roll: 0,
  boost: false,
  brake: false,
  precision: false,
  pulse: false,
}

/** Zero a value inside the dead zone, then rescale the rest so the rim is still 1. */
export function applyDeadzone(value: number, deadzone: number): number {
  const zone = clamp01(deadzone)
  const magnitude = Math.abs(value)
  if (magnitude <= zone) return 0
  return Math.sign(value) * Math.min(1, (magnitude - zone) / (1 - zone))
}

/** Ease a signed [-1, 1] value so small movements stay gentle. */
export function applyCurve(value: number, exponent = STICK_CURVE): number {
  if (value === 0) return 0
  const power = Number.isFinite(exponent) && exponent > 0 ? exponent : 1
  return Math.sign(value) * Math.pow(Math.min(1, Math.abs(value)), power)
}

/**
 * Turn a raw stick offset into a command. `x` is strafe/yaw, `y` is forward/pitch, and 1 is the
 * ring edge. The dead zone absorbs thumb jitter, a response curve keeps small moves gentle, and a
 * pull that is mostly on one axis zeroes the other so a straight back pull stays straight.
 */
export function shapeStick(
  x: number,
  y: number,
  deadzone = STICK_DEAD_ZONE,
  exponent = STICK_CURVE,
): { x: number; y: number } {
  const length = Math.hypot(x, y)
  if (length < deadzone || length === 0) return { x: 0, y: 0 }
  const scaled = Math.min(1, (length - deadzone) / Math.max(1e-6, 1 - deadzone))
  const curved = Math.pow(scaled, exponent > 0 ? exponent : 1)
  let nx = (x / length) * curved
  let ny = (y / length) * curved
  if (Math.abs(y) > 0.5 && Math.abs(y) > Math.abs(x) * 2) nx = 0
  if (Math.abs(x) > 0.5 && Math.abs(x) > Math.abs(y) * 2) ny = 0
  return { x: nx, y: ny }
}

export type PulseCommand = {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  roll: number
}

const ZERO_PULSE: PulseCommand = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }

function engaged(command: PulseCommand): boolean {
  return command.x !== 0 || command.y !== 0 || command.z !== 0 || command.yaw !== 0 || command.pitch !== 0 || command.roll !== 0
}

function copyPulse(command: PulseCommand): PulseCommand {
  return { x: command.x, y: command.y, z: command.z, yaw: command.yaw, pitch: command.pitch, roll: command.roll }
}

/**
 * RCS-style gate: a press that leaves rest fires one fixed burst, then stays quiet until the
 * control returns to rest and is pressed again.
 */
export class PulseGate {
  private remaining = 0
  private atRest = true
  private burst: PulseCommand = copyPulse(ZERO_PULSE)

  /**
   * Advance by one simulation step. `command` is the live stick/button direction; `dt` is the
   * fixed step length in seconds.
   */
  sample(command: PulseCommand, dt: number): PulseCommand {
    const pressing = engaged(command)
    if (!pressing) {
      this.atRest = true
      this.remaining = 0
      return copyPulse(ZERO_PULSE)
    }
    if (this.atRest) {
      this.atRest = false
      this.burst = copyPulse(command)
      this.remaining = PULSE_SECONDS
    }
    if (this.remaining <= 0) return copyPulse(ZERO_PULSE)
    this.remaining -= Math.max(0, dt)
    return copyPulse(this.burst)
  }

  reset(): void {
    this.remaining = 0
    this.atRest = true
    this.burst = copyPulse(ZERO_PULSE)
  }
}

export function scaleIntent(intent: ControlIntent, scale: number): ControlIntent {
  return {
    translate: { x: intent.translate.x * scale, y: intent.translate.y * scale, z: intent.translate.z * scale },
    look: { x: intent.look.x * scale, y: intent.look.y * scale },
    roll: intent.roll * scale,
    boost: intent.boost,
    brake: intent.brake,
    precision: intent.precision,
    pulse: intent.pulse,
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(0.95, Math.max(0, value))
}
