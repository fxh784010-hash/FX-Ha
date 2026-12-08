export interface AutoSprintState {
  locked: boolean;
  wasInLockZone: boolean;
  holdTimer: number;
}

export function createAutoSprintState(): AutoSprintState {
  return {
    locked: false,
    wasInLockZone: false,
    holdTimer: 0,
  };
}

/**
 * PUBG / Free Fire style Auto-Sprint state machine for mobile virtual joystick:
 * - Pushing stick to the extreme top zone (normY >= 0.85, |normX| <= 0.48) for >= 0.12s activates autoSprint.
 * - Releasing the stick keeps autoSprint locked so player runs forward hands-free.
 * - Touching the stick again or steering in a new direction cancels autoSprint.
 */
export function updateAutoSprintOnStickMove(
  state: AutoSprintState,
  normX: number,
  normY: number,
  dt: number,
  isNewTouchStart: boolean,
): AutoSprintState {
  // Touching the joystick again while auto-sprinting cancels auto-sprint immediately
  if (isNewTouchStart && state.locked) {
    return {
      locked: false,
      wasInLockZone: false,
      holdTimer: 0,
    };
  }

  const mag = Math.hypot(normX, normY);
  const inLockZone = normY >= 0.85 && Math.abs(normX) <= 0.48 && mag >= 0.85;

  // If already locked and user actively steers elsewhere while holding stick, unlock
  if (state.locked && mag > 0.15 && !inLockZone) {
    return {
      locked: false,
      wasInLockZone: false,
      holdTimer: 0,
    };
  }

  if (inLockZone) {
    const nextTimer = state.holdTimer + dt;
    return {
      locked: state.locked || nextTimer >= 0.12,
      wasInLockZone: true,
      holdTimer: nextTimer,
    };
  }

  return {
    locked: state.locked,
    wasInLockZone: false,
    holdTimer: 0,
  };
}

export function updateAutoSprintOnStickRelease(state: AutoSprintState): AutoSprintState {
  // Keep locked state if user released while in lock zone (or already locked)
  return {
    locked: state.locked || state.wasInLockZone,
    wasInLockZone: false,
    holdTimer: 0,
  };
}
