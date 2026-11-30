import type { HudSnapshot } from './orbital-ui'

/**
 * A phone has no E key, so the dock / EVA / repair button cannot be revealed by proximity alone:
 * it has to be on screen for the whole run, or the pilot never learns the control exists. It also
 * stays enabled, because a tap out of range or off-axis still reports what is wrong.
 */
export function syncTouchAction(root: HTMLElement, hud: HudSnapshot): void {
  if (!document.body.classList.contains('has-touch')) return
  const button = root.querySelector<HTMLButtonElement>('.context-action')
  if (!button) return
  const near = hud.stage === 'eva' ? hud.serviceDistance < 12 : hud.dockDistance < 26 || hud.stage === 'docked'
  button.disabled = false
  button.hidden = false
  button.classList.toggle('is-near', near)
}
