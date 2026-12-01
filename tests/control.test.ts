import { describe, expect, it } from 'vitest'
import {
  applyCurve,
  applyDeadzone,
  PRECISION_SCALE,
  PULSE_SECONDS,
  PulseGate,
  scaleIntent,
  shapeStick,
  STICK_CURVE,
  STICK_DEAD_ZONE,
  ZERO_INTENT,
} from '../src/engine/control'

describe('applyDeadzone', () => {
  it('reports zero inside the dead zone and rescales the rest to the rim', () => {
    expect(applyDeadzone(0, 0.14)).toBe(0)
    expect(applyDeadzone(0.1, 0.14)).toBe(0)
    expect(applyDeadzone(-0.1, 0.14)).toBe(0)
    expect(applyDeadzone(1, 0.14)).toBeCloseTo(1)
    expect(applyDeadzone(-1, 0.14)).toBeCloseTo(-1)
    const mid = applyDeadzone(0.57, 0.14)
    expect(mid).toBeGreaterThan(0.4)
    expect(mid).toBeLessThan(0.57)
  })
})

describe('applyCurve', () => {
  it('keeps full throw and softens a mid push', () => {
    expect(applyCurve(0)).toBe(0)
    expect(applyCurve(1)).toBe(1)
    expect(applyCurve(-1)).toBe(-1)
    expect(applyCurve(0.5, 2)).toBeCloseTo(0.25)
    expect(applyCurve(-0.5, 2)).toBeCloseTo(-0.25)
    expect(Math.abs(applyCurve(0.4, STICK_CURVE))).toBeLessThan(0.4)
  })
})

describe('shapeStick', () => {
  it('reports no thrust inside the dead zone', () => {
    expect(shapeStick(0, 0)).toEqual({ x: 0, y: 0 })
    expect(shapeStick(STICK_DEAD_ZONE * 0.5, -STICK_DEAD_ZONE * 0.5)).toEqual({ x: 0, y: 0 })
  })

  it('keeps a straight back pull straight despite sideways thumb wobble', () => {
    const shaped = shapeStick(0.07, -1)
    expect(shaped.x).toBe(0)
    expect(shaped.y).toBeCloseTo(-1)
  })

  it('keeps full throw at the ring edge and softens a mid pull', () => {
    expect(shapeStick(0, -1).y).toBeCloseTo(-1)
    const mid = shapeStick(0, -0.5).y
    expect(mid).toBeLessThan(0)
    expect(Math.abs(mid)).toBeLessThan(0.5)
  })

  it('preserves deliberate diagonal thrust', () => {
    const shaped = shapeStick(0.7, 0.7)
    expect(shaped.x).toBeGreaterThan(0.2)
    expect(shaped.y).toBeGreaterThan(0.2)
  })

  it('drops sideways drift while pushing or pulling hard along the other axis', () => {
    const shaped = shapeStick(0.9, -0.1)
    expect(shaped.x).toBeGreaterThan(0.5)
    expect(shaped.y).toBe(0)
  })

  it('honours a custom dead zone', () => {
    expect(shapeStick(0.2, 0, 0.25)).toEqual({ x: 0, y: 0 })
    expect(shapeStick(1, 0, 0.25).x).toBeCloseTo(1)
  })
})

describe('PulseGate', () => {
  const forward = { x: 0, y: PULSE_SECONDS > 0 ? 0.9 : 0.9, z: 0, yaw: 0, pitch: 0, roll: 0 }

  it('fires one fixed burst when a command leaves rest', () => {
    const gate = new PulseGate()
    const first = gate.sample(forward, 1 / 60)
    expect(first.y).toBe(0.9)
    let steps = 1
    let seen = first.y
    while (steps < 60) {
      const next = gate.sample(forward, 1 / 60)
      if (next.y === 0) break
      seen = next.y
      steps += 1
    }
    expect(seen).toBe(0.9)
    expect(steps / 60).toBeGreaterThan(PULSE_SECONDS - 1 / 60)
    expect(steps / 60).toBeLessThanOrEqual(PULSE_SECONDS + 1 / 60)
    expect(gate.sample(forward, 1 / 60).y).toBe(0)
  })

  it('does not fire again until the control returns to rest', () => {
    const gate = new PulseGate()
    gate.sample(forward, 1 / 60)
    for (let i = 0; i < 20; i += 1) gate.sample(forward, 1 / 60)
    expect(gate.sample(forward, 1 / 60).y).toBe(0)
    gate.sample({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }, 1 / 60)
    expect(gate.sample(forward, 1 / 60).y).toBe(0.9)
  })

  it('clears an in-flight burst when reset', () => {
    const gate = new PulseGate()
    expect(gate.sample(forward, 1 / 60).y).toBe(0.9)
    gate.reset()
    expect(gate.sample(forward, 1 / 60).y).toBe(0.9)
  })
})

describe('scaleIntent', () => {
  it('cuts translation and rotation in precision mode and leaves flags alone', () => {
    const scaled = scaleIntent({
      ...ZERO_INTENT,
      translate: { x: 1, y: -1, z: 0.5 },
      look: { x: 0.4, y: -0.2 },
      roll: 1,
      boost: true,
      precision: true,
    }, PRECISION_SCALE)
    expect(scaled.translate.x).toBeCloseTo(PRECISION_SCALE)
    expect(scaled.translate.y).toBeCloseTo(-PRECISION_SCALE)
    expect(scaled.look.x).toBeCloseTo(0.4 * PRECISION_SCALE)
    expect(scaled.roll).toBeCloseTo(PRECISION_SCALE)
    expect(scaled.boost).toBe(true)
    expect(scaled.precision).toBe(true)
  })
})
