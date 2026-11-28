import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { advanceDebris, createDebrisField, hitDebris, mulberry32 } from '../src/game/debris'

const target = new THREE.Vector3(-28, 8, -168)
const spec = { count: 30, seed: 0x4b33, speed: 3.4, spread: 24 }

describe('Kessler debris field', () => {
  it('rebuilds the same belt from the same seed and a different belt from another', () => {
    const first = createDebrisField(spec, target)
    const second = createDebrisField(spec, target)
    expect(first).toHaveLength(spec.count)
    expect(first.map(rock => [rock.position.x, rock.position.y, rock.position.z, rock.radius]))
      .toEqual(second.map(rock => [rock.position.x, rock.position.y, rock.position.z, rock.radius]))

    const other = createDebrisField({ ...spec, seed: spec.seed + 1 }, target)
    expect(other[0].position.equals(first[0].position)).toBe(false)
  })

  it('leaves the launch point and the docking envelope clear', () => {
    for (const rock of createDebrisField(spec, target)) {
      expect(rock.position.length()).toBeGreaterThanOrEqual(12)
      expect(rock.position.distanceTo(target)).toBeGreaterThanOrEqual(16)
    }
  })

  it('drifts with its own velocity and only flags real overlaps', () => {
    const rocks = createDebrisField({ ...spec, count: 1 }, target)
    expect(rocks).toHaveLength(1)
    const start = rocks[0].position.clone()
    advanceDebris(rocks, 2)
    expect(rocks[0].position.distanceTo(start)).toBeCloseTo(rocks[0].velocity.length() * 2, 5)

    expect(hitDebris(rocks[0].position, 0.01, rocks)).toBe(rocks[0])
    const clear = rocks[0].position.clone().add(new THREE.Vector3(rocks[0].radius + 5, 0, 0))
    expect(hitDebris(clear, 0.01, rocks)).toBeUndefined()
    expect(hitDebris(clear, rocks[0].radius + 6, rocks)).toBe(rocks[0])
  })

  it('keeps the PRNG deterministic', () => {
    const a = mulberry32(7)
    const b = mulberry32(7)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
})
