import type { DebrisSpec } from './debris'

export type MissionId = 'relay' | 'lunar' | 'kessler'
export type MissionStage = 'approach' | 'docked' | 'eva' | 'complete' | 'failed'
export type CampaignProgress = { relayComplete: boolean; lunarComplete: boolean; kesslerComplete: boolean }

export type MissionDefinition = {
  titleKey: string
  subtitleKey: string
  briefingKey: string
  objectiveKeys: { approach: string; dock: string; eva?: string; repair?: string }
  destinationKey: string
  worldTarget: readonly [number, number, number]
  worldDistance: number
  reportedRangeKm: number
  requiresEva: boolean
  /** Target-relative offset of the EVA service beacon. Unused when `requiresEva` is false. */
  serviceOffset: readonly [number, number, number]
  repairActionKey: string
  repairMessageKey: string
  dockedMessageKey: string
  /** Present only on runs that fly through a debris belt. */
  debris?: DebrisSpec
}

export const MISSION_DEFINITIONS: Record<MissionId, MissionDefinition> = {
  relay: {
    titleKey: 'mission.relay.title',
    subtitleKey: 'mission.relay.subtitle',
    briefingKey: 'mission.relay.briefing',
    destinationKey: 'mission.relay.destination',
    objectiveKeys: {
      approach: 'objective.relay.approach',
      dock: 'objective.relay.dock',
      eva: 'objective.relay.eva',
      repair: 'objective.relay.repair',
    },
    worldTarget: [-8, 1.5, -78],
    worldDistance: 78.5,
    reportedRangeKm: 240,
    requiresEva: true,
    serviceOffset: [8, 3, 0],
    repairActionKey: 'action.repair',
    repairMessageKey: 'message.panelRange',
    dockedMessageKey: 'message.docked',
  },
  lunar: {
    titleKey: 'mission.lunar.title',
    subtitleKey: 'mission.lunar.subtitle',
    briefingKey: 'mission.lunar.briefing',
    destinationKey: 'mission.lunar.destination',
    objectiveKeys: {
      approach: 'objective.lunar.approach',
      dock: 'objective.lunar.dock',
      eva: 'objective.lunar.eva',
      repair: 'objective.lunar.repair',
    },
    worldTarget: [12, 14, -205],
    worldDistance: Math.hypot(12, 14, 205),
    reportedRangeKm: 384_400,
    requiresEva: true,
    serviceOffset: [-6.5, 3.5, -3],
    repairActionKey: 'action.repairLunar',
    repairMessageKey: 'message.packageRange',
    dockedMessageKey: 'message.lunarDocked',
  },
  kessler: {
    titleKey: 'mission.kessler.title',
    subtitleKey: 'mission.kessler.subtitle',
    briefingKey: 'mission.kessler.briefing',
    destinationKey: 'mission.kessler.destination',
    objectiveKeys: {
      approach: 'objective.kessler.approach',
      dock: 'objective.kessler.dock',
    },
    worldTarget: [-28, 8, -168],
    worldDistance: Math.hypot(28, 8, 168),
    reportedRangeKm: 980,
    requiresEva: false,
    // No spacewalk on this run; the EVA-only fields stay inert.
    serviceOffset: [0, 0, 0],
    repairActionKey: 'action.dock',
    repairMessageKey: 'message.outOfRange',
    dockedMessageKey: 'message.docked',
    debris: { count: 30, seed: 0x4b33, speed: 3.4, spread: 24 },
  },
}

export const INITIAL_CAMPAIGN: CampaignProgress = Object.freeze({
  relayComplete: false,
  lunarComplete: false,
  kesslerComplete: false,
})
export const CAMPAIGN_STORAGE_KEY = 'orbital.campaign.v1'

/** Campaign order; each mission unlocks when the previous one is complete. */
export const MISSION_ORDER: readonly MissionId[] = Object.freeze(['relay', 'lunar', 'kessler'])

export function parseCampaign(raw: string | null): CampaignProgress {
  if (!raw) return { ...INITIAL_CAMPAIGN }
  try {
    const data = JSON.parse(raw) as Record<string, unknown>
    const relayComplete = data.relayComplete === true
    const lunarComplete = relayComplete && data.lunarComplete === true
    return {
      relayComplete,
      lunarComplete,
      kesslerComplete: lunarComplete && data.kesslerComplete === true,
    }
  } catch {
    return { ...INITIAL_CAMPAIGN }
  }
}

export function isMissionComplete(progress: CampaignProgress, id: MissionId): boolean {
  return id === 'relay' ? progress.relayComplete : id === 'lunar' ? progress.lunarComplete : progress.kesslerComplete
}

export function completedCount(progress: CampaignProgress): number {
  return MISSION_ORDER.filter(id => isMissionComplete(progress, id)).length
}

export function nextMission(id: MissionId): MissionId | null {
  const index = MISSION_ORDER.indexOf(id)
  return index >= 0 && index < MISSION_ORDER.length - 1 ? MISSION_ORDER[index + 1] : null
}

export function recordMission(progress: CampaignProgress, id: MissionId): CampaignProgress {
  if (!isMissionUnlocked(progress, id)) return progress
  if (id === 'relay') return { ...progress, relayComplete: true }
  if (id === 'lunar') return { ...progress, lunarComplete: true }
  return { ...progress, kesslerComplete: true }
}

export function isMissionUnlocked(progress: CampaignProgress, id: MissionId): boolean {
  const index = MISSION_ORDER.indexOf(id)
  if (index < 0) return false
  if (index === 0) return true
  return isMissionComplete(progress, MISSION_ORDER[index - 1])
}

/**
 * Capture needs range, a safe closing speed and a nose-on attitude.
 * `alignment` is the cosine of the angle between the ship's nose and the collar.
 */
export function dockingReadiness(
  distance: number,
  speed: number,
  alignment: number,
  radius = 10,
  maxSpeed = 7,
  maxAngle = 0.4,
): { inRange: boolean; safeSpeed: boolean; aligned: boolean; ready: boolean } {
  const inRange = Number.isFinite(distance) && distance <= radius
  const safeSpeed = Number.isFinite(speed) && speed <= maxSpeed
  const aligned = Number.isFinite(alignment) && alignment >= Math.cos(maxAngle)
  return { inRange, safeSpeed, aligned, ready: inRange && safeSpeed && aligned }
}

export function scaledMissionRange(distance: number, worldDistance: number, reportedRangeKm: number): number {
  if (!Number.isFinite(distance) || !Number.isFinite(worldDistance) || worldDistance <= 0) return reportedRangeKm
  return Math.max(0, reportedRangeKm * distance / worldDistance)
}

export function canServiceRelay(distance: number, radius = 4.5): boolean {
  return Number.isFinite(distance) && distance <= radius
}
