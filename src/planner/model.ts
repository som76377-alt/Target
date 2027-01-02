export type TaskStatus = 'inbox' | 'todo' | 'doing' | 'done';
export type Priority = 'low' | 'normal' | 'high';
export type Task = {
  id: string; title: string; notes: string; status: TaskStatus; priority: Priority;
  dueDate: string; scheduledAt: string; reminderAt: string; board: string;
  createdAt: number; updatedAt: number; completedAt: number | null;
};
export type Habit = {
  id: string; name: string; color: string; targetDays: number[];
  createdAt: number; checks: Record<string, boolean>;
};
export type Board = { id: string; name: string; color: string };
export type Session = {
  id: string; startedAt: number; durationMs: number; subject: string;
  questions: number; kind: 'focus' | 'stopwatch'; taskId?: string;
};
export type PlannerData = {
  version: 2; tasks: Task[]; habits: Habit[]; boards: Board[]; sessions: Session[];
};

export const todayKey = (d = new Date()) => {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 10);
};
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
export const defaultData = (): PlannerData => ({
  version: 2,
  tasks: [],
  habits: [{
    id: 'habit-read', name: 'Read / revise', color: '#a2a77b',
    targetDays: [0, 1, 2, 3, 4, 5, 6], createdAt: Date.now(), checks: {}
  }],
  boards: [
    { id: 'board-study', name: 'Study plan', color: '#a2a77b' },
    { id: 'board-personal', name: 'Personal', color: '#c27c61' }
  ],
  sessions: []
});

function readLegacyArray(key: string): Record<string, unknown>[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const value: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value)
      ? value.filter((item): item is Record<string, unknown> =>
          item !== null && typeof item === 'object' && !Array.isArray(item))
      : [];
  } catch {
    return [];
  }
}

function localDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function localDateKey(timestamp: number): string {
  return localDateTime(timestamp).slice(0, 10);
}

function isoTime(value: unknown): string {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp).toISOString() : '';
}

function migrateLegacyTasks(): Task[] {
  const tasks: Task[] = [];

  // The previous Target Planner stored sticky notes and scheduled study blocks
  // separately. Convert both into the new task model without deleting the old keys.
  for (const note of readLegacyArray('target.planner-notes.v1')) {
    const title = typeof note.title === 'string' ? note.title.trim() : '';
    if (!title) continue;
    const createdAtValue = Number(note.createdAt);
    const createdAt = Number.isFinite(createdAtValue) && createdAtValue > 0 ? createdAtValue : Date.now();
    const done = note.done === true;
    const date = typeof note.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(note.date) ? note.date : '';
    tasks.push({
      id: typeof note.id === 'string' && note.id ? note.id : uid(),
      title,
      notes: String(note.body ?? ''),
      status: done ? 'done' : 'todo',
      priority: 'normal',
      dueDate: date,
      scheduledAt: '',
      reminderAt: isoTime(note.reminderAt),
      board: note.kind === 'note' ? 'board-personal' : 'board-study',
      createdAt,
      updatedAt: createdAt,
      completedAt: done ? createdAt : null
    });
  }

  for (const block of readLegacyArray('target.schedule.v2')) {
    const title = typeof block.title === 'string' ? block.title.trim() : '';
    const startsAt = Number(block.startsAt);
    if (!title || !Number.isFinite(startsAt) || startsAt <= 0) continue;
    const duration = Number(block.durationMinutes);
    const durationMinutes = Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
    const subject = typeof block.subject === 'string' ? block.subject : '';
    const done = block.done === true;
    const skipped = block.skipped === true;
    const notes = [
      subject ? 'Subject: ' + subject : '',
      durationMinutes ? 'Planned duration: ' + durationMinutes + ' minutes' : '',
      skipped ? 'Legacy status: skipped' : ''
    ].filter(Boolean).join('\n');
    const reminderAt = block.reminder === true ? isoTime(startsAt - 5 * 60_000) : '';
    tasks.push({
      id: typeof block.id === 'string' && block.id ? block.id : uid(),
      title,
      notes,
      status: done ? 'done' : skipped ? 'inbox' : 'todo',
      priority: 'normal',
      dueDate: localDateKey(startsAt),
      scheduledAt: localDateTime(startsAt),
      reminderAt,
      board: 'board-study',
      createdAt: startsAt,
      updatedAt: startsAt,
      completedAt: done ? startsAt : null
    });
  }

  // Preserve ids and avoid creating duplicates if a legacy export contained repeats.
  return [...new Map(tasks.map(task => [task.id, task])).values()];
}

export function migrateData(raw: unknown): PlannerData {
  const base = defaultData();
  const x = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  if (x.version === 2 && Array.isArray(x.tasks) && Array.isArray(x.habits) &&
      Array.isArray(x.boards) && Array.isArray(x.sessions)) {
    return x as PlannerData;
  }

  const oldSessions = Array.isArray(x.sessions) ? x.sessions as Record<string, unknown>[] : [];
  const legacySessions = readLegacyArray('target.sessions.v1');
  const sourceSessions = oldSessions.length ? oldSessions : legacySessions;
  const tasks = migrateLegacyTasks();
  const sessions: Session[] = sourceSessions
    .filter(session => typeof session.id === 'string')
    .map(session => {
      const oldTask = typeof session.task === 'string' ? session.task : '';
      const taskId = typeof session.taskId === 'string'
        ? session.taskId
        : tasks.find(task => task.title === oldTask)?.id;
      return {
        id: String(session.id),
        startedAt: Number(session.startedAt) || Date.now(),
        durationMs: Number(session.durationMs) || 0,
        subject: String(session.subject || 'Other'),
        questions: Number(session.questions) || 0,
        kind: session.kind === 'stopwatch' ? 'stopwatch' as const : 'focus' as const,
        ...(taskId ? { taskId } : {})
      };
    });

  return { ...base, tasks, sessions };
}

export function readPlanner(): PlannerData {
  try {
    const raw = localStorage.getItem('target.planner.v2');
    return migrateData(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultData();
  }
}
export function writePlanner(data: PlannerData) {
  try {
    localStorage.setItem('target.planner.v2', JSON.stringify({ ...data, version: 2 }));
  } catch {
    /* Keep the app usable if storage is unavailable. */
  }
}
export const dateLabel = (
  key: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }
) => key ? new Intl.DateTimeFormat('en-IN', opts).format(new Date(key + 'T12:00:00')) : 'No date';
export const startOfWeek = (date: Date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};
export const shiftDate = (date: Date, days: number) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};
