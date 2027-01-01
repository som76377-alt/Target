import { describe, expect, it } from 'vitest';
import { formatDuration, pauseFocus, remainingAt, resetFocus, startFocus } from '../src/timer';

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