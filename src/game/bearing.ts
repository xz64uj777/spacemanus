import * as THREE from 'three'

export type TargetBearing = {
  /** Normalised device coordinates in [-1, 1]; clamped near the viewport edge when off camera. */
  x: number
  y: number
  /** True when the point is inside the view frustum. */
  onScreen: boolean
  /** True when the point sits behind the camera. */
  behind: boolean
}

const viewSpace = new THREE.Vector3()
const projected = new THREE.Vector3()

/**
 * Where the docking collar is on screen. Off-camera targets are pinned to a margin inside the
 * viewport so the HUD marker can still point the pilot toward them.
 */
export function targetBearing(camera: THREE.Camera, target: THREE.Vector3, margin = 0.72): TargetBearing {
  viewSpace.copy(target).applyMatrix4(camera.matrixWorldInverse)
  const behind = viewSpace.z > 0
  projected.copy(target).project(camera)
  let x = projected.x
  let y = projected.y
  const onScreen = !behind && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 1 && Math.abs(y) <= 1
  if (!onScreen) {
    let dx = viewSpace.x
    let dy = viewSpace.y
    // Behind the camera the view-space axes point away from the turn direction, so mirror them.
    if (behind) { dx = -dx; dy = -dy }
    const length = Math.hypot(dx, dy)
    if (length < 1e-6) { dx = 0; dy = -1 } else { dx /= length; dy /= length }
    const scale = margin / Math.max(Math.abs(dx), Math.abs(dy), 1e-6)
    x = dx * scale
    y = dy * scale
  }
  return { x, y, onScreen, behind }
}
