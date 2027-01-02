import { afterEach, describe, expect, it } from 'vitest';
import { defaultData, migrateData, startOfWeek, shiftDate } from '../src/planner/model';

describe('planner data', () => {
  afterEach(() => localStorage.clear());

  it('creates a versioned empty workspace with starter boards and habit', () => {
    const data = defaultData();
    expect(data.version).toBe(2);
    expect(data.boards.length).toBeGreaterThan(0);
    expect(data.habits).toHaveLength(1);
  });

  it('migrates legacy sessions even when no planner record exists yet', () => {
    localStorage.setItem('target.sessions.v1', JSON.stringify([{
      id: 'old', startedAt: 10, durationMs: 5000, subject: 'Physics',
      questions: 2, kind: 'focus'
    }]));
    const data = migrateData(null);
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0].id).toBe('old');
    expect(data.tasks).toEqual([]);
  });

  it('preserves legacy sticky notes, scheduled blocks, reminders and task links', () => {
    const startsAt = new Date(2027, 0, 3, 10, 30).getTime();
    const reminderAt = new Date(2027, 0, 3, 8, 0).getTime();
    localStorage.setItem('target.planner-notes.v1', JSON.stringify([{
      id: 'note-1', title: 'Revise NLM', body: 'Friction and circular motion',
      kind: 'task', color: 'butter', date: '2027-01-03',
      reminderAt, pinned: true, done: false, createdAt: startsAt - 1000
    }]));
    localStorage.setItem('target.schedule.v2', JSON.stringify([{
      id: 'block-1', title: 'Physics mock', subject: 'Physics', startsAt,
      durationMinutes: 90, reminder: true, done: false, skipped: false, notificationId: 42
    }]));
    localStorage.setItem('target.sessions.v1', JSON.stringify([{
      id: 'session-1', startedAt: startsAt, durationMs: 3_600_000, subject: 'Physics',
      questions: 4, task: 'Physics mock', kind: 'focus'
    }]));

    const data = migrateData(null);
    const note = data.tasks.find(task => task.id === 'note-1');
    const block = data.tasks.find(task => task.id === 'block-1');
    expect(data.tasks).toHaveLength(2);
    expect(note?.title).toBe('Revise NLM');
    expect(note?.notes).toBe('Friction and circular motion');
    expect(note?.dueDate).toBe('2027-01-03');
    expect(note?.reminderAt).toBe(new Date(reminderAt).toISOString());
    expect(block?.dueDate).toBe(block?.scheduledAt.slice(0, 10));
    expect(block?.notes).toContain('Subject: Physics');
    expect(block?.notes).toContain('Planned duration: 90 minutes');
    expect(block?.reminderAt).toBe(new Date(startsAt - 5 * 60_000).toISOString());
    expect(data.sessions[0].taskId).toBe('block-1');
  });

  it('preserves a valid version-two workspace unchanged', () => {
    const data = defaultData();
    data.tasks.push({
      id: 'task', title: 'Revise', notes: '', status: 'todo', priority: 'normal',
      dueDate: '', scheduledAt: '', reminderAt: '', board: 'board-study',
      createdAt: 1, updatedAt: 1, completedAt: null
    });
    expect(migrateData(data).tasks).toHaveLength(1);
  });

  it('starts weeks on Monday and shifts dates by calendar days', () => {
    expect(startOfWeek(new Date('2027-01-02T12:00:00')).getDay()).toBe(1);
    expect(shiftDate(new Date(2027, 0, 2), 1).getDate()).toBe(3);
  });
});
