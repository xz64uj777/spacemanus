import { describe, expect, it } from 'vitest'
import {
  canServiceRelay,
  completedCount,
  dockingReadiness,
  INITIAL_CAMPAIGN,
  isMissionComplete,
  isMissionUnlocked,
  MISSION_DEFINITIONS,
  MISSION_ORDER,
  nextMission,
  parseCampaign,
  recordMission,
  scaledMissionRange,
} from '../src/game/missions'

describe('Orbital campaign and encounter rules', () => {
  it('unlocks the relay, then the lunar transfer, then the debris run in order', () => {
    const fresh = { ...INITIAL_CAMPAIGN }
    expect(isMissionUnlocked(fresh, 'relay')).toBe(true)
    expect(isMissionUnlocked(fresh, 'lunar')).toBe(false)
    expect(isMissionUnlocked(fresh, 'kessler')).toBe(false)
    expect(recordMission(fresh, 'lunar')).toEqual(fresh)
    expect(recordMission(fresh, 'kessler')).toEqual(fresh)

    const relay = recordMission(fresh, 'relay')
    expect(relay).toEqual({ relayComplete: true, lunarComplete: false, kesslerComplete: false })
    expect(isMissionUnlocked(relay, 'lunar')).toBe(true)
    expect(isMissionUnlocked(relay, 'kessler')).toBe(false)
    expect(recordMission(relay, 'kessler')).toEqual(relay)

    const lunar = recordMission(relay, 'lunar')
    expect(lunar).toEqual({ relayComplete: true, lunarComplete: true, kesslerComplete: false })
    expect(isMissionUnlocked(lunar, 'kessler')).toBe(true)
    expect(completedCount(lunar)).toBe(2)
    expect(nextMission('relay')).toBe('lunar')
    expect(nextMission('lunar')).toBe('kessler')
    expect(nextMission('kessler')).toBeNull()

    const complete = recordMission(lunar, 'kessler')
    expect(isMissionComplete(complete, 'kessler')).toBe(true)
    expect(completedCount(complete)).toBe(MISSION_ORDER.length)
    expect(MISSION_ORDER).toEqual(['relay', 'lunar', 'kessler'])
  })

  it('sanitizes campaign saves and refuses to let a later flag bypass its prerequisites', () => {
    const blank = { relayComplete: false, lunarComplete: false, kesslerComplete: false }
    expect(parseCampaign(null)).toEqual(blank)
    expect(parseCampaign('not-json')).toEqual(blank)
    expect(parseCampaign('{"relayComplete":false,"lunarComplete":true,"kesslerComplete":true}')).toEqual(blank)
    expect(parseCampaign('{"relayComplete":true,"lunarComplete":false,"kesslerComplete":true}')).toEqual({ relayComplete: true, lunarComplete: false, kesslerComplete: false })
    expect(parseCampaign('{"relayComplete":true,"lunarComplete":true}')).toEqual({ relayComplete: true, lunarComplete: true, kesslerComplete: false })
    expect(parseCampaign('{"relayComplete":true,"lunarComplete":true,"kesslerComplete":true}')).toEqual({ relayComplete: true, lunarComplete: true, kesslerComplete: true })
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

  it('puts a damaging debris belt on the third mission only', () => {
    const kessler = MISSION_DEFINITIONS.kessler
    expect(kessler.requiresEva).toBe(false)
    expect(kessler.debris?.count).toBeGreaterThan(0)
    expect(kessler.debris?.spread).toBeGreaterThan(0)
    expect(MISSION_DEFINITIONS.relay.debris).toBeUndefined()
    expect(MISSION_DEFINITIONS.lunar.debris).toBeUndefined()
    expect(kessler.worldTarget).not.toEqual(MISSION_DEFINITIONS.lunar.worldTarget)
    expect(kessler.worldDistance).toBeGreaterThan(MISSION_DEFINITIONS.relay.worldDistance)
  })

  it('requires the EVA astronaut to be within the reachable repair envelope', () => {
    expect(canServiceRelay(4.5)).toBe(true)
    expect(canServiceRelay(4.51)).toBe(false)
    expect(canServiceRelay(Number.NaN)).toBe(false)
  })
})
