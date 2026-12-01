import type { TargetBearing } from '../game/bearing'

/**
 * Keep-out zone around the phone's touch controls, in CSS pixels from the viewport edge: the thumb
 * pads sit in the lower corners, the thrust and mode buttons stack above them, and the dock
 * button sits just above the right-hand cluster.
 */
export const TOUCH_INSETS = { side: 62, top: 104, bottom: 348 }

export type ScreenInsets = { side: number; top: number; bottom: number }
export type ViewportSize = { width: number; height: number }

let viewport: ViewportSize | null = null
let trackingResize = false

/** The viewport while a touch layout is active, or null when the full screen is free for the HUD. */
function touchViewport(): ViewportSize | null {
  if (typeof document === 'undefined' || !document.body?.classList.contains('has-touch')) return null
  if (typeof window === 'undefined') return null
  if (!trackingResize) {
    trackingResize = true
    window.addEventListener('resize', () => { viewport = null })
  }
  if (!viewport) viewport = { width: window.innerWidth, height: window.innerHeight }
  return viewport
}

/**
 * Marker position as a percentage of the HUD. On a phone the point is held clear of the touch
 * controls so the arrow toward the collar is never drawn underneath a button or a thumb.
 */
export function dockPercent(
  x: number,
  y: number,
  viewportSize: ViewportSize | null,
  insets: ScreenInsets = TOUCH_INSETS,
): { left: number; top: number } {
  const left = (x * 0.5 + 0.5) * 100
  const top = (0.5 - y * 0.5) * 100
  if (!viewportSize || viewportSize.width <= 0 || viewportSize.height <= 0) return { left, top }
  const minLeft = (insets.side / viewportSize.width) * 100
  const minTop = (insets.top / viewportSize.height) * 100
  // On a very short viewport the keep-out zones can overlap: stay at the top edge rather than vanish.
  const maxLeft = Math.max(minLeft, 100 - minLeft)
  const maxTop = Math.max(minTop, 100 - (insets.bottom / viewportSize.height) * 100)
  return {
    left: Math.min(Math.max(left, minLeft), maxLeft),
    top: Math.min(Math.max(top, minTop), maxTop),
  }
}

/**
 * Places the docking reticle on the collar's screen bearing and labels it with the live range.
 * Off camera the reticle stays pinned to the edge of the free HUD area and its arrow points at
 * the collar.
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
  const point = dockPercent(bearing.x, bearing.y, touchViewport())
  marker.style.left = `${point.left}%`
  marker.style.top = `${point.top}%`
  const arrow = marker.querySelector<HTMLElement>('b')
  if (!arrow) return
  arrow.textContent = bearing.onScreen ? '+' : '➤'
  arrow.style.transform = bearing.onScreen ? '' : `rotate(${Math.atan2(-bearing.y, bearing.x)}rad)`
  arrow.style.fontSize = bearing.onScreen ? '' : '19px'
  const label = marker.querySelector<HTMLElement>('small')
  if (label) label.textContent = `DOCKING · ${Math.round(dockDistance)} m`
}
