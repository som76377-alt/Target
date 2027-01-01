import { describe, expect, it } from 'vitest';
import {
  advanceInterval,
  formatDuration,
  pauseFocus,
  remainingAt,
  resetFocus,
  startFocus
} from '../src/timer';

describe('focus timer clock math', () => {
  it('starts against an absolute deadline', () => {
    const state = startFocus(resetFocus(60_000), 10_000);
    expect(remainingAt(state, 25_000)).toBe(45_000);
  });
  it('preserves the exact remaining time when paused', () => {
    const running = startFocus(resetFocus(60_000), 10_000);
    const paused = pauseFocus(running, 34_000);
    expect(paused.status).toBe('paused');
    expect(remainingAt(paused, 90_000)).toBe(36_000);
  });
  it('does not go below zero after a delayed browser tick', () => {
    const running = startFocus(resetFocus(60_000), 10_000);
    expect(remainingAt(running, 90_000)).toBe(0);
  });
  it('formats elapsed time consistently', () => {
    expect(formatDuration(65_100)).toBe('01:06');
    expect(formatDuration(3_661_000)).toBe('01:01:01');
  });
});

describe('guided study intervals', () => {
  it('offers a short break after each of the first three focus rounds', () => {
    let count = 0;
    for (let round = 0; round < 3; round += 1) {
      const next = advanceInterval('focus', count);
      expect(next.phase).toBe('shortBreak');
      count = next.completedFocusRounds;
      expect(advanceInterval('shortBreak', count)).toEqual({
        phase: 'focus',
        completedFocusRounds: count
      });
    }
  });

  it('offers a long break after the fourth completed focus round', () => {
    const next = advanceInterval('focus', 3);
    expect(next).toEqual({ phase: 'longBreak', completedFocusRounds: 4 });
    expect(advanceInterval('longBreak', next.completedFocusRounds)).toEqual({
      phase: 'focus',
      completedFocusRounds: 4
    });
  });

  it('supports a different long-break cadence', () => {
    expect(advanceInterval('focus', 1, 2)).toEqual({
      phase: 'longBreak',
      completedFocusRounds: 2
    });
  });
});
