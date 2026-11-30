import { afterEach, describe, expect, it, vi } from 'vitest'
import { syncTouchAction } from '../src/ui/touch-action'
import type { HudSnapshot } from '../src/ui/orbital-ui'

function hud(patch: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    mission: 'relay', stage: 'approach', speed: 0, distanceKm: 240, objectiveKey: 'objective.relay.approach',
    actionKey: 'action.dock', canDock: false, dockDistance: 78, oxygen: 100, tether: 0, tetherLimit: 28,
    serviceDistance: 20, canService: false, statusKey: 'status.nominal', hull: 100, hazard: false, ...patch,
  }
}

function stubBody(hasTouch: boolean): void {
  const classes = new Set(hasTouch ? ['has-touch'] : [])
  vi.stubGlobal('document', { body: { classList: { contains: (name: string) => classes.has(name) } } })
}

function button() {
  const classes = new Set<string>()
  return {
    disabled: true,
    hidden: true,
    classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
    has: (name: string) => classes.has(name),
  }
}

function fakeRoot(element: ReturnType<typeof button>) {
  return { querySelector: vi.fn(() => element) } as unknown as HTMLElement
}

afterEach(() => vi.unstubAllGlobals())

describe('touch dock button', () => {
  it('stays visible and tappable far outside the docking envelope on a phone', () => {
    stubBody(true)
    const action = button()
    syncTouchAction(fakeRoot(action), hud({ dockDistance: 640 }))
    expect(action.hidden).toBe(false)
    expect(action.disabled).toBe(false)
    expect(action.has('is-near')).toBe(false)
  })

  it('marks the button as near once the collar is inside 26 m', () => {
    stubBody(true)
    const action = button()
    syncTouchAction(fakeRoot(action), hud({ dockDistance: 12 }))
    expect(action.has('is-near')).toBe(true)
  })

  it('leaves desktop behaviour alone', () => {
    stubBody(false)
    const action = button()
    syncTouchAction(fakeRoot(action), hud({ dockDistance: 640 }))
    expect(action.hidden).toBe(true)
  })
})
