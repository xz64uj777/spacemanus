import { describe, expect, it } from 'vitest'
import {
  canServiceRelay,
  dockingReadiness,
  INITIAL_CAMPAIGN,
  isMissionUnlocked,
  MISSION_DEFINITIONS,
  parseCampaign,
  recordMission,
  scaledMissionRange,
} from '../src/game/missions'

describe('Orbital campaign and encounter rules', () => {
  it('unlocks the close relay first and only unlocks the lunar transfer after it', () => {
    const fresh = { ...INITIAL_CAMPAIGN }
    expect(isMissionUnlocked(fresh, 'relay')).toBe(true)
    expect(isMissionUnlocked(fresh, 'lunar')).toBe(false)
    expect(recordMission(fresh, 'lunar')).toEqual(fresh)
    const relay = recordMission(fresh, 'relay')
    expect(relay).toEqual({ relayComplete: true, lunarComplete: false })
    expect(isMissionUnlocked(relay, 'lunar')).toBe(true)
    expect(recordMission(relay, 'lunar')).toEqual({ relayComplete: true, lunarComplete: true })
  })

  it('sanitizes campaign saves and prevents a lunar flag from bypassing the relay', () => {
    expect(parseCampaign(null)).toEqual({ relayComplete: false, lunarComplete: false })
    expect(parseCampaign('not-json')).toEqual({ relayComplete: false, lunarComplete: false })
    expect(parseCampaign('{"relayComplete":false,"lunarComplete":true}')).toEqual({ relayComplete: false, lunarComplete: false })
    expect(parseCampaign('{"relayComplete":true,"lunarComplete":true}')).toEqual({ relayComplete: true, lunarComplete: true })
  })

  it('gives the far mission a materially longer destination and a distinct displayed range', () => {
    const close = MISSION_DEFINITIONS.relay
    const far = MISSION_DEFINITIONS.lunar
    expect(far.worldDistance).toBeGreaterThan(close.worldDistance * 2)
    expect(far.reportedRangeKm).toBeGreaterThan(close.reportedRangeKm * 1000)
    expect(scaledMissionRange(close.worldDistance, close.worldDistance, close.reportedRangeKm)).toBe(close.reportedRangeKm)
    expect(scaledMissionRange(far.worldDistance, far.worldDistance, far.reportedRangeKm)).toBe(far.reportedRangeKm)
    expect(scaledMissionRange(Number.NaN, 0, 384_400)).toBe(384_400)
  })

  it('requires range, a safe closing speed and a nose-on attitude for docking', () => {
    expect(dockingReadiness(10, 7, 1)).toEqual({ inRange: true, safeSpeed: true, aligned: true, ready: true })
    expect(dockingReadiness(10.01, 1, 1)).toEqual({ inRange: false, safeSpeed: true, aligned: true, ready: false })
    expect(dockingReadiness(2, 7.01, 1)).toEqual({ inRange: true, safeSpeed: false, aligned: true, ready: false })
    expect(dockingReadiness(2, 1, Math.cos(0.5))).toEqual({ inRange: true, safeSpeed: true, aligned: false, ready: false })
    expect(dockingReadiness(2, 1, Math.cos(0.3)).ready).toBe(true)
    expect(dockingReadiness(0, 0, 1).ready).toBe(true)
    expect(dockingReadiness(Number.NaN, 0, 1).ready).toBe(false)
    expect(dockingReadiness(0, Number.POSITIVE_INFINITY, 1).ready).toBe(false)
    expect(dockingReadiness(0, 0, Number.NaN).ready).toBe(false)
  })

  it('gives the lunar outpost its own spacewalk instead of ending at the dock', () => {
    const relay = MISSION_DEFINITIONS.relay
    const lunar = MISSION_DEFINITIONS.lunar
    expect(lunar.requiresEva).toBe(true)
    expect(lunar.objectiveKeys.eva).toBeTruthy()
    expect(lunar.objectiveKeys.repair).toBeTruthy()
    expect(lunar.objectiveKeys.repair).not.toBe(relay.objectiveKeys.repair)
    expect(lunar.repairActionKey).not.toBe(relay.repairActionKey)
    expect(lunar.serviceOffset).not.toEqual(relay.serviceOffset)
  })

  it('requires the EVA astronaut to be within the reachable repair envelope', () => {
    expect(canServiceRelay(4.5)).toBe(true)
    expect(canServiceRelay(4.51)).toBe(false)
    expect(canServiceRelay(Number.NaN)).toBe(false)
  })
})
