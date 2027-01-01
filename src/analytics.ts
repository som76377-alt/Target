export type AnalyticsRange = 'today' | 'week' | 'month';
export type StudyRecord = { startedAt: number; durationMs: number };

export function localDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function getStudyPeriod(now: number, range: AnalyticsRange) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  const start = range === 'today' ? todayStart : range === 'week' ? todayStart - 6 * 86400_000 : monthStart;
  const end = todayStart + 86400_000;
  const previousStart = range === 'today' ? start - 86400_000
    : range === 'week' ? start - 7 * 86400_000
      : new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime();
  return {
    start, end, previousStart, previousEnd: start,
    dayCount: range === 'today' ? 1 : range === 'week' ? 7 : new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  };
}

export function getMonthActivity(now: number, sessions: StudyRecord[]) {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const totals = new Map<string, number>();
  sessions.forEach(session => {
    const key = localDayKey(session.startedAt);
    totals.set(key, (totals.get(key) ?? 0) + Math.max(0, session.durationMs));
  });
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(year, month, index + 1);
    const key = localDayKey(day.getTime());
    return { key, day: index + 1, duration: totals.get(key) ?? 0 };
  });
}

export function getStudyStreaks(sessions: StudyRecord[], now: number) {
  const days = Array.from(new Set(sessions.map(session => localDayKey(session.startedAt)))).sort();
  const studied = new Set(days);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);
  if (!studied.has(localDayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
  let current = 0;
  while (studied.has(localDayKey(cursor.getTime()))) {
    current += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  let best = 0;
  let run = 0;
  let previous = 0;
  days.forEach(key => {
    const [year, month, day] = key.split('-').map(Number);
    const timestamp = new Date(year, month - 1, day).getTime();
    run = previous && timestamp - previous === 86400_000 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = timestamp;
  });
  return { current, best };
}
