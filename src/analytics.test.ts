import { describe, expect, it } from 'vitest';
import { getMonthActivity, getStudyPeriod, getStudyStreaks, localDayKey } from './analytics';

const local = (year: number, month: number, day: number, hour = 12) =>
  new Date(year, month - 1, day, hour).getTime();

describe('study analytics date ranges', () => {
  it('uses calendar-day boundaries for today and the preceding day', () => {
    const now = local(2027, 1, 1, 15);
    const period = getStudyPeriod(now, 'today');
    expect(period.start).toBe(local(2027, 1, 1, 0));
    expect(period.end).toBe(local(2027, 1, 2, 0));
    expect(period.previousStart).toBe(local(2026, 12, 31, 0));
    expect(period.previousEnd).toBe(period.start);
  });

  it('compares exactly seven calendar days with the preceding seven', () => {
    const period = getStudyPeriod(local(2027, 1, 1), 'week');
    expect(period.start).toBe(local(2026, 12, 26, 0));
    expect(period.end).toBe(local(2027, 1, 2, 0));
    expect(period.previousStart).toBe(local(2026, 12, 19, 0));
    expect(period.dayCount).toBe(7);
  });

  it('compares month-to-date with the same number of days last month', () => {
    const period = getStudyPeriod(local(2027, 1, 15), 'month');
    expect(period.previousStart).toBe(local(2026, 12, 1, 0));
    expect(period.previousEnd).toBe(local(2026, 12, 16, 0));
    const monthEnd = getStudyPeriod(local(2027, 3, 31), 'month');
    expect(monthEnd.previousEnd).toBe(local(2027, 3, 1, 0));
  });

  it('returns every date of the current month, including leap days', () => {
    const days = getMonthActivity(local(2028, 2, 10), [
      { startedAt: local(2028, 2, 29), durationMs: 90_000 },
      { startedAt: local(2028, 2, 29, 18), durationMs: 30_000 }
    ]);
    expect(days).toHaveLength(29);
    expect(days[28]).toEqual({ key: '2028-02-29', day: 29, duration: 120_000 });
    expect(days[0].duration).toBe(0);
  });

  it('keeps local date keys stable and calculates current and best streaks', () => {
    const sessions = [1, 2, 3, 6, 7].map(day => ({ startedAt: local(2027, 1, day), durationMs: 60_000 }));
    expect(localDayKey(local(2027, 1, 2))).toBe('2027-01-02');
    expect(getStudyStreaks(sessions, local(2027, 1, 7))).toEqual({ current: 2, best: 3 });
  });

  it('does not claim an active streak after the last studied day has gone stale', () => {
    const sessions = [{ startedAt: local(2027, 1, 1), durationMs: 60_000 }];
    expect(getStudyStreaks(sessions, local(2027, 1, 4))).toEqual({ current: 0, best: 1 });
  });
});
