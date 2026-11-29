import type { TargetBearing } from '../game/bearing'

/**
 * Places the docking reticle on the collar's screen bearing and labels it with the live range.
 * Off camera the reticle stays pinned to the viewport edge and its arrow points at the collar.
 */
export function updateDockMarker(
  marker: HTMLElement | null,
  bearing: TargetBearing,
  dockDistance: number,
  visible: boolean,
): void {
  if (!marker) return
  marker.style.display = visible ? '' : 'none'
  if (!visible) return
  marker.style.left = `${(bearing.x * 0.5 + 0.5) * 100}%`
  marker.style.top = `${(0.5 - bearing.y * 0.5) * 100}%`
  const arrow = marker.querySelector<HTMLElement>('b')
  if (!arrow) return
  arrow.textContent = bearing.onScreen ? '+' : '➤'
  arrow.style.transform = bearing.onScreen ? '' : `rotate(${Math.atan2(-bearing.y, bearing.x)}rad)`
  arrow.style.fontSize = bearing.onScreen ? '' : '19px'
  const label = marker.querySelector<HTMLElement>('small')
  if (label) label.textContent = `DOCKING · ${Math.round(dockDistance)} m`
}
