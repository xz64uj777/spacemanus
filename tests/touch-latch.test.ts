import { describe, expect, it } from 'vitest'
import { isLatching, LATCH_ACTIONS, TouchLatches } from '../src/ui/touch'

describe('TouchLatches', () => {
  it('engages on the first tap and releases on the next', () => {
    const latches = new TouchLatches()
    expect(latches.toggle('sprint')).toEqual([['sprint', true]])
    expect(latches.get('sprint')).toBe(true)
    expect(latches.toggle('sprint')).toEqual([['sprint', false]])
    expect(latches.get('sprint')).toBe(false)
  })

  it('leaves other axes alone when a latch engages', () => {
    const latches = new TouchLatches()
    latches.toggle('jump')
    expect(latches.toggle('sprint')).toEqual([['sprint', true]])
    expect(latches.get('jump')).toBe(true)
  })

  it('releases the opposite vertical button when the other is tapped', () => {
    const latches = new TouchLatches()
    latches.toggle('jump')
    expect(latches.toggle('descend')).toEqual([['descend', true], ['jump', false]])
    expect(latches.get('jump')).toBe(false)
  })

  it('releases boost when brake is tapped and brake when boost is tapped', () => {
    const latches = new TouchLatches()
    latches.toggle('sprint')
    expect(latches.toggle('brake')).toEqual([['brake', true], ['sprint', false]])
    expect(latches.toggle('sprint')).toEqual([['sprint', true], ['brake', false]])
  })

  it('ends a tap when the thumb lifts and leaves the other latches alone', () => {
    const latches = new TouchLatches()
    latches.toggle('jump')
    expect(latches.release('jump')).toEqual(['jump'])
    expect(latches.get('jump')).toBe(false)
    expect(latches.release('jump')).toEqual([])
    expect(latches.get('sprint')).toBe(false)
  })

  it('clears every engaged latch and reports what was lit', () => {
    const latches = new TouchLatches()
    latches.toggle('jump')
    latches.toggle('sprint')
    expect(latches.clear().sort()).toEqual(['jump', 'sprint'])
    expect(latches.get('jump')).toBe(false)
    expect(latches.get('sprint')).toBe(false)
    expect(latches.clear()).toEqual([])
  })
})

describe('LATCH_ACTIONS', () => {
  it('covers the precision and pulse mode toggles', () => {
    expect([...LATCH_ACTIONS].sort()).toEqual(['precision', 'pulse'])
  })

  it('keeps mode buttons as tap toggles', () => {
    for (const action of LATCH_ACTIONS) expect(isLatching(action)).toBe(true)
  })

  it('leaves thrust and one-shot actions on hold behavior', () => {
    expect(isLatching('jump')).toBe(false)
    expect(isLatching('brake')).toBe(false)
    expect(isLatching('dash')).toBe(false)
    expect(isLatching('interact')).toBe(false)
  })
})
