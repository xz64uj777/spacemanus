import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { targetBearing } from '../src/game/bearing'

function forwardCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1000)
  camera.position.set(0, 0, 0)
  camera.lookAt(0, 0, -1)
  camera.updateMatrixWorld(true)
  return camera
}

describe('targetBearing', () => {
  it('puts a collar dead ahead in the centre of the screen', () => {
    const bearing = targetBearing(forwardCamera(), new THREE.Vector3(0, 0, -60))
    expect(bearing.onScreen).toBe(true)
    expect(bearing.behind).toBe(false)
    expect(Math.abs(bearing.x)).toBeLessThan(1e-6)
    expect(Math.abs(bearing.y)).toBeLessThan(1e-6)
  })

  it('moves the marker toward the side the collar sits on', () => {
    const bearing = targetBearing(forwardCamera(), new THREE.Vector3(-8, 1.5, -78))
    expect(bearing.onScreen).toBe(true)
    expect(bearing.x).toBeLessThan(-0.01)
    expect(bearing.y).toBeGreaterThan(0.01)
  })

  it('clamps an off-camera collar inside the viewport and flags it', () => {
    const camera = forwardCamera()
    const bearing = targetBearing(camera, new THREE.Vector3(30, 0, 10))
    expect(bearing.onScreen).toBe(false)
    expect(bearing.behind).toBe(true)
    expect(Math.max(Math.abs(bearing.x), Math.abs(bearing.y))).toBeCloseTo(0.72, 5)
  })
})
