export type MissionId = 'relay' | 'lunar'
export type MissionStage = 'approach' | 'docked' | 'eva' | 'complete'
export type CampaignProgress = { relayComplete: boolean; lunarComplete: boolean }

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
  /** Target-relative offset of the EVA service beacon. */
  serviceOffset: readonly [number, number, number]
  repairActionKey: string
  repairMessageKey: string
  dockedMessageKey: string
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
}

export const INITIAL_CAMPAIGN: CampaignProgress = Object.freeze({ relayComplete: false, lunarComplete: false })
export const CAMPAIGN_STORAGE_KEY = 'orbital.campaign.v1'

export function parseCampaign(raw: string | null): CampaignProgress {
  if (!raw) return { ...INITIAL_CAMPAIGN }
  try {
    const data = JSON.parse(raw) as Record<string, unknown>
    return {
      relayComplete: data.relayComplete === true,
      lunarComplete: data.lunarComplete === true && data.relayComplete === true,
    }
  } catch {
    return { ...INITIAL_CAMPAIGN }
  }
}

export function recordMission(progress: CampaignProgress, id: MissionId): CampaignProgress {
  if (id === 'relay') return { ...progress, relayComplete: true }
  if (!progress.relayComplete) return progress
  return { relayComplete: true, lunarComplete: true }
}

export function isMissionUnlocked(progress: CampaignProgress, id: MissionId): boolean {
  return id === 'relay' || progress.relayComplete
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
