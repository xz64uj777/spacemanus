import { describe, expect, it } from 'vitest'
import { dockPercent, TOUCH_INSETS, updateDockMarker } from '../src/ui/dock-marker'

const phone = { width: 390, height: 844 }

function fakeMarker(): HTMLElement {
  return { style: { display: '', left: '', top: '' }, querySelector: () => null } as unknown as HTMLElement
}

describe('dock marker placement', () => {
  it('pins an off-screen collar inside the whole viewport without touch controls', () => {
    expect(dockPercent(0.72, -0.72, null)).toEqual({ left: 86, top: 86 })
  })

  it('keeps the marker clear of the phone touch controls', () => {
    const point = dockPercent(1, -1, phone)
    expect(point.left).toBeCloseTo(100 - (TOUCH_INSETS.side / phone.width) * 100, 5)
    expect(point.top).toBeCloseTo(100 - (TOUCH_INSETS.bottom / phone.height) * 100, 5)
    expect(point.top).toBeLessThan(70)
  })

  it('stays on screen on a short landscape viewport where the keep-out zones overlap', () => {
    const point = dockPercent(-1, 1, { width: 844, height: 390 })
    expect(point.left).toBeCloseTo((TOUCH_INSETS.side / 844) * 100, 5)
    expect(point.top).toBeCloseTo((TOUCH_INSETS.top / 390) * 100, 5)
  })

  it('leaves an on-screen collar where it is', () => {
    expect(dockPercent(0, 0, phone)).toEqual({ left: 50, top: 50 })
  })

  it('writes the position onto the marker and hides it when it is not visible', () => {
    const marker = fakeMarker()
    updateDockMarker(marker, { x: -1, y: 1, onScreen: false, behind: false }, 26, true)
    expect(marker.style.left).toBe('0%')
    expect(marker.style.top).toBe('0%')
    updateDockMarker(marker, { x: 0, y: 0, onScreen: true, behind: false }, 26, false)
    expect(marker.style.display).toBe('none')
  })
})
