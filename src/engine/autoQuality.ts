import type { FpsCapOption, QualityPreset } from './types';

export interface AutoQualityGovernor {
  enabled: boolean;
  currentPreset: QualityPreset;
  warmupRemainingSec: number;
  cooldownRemainingSec: number;
  consecutiveLowWindows: number;
  sampleFrames: number;
  sampleElapsedSec: number;
}

const STEP_DOWN_ORDER: Record<QualityPreset, QualityPreset | null> = {
  ultra: 'high',
  high: 'medium',
  medium: 'low',
  low: null,
};

export function createAutoQualityGovernor(
  enabled: boolean,
  initialPreset: QualityPreset,
): AutoQualityGovernor {
  return {
    enabled,
    currentPreset: initialPreset,
    warmupRemainingSec: 2.5,
    cooldownRemainingSec: 0,
    consecutiveLowWindows: 0,
    sampleFrames: 0,
    sampleElapsedSec: 0,
  };
}

export function getAutoQualityTargetFloor(fpsCap: FpsCapOption): number {
  if (fpsCap === 30) return 22;
  return 26;
}

export interface AutoQualityStepResult {
  nextPreset: QualityPreset | null;
  measuredFps: number | null;
}

/**
 * Monitors frame intervals in 1-second windows when Auto Graphics is active.
 * Steps quality down gradually (ultra -> high -> medium -> low) only after
 * 3 consecutive low-FPS windows, with an 8-second cooldown between adjustments.
 */
export function stepAutoQualityGovernor(
  gov: AutoQualityGovernor,
  dt: number,
  fpsCap: FpsCapOption,
  isSoftwareGl: boolean,
): AutoQualityStepResult {
  if (!gov.enabled || isSoftwareGl || dt <= 0 || dt > 0.4) {
    return { nextPreset: null, measuredFps: null };
  }

  if (gov.warmupRemainingSec > 0) {
    gov.warmupRemainingSec = Math.max(0, gov.warmupRemainingSec - dt);
    return { nextPreset: null, measuredFps: null };
  }

  if (gov.cooldownRemainingSec > 0) {
    gov.cooldownRemainingSec = Math.max(0, gov.cooldownRemainingSec - dt);
    return { nextPreset: null, measuredFps: null };
  }

  gov.sampleFrames += 1;
  gov.sampleElapsedSec += dt;

  if (gov.sampleElapsedSec < 1.0) {
    return { nextPreset: null, measuredFps: null };
  }

  const avgFps = gov.sampleFrames / gov.sampleElapsedSec;
  gov.sampleFrames = 0;
  gov.sampleElapsedSec = 0;

  const floor = getAutoQualityTargetFloor(fpsCap);
  if (avgFps < floor) {
    gov.consecutiveLowWindows += 1;
    if (gov.consecutiveLowWindows >= 3) {
      const candidate = STEP_DOWN_ORDER[gov.currentPreset];
      gov.consecutiveLowWindows = 0;
      if (candidate) {
        gov.currentPreset = candidate;
        gov.cooldownRemainingSec = 8.0;
        return { nextPreset: candidate, measuredFps: Math.round(avgFps) };
      }
    }
  } else {
    gov.consecutiveLowWindows = 0;
  }

  return { nextPreset: null, measuredFps: Math.round(avgFps) };
}
