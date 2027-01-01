export type FocusState = {
  status: 'idle' | 'running' | 'paused';
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
};

export type IntervalPhase = 'focus' | 'shortBreak' | 'longBreak';

export type IntervalAdvance = {
  phase: IntervalPhase;
  completedFocusRounds: number;
};

export function remainingAt(state: FocusState, now: number): number {
  if (state.status !== 'running' || state.endsAt === null) return Math.max(0, state.remainingMs);
  return Math.max(0, state.endsAt - now);
}

export function startFocus(state: FocusState, now: number): FocusState {
  const remaining = state.status === 'idle' ? state.durationMs : state.remainingMs;
  return { ...state, status: 'running', remainingMs: remaining, endsAt: now + remaining };
}

export function pauseFocus(state: FocusState, now: number): FocusState {
  if (state.status !== 'running') return state;
  return { ...state, status: 'paused', remainingMs: remainingAt(state, now), endsAt: null };
}

export function resetFocus(durationMs: number): FocusState {
  return { status: 'idle', durationMs, remainingMs: durationMs, endsAt: null };
}

/** Advance a guided study cycle without automatically starting the next block. */
export function advanceInterval(
  phase: IntervalPhase,
  completedFocusRounds: number,
  longBreakEvery = 4
): IntervalAdvance {
  if (phase !== 'focus') return { phase: 'focus', completedFocusRounds };
  const nextCount = Math.max(0, completedFocusRounds) + 1;
  const interval = Math.max(1, Math.floor(longBreakEvery));
  return {
    phase: nextCount % interval === 0 ? 'longBreak' : 'shortBreak',
    completedFocusRounds: nextCount
  };
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? [h, m, s].map(v => String(v).padStart(2, '0')).join(':')
    : [m, s].map(v => String(v).padStart(2, '0')).join(':');
}
