import * as THREE from 'three'

/** Tunable shape of one debris field; the mission definition owns count, seed and drift. */
export type DebrisSpec = {
  count: number
  seed: number
  /** Mean drift speed in m/s; each rock varies around it. */
  speed: number
  /** Lateral half-width of the corridor in metres. */
  spread: number
}

export type DebrisRock = {
  position: THREE.Vector3
  velocity: THREE.Vector3
  radius: number
}

/** Small deterministic PRNG so the same mission seed always generates the same belt. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Scatter rocks along the approach corridor. The launch point and the docking envelope stay clear so
 * a run never begins or ends with an unavoidable hit.
 */
export function createDebrisField(spec: DebrisSpec, target: THREE.Vector3): DebrisRock[] {
  const random = mulberry32(spec.seed)
  const rocks: DebrisRock[] = []
  const attempts = Math.max(1, spec.count) * 40
  for (let attempt = 0; attempt < attempts && rocks.length < spec.count; attempt += 1) {
    const t = 0.16 + random() * 0.72
    const position = target.clone().multiplyScalar(t)
    position.x += (random() * 2 - 1) * spec.spread
    position.y += (random() * 2 - 1) * spec.spread * 0.7
    position.z += (random() * 2 - 1) * spec.spread * 0.35
    if (position.length() < 12 || position.distanceTo(target) < 16) continue
    const radius = 1 + random() * 1.5
    const velocity = new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1)
    if (velocity.lengthSq() < 1e-4) velocity.set(1, 0, 0)
    velocity.normalize().multiplyScalar(spec.speed * (0.45 + random() * 0.9))
    rocks.push({ position, velocity, radius })
  }
  return rocks
}

export function advanceDebris(rocks: DebrisRock[], dt: number): void {
  for (const rock of rocks) rock.position.addScaledVector(rock.velocity, dt)
}

/** First rock whose surface overlaps the ship's collision sphere, if any. */
export function hitDebris(ship: THREE.Vector3, shipRadius: number, rocks: DebrisRock[]): DebrisRock | undefined {
  return rocks.find(rock => ship.distanceTo(rock.position) <= rock.radius + shipRadius)
}
