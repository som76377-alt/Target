import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  AlarmClock, ArrowLeft, ArrowRight, CalendarClock, CalendarDays, Check, BookOpen, BrainCircuit, House, StickyNote, Pin, ChevronLeft, ChevronRight,
  ChevronDown, CircleHelp, Clock3, Download, Expand, Flame, History,
  Pause, Play, Plus, RotateCcw, Settings2, Target as TargetIcon, Timer,
  Trash2, X, Zap, BarChart3, Bell, SkipForward, Coffee
} from 'lucide-react';
import { getMonthActivity, getStudyPeriod, getStudyStreaks } from './analytics';
import {
  advanceInterval, formatDuration, pauseFocus, remainingAt, resetFocus, startFocus,
  type FocusState, type IntervalPhase
} from './timer';

type Session = {
  id: string; startedAt: number; durationMs: number; subject: string;
  task: string; questions: number; kind: 'focus' | 'stopwatch' | 'flowtime';
};
type Tab = 'home' | 'clock' | 'planner' | 'syllabus' | 'practice';
type ClockMode = 'timer' | 'intervals' | 'stopwatch' | 'flowtime';
type PlannerNote = { id: string; title: string; body: string; kind: 'task' | 'goal' | 'note'; color: 'butter' | 'sage' | 'lavender' | 'peach'; date: string | null; reminderAt: number | null; pinned: boolean; done: boolean; createdAt: number; };
type ScheduleBlock = {
  id: string; title: string; subject: string; startsAt: number;
  durationMinutes: number; reminder: boolean; done: boolean; skipped: boolean;
  notificationId: number;
};
type Preferences = {
  hour12: boolean; showSeconds: boolean; notifications: boolean;
  sound: boolean; vibration: boolean; keepAwake: boolean;
};
type StopwatchState = { running: boolean; elapsed: number; startedAt: number };
type BreakLog = { id: string; startedAt: number; durationMs: number };
const DEFAULT_SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Other'];
const DEFAULT_PREFS: Preferences = {
  hour12: false, showSeconds: true, notifications: false,
  sound: true, vibration: true, keepAwake: false
};
const TIMER_NOTIFICATION_ID = 91820;
const read = <T,>(key: string, fallback: T): T => {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; }
  catch { return fallback; }
};
const save = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
};
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Device time';
const dateText = (date: Date) => new Intl.DateTimeFormat(undefined, {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
}).format(date);
const clockText = (date: Date, hour12: boolean, seconds: boolean) => new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hour12
}).format(date);
const timeText = (date: Date, hour12: boolean) => new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', hour12
}).format(date);
const isTab = (value: unknown): value is Tab =>
  value === 'home' || value === 'clock' || value === 'planner' || value === 'syllabus' || value === 'practice';
const asDateInput = (value: number) => {
  const date = new Date(value);
  return String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
};
const asTimeInput = (value: number) => {
  const date = new Date(value);
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
};
const sessionId = () => globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random().toString(16).slice(2);

export default function App() {
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<Tab>('home');
  const [mode, setMode] = useState<ClockMode>(() => read('target.clock-mode.v2', 'timer'));
  const [phase, setPhase] = useState<IntervalPhase>(() => read('target.clock-phase.v2', 'focus'));
  const [completedRounds, setCompletedRounds] = useState(() => read('target.interval-rounds.v1', 0));
  const [focus, setFocus] = useState<FocusState>(() => read('target.focus.v1', null) ?? resetFocus(25 * 60_000));
  const [minutes, setMinutes] = useState(() => read('target.focus-minutes.v1', 25));
  const [customMinutes, setCustomMinutes] = useState('30');
  const [shortBreakMinutes, setShortBreakMinutes] = useState(() => read('target.short-break.v1', 5));
  const [longBreakMinutes, setLongBreakMinutes] = useState(() => read('target.long-break.v1', 15));
  const [longBreakEvery, setLongBreakEvery] = useState(() => read('target.long-break-every.v2', 4));
  const [subject, setSubject] = useState(() => read('target.active-subject.v2', 'Physics'));
  const [task, setTask] = useState(() => read('target.active-task.v2', ''));
  const [questions, setQuestions] = useState(() => read('target.active-questions.v2', 0));
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(() => read('target.session-started.v2', null));
  const [breakStartedAt, setBreakStartedAt] = useState<number | null>(() => read('target.break-started.v2', null));
  const [breakLogs, setBreakLogs] = useState<BreakLog[]>(() => read('target.break-logs.v2', []));
  const [stopwatch, setStopwatch] = useState<StopwatchState>(() => read('target.stopwatch.v2', { running: false, elapsed: 0, startedAt: 0 }));
  const [sessions, setSessions] = useState<Session[]>(() => read('target.sessions.v1', []));
  const [subjects, setSubjects] = useState<string[]>(() => read('target.subjects.v2', DEFAULT_SUBJECTS));
  const [schedule, setSchedule] = useState<ScheduleBlock[]>(() => read('target.schedule.v2', []));
  const [plannerNotes, setPlannerNotes] = useState<PlannerNote[]>(() => read('target.planner-notes.v1', []));
  const [selectedPlannerDate, setSelectedPlannerDate] = useState(() => asDateInput(Date.now()));
  const [plannerMonth, setPlannerMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [plannerView, setPlannerView] = useState<'month' | 'week'>('month');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteKind, setNoteKind] = useState<PlannerNote['kind']>('task');
  const [noteColor, setNoteColor] = useState<PlannerNote['color']>('butter');
  const [noteDate, setNoteDate] = useState(asDateInput(Date.now()));
  const [noteHasReminder, setNoteHasReminder] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteReminderTime, setNoteReminderTime] = useState(asTimeInput(Date.now() + 60 * 60_000));
  const [boardFilter, setBoardFilter] = useState<'all' | 'selected'>('all');
  const [prefs, setPrefs] = useState<Preferences>(() => ({ ...DEFAULT_PREFS, ...read('target.preferences.v2', {}) }));
  const [showSettings, setShowSettings] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [blockTitle, setBlockTitle] = useState('');
  const [blockSubject, setBlockSubject] = useState(() => read('target.active-subject.v2', 'Physics'));
  const [blockDate, setBlockDate] = useState(asDateInput(Date.now()));
  const [blockTime, setBlockTime] = useState(asTimeInput(Date.now() + 30 * 60_000));
  const [blockDuration, setBlockDuration] = useState('45');
  const [blockReminder, setBlockReminder] = useState(true);
  const [insightRange, setInsightRange] = useState<'today' | 'week' | 'month'>('week');
  const [selectedHeatmapDate, setSelectedHeatmapDate] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const historyDepth = useRef(0);
  const backHandler = useRef<() => void>(() => undefined);
  const completedAtRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    save('target.focus.v1', focus); save('target.clock-mode.v2', mode); save('target.clock-phase.v2', phase);
    save('target.focus-minutes.v1', minutes); save('target.interval-rounds.v1', completedRounds);
    save('target.short-break.v1', shortBreakMinutes); save('target.long-break.v1', longBreakMinutes);
    save('target.long-break-every.v2', longBreakEvery); save('target.active-subject.v2', subject);
    save('target.active-task.v2', task); save('target.active-questions.v2', questions);
    save('target.session-started.v2', sessionStartedAt); save('target.break-started.v2', breakStartedAt);
    save('target.break-logs.v2', breakLogs); save('target.stopwatch.v2', stopwatch);
    save('target.sessions.v1', sessions); save('target.subjects.v2', subjects);
    save('target.schedule.v2', schedule); save('target.planner-notes.v1', plannerNotes); save('target.preferences.v2', prefs);
  }, [focus, mode, phase, minutes, completedRounds, shortBreakMinutes, longBreakMinutes,
    longBreakEvery, subject, task, questions, sessionStartedAt, breakStartedAt, breakLogs, stopwatch, sessions, subjects, schedule, plannerNotes, prefs]);

  const navigate = useCallback((next: Tab) => {
    if (next === tab) return;
    window.history.pushState({ targetTab: next }, '', window.location.pathname + window.location.search + '#' + next);
    historyDepth.current += 1; setTab(next); setShowSettings(false);
  }, [tab]);
  const goBack = useCallback(() => {
    if (showSettings) { setShowSettings(false); return; }
    if (historyDepth.current > 0) { window.history.back(); return; }
    if (tab !== 'home') {
      setTab('home');
      window.history.replaceState({ targetTab: 'home' }, '', window.location.pathname + window.location.search + '#home');
      return;
    }
    if (Capacitor.isNativePlatform()) void NativeApp.exitApp();
  }, [showSettings, tab]);
  backHandler.current = goBack;
  useEffect(() => {
    const initial = window.location.hash.slice(1);
    if (isTab(initial)) setTab(initial);
    window.history.replaceState({ targetTab: isTab(initial) ? initial : 'home' }, '',
      window.location.pathname + window.location.search + '#' + (isTab(initial) ? initial : 'home'));
    const onPopState = (event: PopStateEvent) => {
      historyDepth.current = Math.max(0, historyDepth.current - 1);
      const destination = (event.state as { targetTab?: unknown } | null)?.targetTab;
      setTab(isTab(destination) ? destination : 'home'); setShowSettings(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let mounted = true;
    const listeners: { remove: () => Promise<void> }[] = [];
    void NativeApp.addListener('backButton', () => backHandler.current()).then(handle => {
      if (mounted) listeners.push(handle); else void handle.remove();
    }).catch(() => undefined);
    void NativeApp.addListener('edgeGesture', event => {
      if (event.phase === 'commit') backHandler.current();
    }).then(handle => {
      if (mounted) listeners.push(handle); else void handle.remove();
    }).catch(() => undefined);
    return () => { mounted = false; for (const listener of listeners) void listener.remove(); };
  }, []);

  const left = remainingAt(focus, now);
  const timerRunning = focus.status === 'running';
  const watchElapsed = stopwatch.elapsed + (stopwatch.running ? now - stopwatch.startedAt : 0);
  const flowIsBreak = mode === 'flowtime' && phase !== 'focus';
  const stopwatchMode = mode === 'stopwatch' || (mode === 'flowtime' && !flowIsBreak);
  const anyClockRunning = timerRunning || stopwatch.running;
  const finishAt = new Date(now + left);
  const totalStudy = useMemo(() => sessions.reduce((sum, item) => sum + item.durationMs, 0), [sessions]);
  const todaySessions = useMemo(() => sessions.filter(item => asDateInput(item.startedAt) === asDateInput(now)), [sessions, now]);
  const todayStudy = todaySessions.reduce((sum, item) => sum + item.durationMs, 0);
  const plannerMonthDays = useMemo(() => {
    const first = new Date(plannerMonth.getFullYear(), plannerMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first); start.setDate(first.getDate() - offset);
    return Array.from({length:42}, (_,i) => { const d = new Date(start); d.setDate(start.getDate()+i); return d; });
  }, [plannerMonth]);
  const plannerWeekDays = useMemo(() => {
    const d = new Date(selectedPlannerDate + 'T12:00:00');
    const offset = (d.getDay()+6)%7; d.setDate(d.getDate()-offset);
    return Array.from({length:7},(_,i)=>{const day=new Date(d);day.setDate(d.getDate()+i);return day;});
  }, [selectedPlannerDate]);
  const selectedNotes = plannerNotes.filter(note => note.date === selectedPlannerDate);
  const visibleNotes = plannerNotes.filter(note => boardFilter === 'all' || note.date === selectedPlannerDate)
    .sort((a,b)=>Number(b.pinned)-Number(a.pinned) || b.createdAt-a.createdAt);
  const plannerDateItems = schedule.filter(item => asDateInput(item.startsAt) === selectedPlannerDate)
    .sort((a,b)=>a.startsAt-b.startsAt);
  const nextBlock = useMemo(() => schedule.filter(item => !item.done && !item.skipped && item.startsAt >= now - item.durationMinutes * 60_000)
    .sort((a, b) => a.startsAt - b.startsAt)[0], [schedule, now]);

  async function cancelTimerNotification() {
    if (!Capacitor.isNativePlatform()) return;
    try { await LocalNotifications.cancel({ notifications: [{ id: TIMER_NOTIFICATION_ID }] }); } catch { /* no pending alert */ }
  }
  async function scheduleTimerNotification(endsAt: number, title: string, body: string) {
    if (!Capacitor.isNativePlatform() || !prefs.notifications) return;
    try {
      let permission = await LocalNotifications.checkPermissions();
      if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions();
      if (permission.display !== 'granted') return;
      await cancelTimerNotification();
      await LocalNotifications.schedule({ notifications: [{
        id: TIMER_NOTIFICATION_ID, title, body,
        schedule: { at: new Date(endsAt), allowWhileIdle: true }
      }] });
    } catch { /* device may not support scheduled notifications */ }
  }
  async function sendFeedback() {
    if (prefs.vibration && Capacitor.isNativePlatform()) {
      try { await Haptics.impact({ style: ImpactStyle.Medium }); } catch { /* optional haptics */ }
    }
    if (prefs.sound) {
      try {
        const AudioContextClass = window.AudioContext;
        if (AudioContextClass) {
          const audio = new AudioContextClass();
          const oscillator = audio.createOscillator(); const gain = audio.createGain();
          oscillator.type = 'sine'; oscillator.frequency.value = 660;
          gain.gain.setValueAtTime(0.0001, audio.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.08, audio.currentTime + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.28);
          oscillator.connect(gain); gain.connect(audio.destination);
          oscillator.start(); oscillator.stop(audio.currentTime + 0.3);
          window.setTimeout(() => void audio.close(), 450);
        }
      } catch { /* optional sound */ }
    }
  }
  function recordBreak(durationMs: number, startedAt?: number) {
    const safeDuration = Math.max(0, Math.round(durationMs));
    if (safeDuration < 1000) return;
    setBreakLogs(old => [{ id: sessionId(), startedAt: startedAt ?? Date.now() - safeDuration, durationMs: safeDuration }, ...old].slice(0, 1000));
  }
  function recordSession(durationMs: number, kind: Session['kind'], startedAt?: number) {
    const safeDuration = Math.max(0, Math.round(durationMs));
    if (safeDuration < 1000) return;
    const finished: Session = {
      id: sessionId(), startedAt: startedAt ?? (Date.now() - safeDuration),
      durationMs: safeDuration, subject, task: task.trim(), questions, kind
    };
    setSessions(old => [finished, ...old].slice(0, 1000));
    setQuestions(0); setTask(''); setSessionStartedAt(null);
  }

  useEffect(() => {
    if (focus.status !== 'running' || left > 0 || completedAtRef.current === focus.endsAt) return;
    completedAtRef.current = focus.endsAt;
    void cancelTimerNotification(); void sendFeedback();
    if ((mode === 'intervals' || mode === 'flowtime') && phase !== 'focus') {
      recordBreak(focus.durationMs, breakStartedAt ?? (Date.now() - focus.durationMs));
      setBreakStartedAt(null);
      setPhase('focus'); setFocus(resetFocus(minutes * 60_000)); return;
    }
    recordSession(focus.durationMs, mode === 'flowtime' ? 'flowtime' : 'focus',
      sessionStartedAt ?? (Date.now() - focus.durationMs));
    if (mode === 'intervals') {
      const next = advanceInterval('focus', completedRounds, longBreakEvery);
      setCompletedRounds(next.completedFocusRounds); setPhase(next.phase);
      const breakLength = next.phase === 'longBreak' ? longBreakMinutes : shortBreakMinutes;
      setFocus(resetFocus(breakLength * 60_000));
    } else setFocus(resetFocus(minutes * 60_000));
  }, [focus.status, focus.endsAt, focus.durationMs, left, mode, phase, minutes,
    completedRounds, longBreakEvery, shortBreakMinutes, longBreakMinutes, sessionStartedAt, breakStartedAt]);

  useEffect(() => {
    if (!prefs.keepAwake || !anyClockRunning || !('wakeLock' in navigator)) {
      if (wakeLockRef.current) { void wakeLockRef.current.release(); wakeLockRef.current = null; }
      return;
    }
    let active = true;
    void navigator.wakeLock.request('screen').then(lock => {
      if (active) wakeLockRef.current = lock; else void lock.release();
    }).catch(() => undefined);
    return () => { active = false; };
  }, [prefs.keepAwake, anyClockRunning]);

  function setPreset(value: number) {
    const safeValue = Math.min(180, Math.max(1, Math.round(value)));
    setMinutes(safeValue); setCustomMinutes(String(safeValue)); setPhase('focus');
    setFocus(resetFocus(safeValue * 60_000)); setSessionStartedAt(null); completedAtRef.current = null;
  }
  function applyCustomDuration() {
    const value = Number(customMinutes);
    if (Number.isFinite(value) && value >= 1 && value <= 180) setPreset(value);
  }
  function applyIntervalPreset(focusLength: number, breakLength: number) {
    setMinutes(focusLength); setCustomMinutes(String(focusLength)); setShortBreakMinutes(breakLength);
    setPhase('focus'); setFocus(resetFocus(focusLength * 60_000)); setSessionStartedAt(null);
  }
  function switchMode(next: ClockMode) {
    if (anyClockRunning || next === mode) return;
    if ((focus.status === 'paused' || stopwatch.elapsed > 0) &&
        !window.confirm('Discard the paused timer and switch modes?')) return;
    void cancelTimerNotification();
    setMode(next); setPhase('focus'); setFocus(resetFocus(minutes * 60_000));
    setStopwatch({ running: false, elapsed: 0, startedAt: 0 });
    setSessionStartedAt(null); completedAtRef.current = null;
  }
  function toggleFocus() {
    const timestamp = Date.now();
    if (focus.status === 'running') {
      setFocus(pauseFocus(focus, timestamp)); void cancelTimerNotification();
    } else {
      const next = startFocus(focus, timestamp); setFocus(next);
      if (phase !== 'focus' && !breakStartedAt) setBreakStartedAt(timestamp);
      if (phase === 'focus' && !sessionStartedAt) setSessionStartedAt(timestamp);
      void scheduleTimerNotification(timestamp + focus.remainingMs,
        phase === 'focus' ? 'Focus block complete' : 'Break finished',
        phase === 'focus' ? 'Your study block has ended.' : 'Your break is complete.');
    }
  }
  function finishFocus() {
    if (!window.confirm('Finish and save this session now?')) return;
    const elapsed = Math.max(0, focus.durationMs - left);
    if (phase === 'focus') recordSession(elapsed, mode === 'flowtime' ? 'flowtime' : 'focus',
      sessionStartedAt ?? (Date.now() - elapsed));
    void cancelTimerNotification();
    if (mode === 'intervals' && phase === 'focus') {
      const next = advanceInterval('focus', completedRounds, longBreakEvery);
      setCompletedRounds(next.completedFocusRounds); setPhase(next.phase);
      setFocus(resetFocus((next.phase === 'longBreak' ? longBreakMinutes : shortBreakMinutes) * 60_000));
    } else { setPhase('focus'); setFocus(resetFocus(minutes * 60_000)); }
    setSessionStartedAt(null); completedAtRef.current = null;
  }
  function discardFocus() {
    if (!window.confirm('Discard this timer session without saving it?')) return;
    void cancelTimerNotification(); setFocus(resetFocus(minutes * 60_000)); setPhase('focus');
    setSessionStartedAt(null); setBreakStartedAt(null); setQuestions(0); setTask(''); completedAtRef.current = null;
  }
  function resetCurrent() {
    if ((timerRunning || focus.status === 'paused') && !window.confirm('Reset this timer and discard its current session?')) return;
    void cancelTimerNotification(); setFocus(resetFocus(minutes * 60_000)); setPhase('focus');
    setSessionStartedAt(null); setBreakStartedAt(null); setQuestions(0); setTask(''); completedAtRef.current = null;
  }
  function toggleStopwatch() {
    const timestamp = Date.now();
    if (stopwatch.running) {
      setStopwatch(current => ({ running: false, elapsed: current.elapsed + timestamp - current.startedAt, startedAt: 0 }));
    } else {
      if (!sessionStartedAt) setSessionStartedAt(timestamp);
      setStopwatch(current => ({ ...current, running: true, startedAt: timestamp }));
    }
  }
  function saveStopwatch() {
    if (watchElapsed < 1000) return;
    recordSession(watchElapsed, mode === 'flowtime' ? 'flowtime' : 'stopwatch', sessionStartedAt ?? (Date.now() - watchElapsed));
    setStopwatch({ running: false, elapsed: 0, startedAt: 0 });
  }
  function resetStopwatch() {
    if (watchElapsed > 0 && !window.confirm('Discard this stopwatch session?')) return;
    setStopwatch({ running: false, elapsed: 0, startedAt: 0 });
    setSessionStartedAt(null); setQuestions(0); setTask('');
  }
  function skipBreak() {
    const elapsed = Math.max(0, focus.durationMs - left);
    recordBreak(elapsed, breakStartedAt ?? (Date.now() - elapsed));
    setBreakStartedAt(null);
    void cancelTimerNotification(); setPhase('focus'); setFocus(resetFocus(minutes * 60_000)); setSessionStartedAt(null);
  }
  function extendBreak() {
    if (phase === 'focus') return;
    const nextRemaining = left + 5 * 60_000;
    setFocus({ ...focus, durationMs: focus.durationMs + 5 * 60_000, remainingMs: nextRemaining, endsAt: timerRunning ? Date.now() + nextRemaining : null });
    if (timerRunning) void scheduleTimerNotification(Date.now() + nextRemaining, 'Break finished', 'Your extended break is complete.');
  }
  function beginFlowBreak() {
    const elapsed = watchElapsed;
    if (elapsed < 60_000) return;
    recordSession(elapsed, 'flowtime', sessionStartedAt ?? Date.now() - elapsed);
    setStopwatch({ running: false, elapsed: 0, startedAt: 0 });
    const rest = Math.min(20, Math.max(5, Math.round(elapsed / 300_000))) * 60_000;
    setPhase('shortBreak'); setFocus(resetFocus(rest)); setSessionStartedAt(null); setBreakStartedAt(null);
  }
  function addSubject() {
    const name = newSubject.trim().slice(0, 32);
    if (!name || subjects.some(item => item.toLowerCase() === name.toLowerCase())) return;
    setSubjects(old => [...old, name]); setSubject(name); setBlockSubject(name); setNewSubject('');
  }
  function addPlannerNote() {
    const title = noteTitle.trim().slice(0,100);
    if (!title) return;
    const reminderAt = noteHasReminder ? new Date(noteDate + 'T' + noteReminderTime).getTime() : null;
    const note: PlannerNote = {
      id: sessionId(), title, body: noteBody.trim().slice(0,1000), kind: noteKind,
      color: noteColor, date: noteDate || null, reminderAt: Number.isFinite(reminderAt) ? reminderAt : null,
      pinned: false, done: false, createdAt: Date.now()
    };
    setPlannerNotes(old => editingNoteId ? old.map(item => item.id === editingNoteId ? {...item,...note,id:item.id,createdAt:item.createdAt} : item) : [note,...old]);
    if (note.reminderAt && note.reminderAt > Date.now() && prefs.notifications && Capacitor.isNativePlatform()) {
      void LocalNotifications.schedule({notifications:[{id:Math.floor(Math.random()*1_000_000_000)+1000,
        title:note.kind==='goal'?'Goal reminder':note.kind==='task'?'Task reminder':'Planner note',
        body:note.title,schedule:{at:new Date(note.reminderAt),allowWhileIdle:true}}]}).catch(()=>undefined);
    }
    setNoteTitle(''); setNoteBody(''); setNoteHasReminder(false); setEditingNoteId(null);
  }
  function movePlannerNote(note: PlannerNote, date: string | null) {
    setPlannerNotes(old=>old.map(item=>item.id===note.id?{...item,date}:item));
  }
  function deletePlannerNote(note: PlannerNote) {
    setPlannerNotes(old=>old.filter(item=>item.id!==note.id));
  }
  function changePlannerMonth(delta: number) {
    if (plannerView === 'week') {
      const day = new Date(selectedPlannerDate + 'T12:00:00'); day.setDate(day.getDate() + delta * 7);
      const key = asDateInput(day.getTime()); setSelectedPlannerDate(key); setNoteDate(key); setBlockDate(key);
      setPlannerMonth(new Date(day.getFullYear(), day.getMonth(), 1));
      return;
    }
    setPlannerMonth(old=>new Date(old.getFullYear(),old.getMonth()+delta,1));
  }
  function addScheduleBlock() {
    const startsAt = new Date(blockDate + 'T' + blockTime).getTime();
    const duration = Math.min(240, Math.max(5, Number(blockDuration) || 45));
    if (!blockTitle.trim() || !Number.isFinite(startsAt)) return;
    const id = sessionId(); const notificationId = Math.floor(Math.random() * 1_000_000_000) + 1000;
    const item: ScheduleBlock = {
      id, title: blockTitle.trim(), subject: blockSubject, startsAt, durationMinutes: duration,
      reminder: blockReminder, done: false, skipped: false, notificationId
    };
    setSchedule(old => [...old, item].sort((a, b) => a.startsAt - b.startsAt)); setBlockTitle('');
    if (blockReminder && prefs.notifications && Capacitor.isNativePlatform() && startsAt - 5 * 60_000 > Date.now()) {
      void LocalNotifications.schedule({ notifications: [{
        id: notificationId, title: 'Study block coming up', body: item.subject + ': ' + item.title,
        schedule: { at: new Date(startsAt - 5 * 60_000), allowWhileIdle: true }
      }] }).catch(() => undefined);
    }
  }
  function deleteScheduleBlock(item: ScheduleBlock) {
    setSchedule(old => old.filter(block => block.id !== item.id));
    if (Capacitor.isNativePlatform()) void LocalNotifications.cancel({ notifications: [{ id: item.notificationId }] }).catch(() => undefined);
  }
  function startBlock(item: ScheduleBlock) {
    setSubject(item.subject); setTask(item.title); setPreset(Math.min(180, item.durationMinutes));
    setMode('timer'); setTab('clock');
    window.history.pushState({ targetTab: 'clock' }, '', window.location.pathname + window.location.search + '#clock');
    historyDepth.current += 1;
  }
  function postponeBlock(item: ScheduleBlock, minutesLater: number) {
    const updated = { ...item, startsAt: item.startsAt + minutesLater * 60_000 };
    setSchedule(old => old.map(block => block.id === item.id ? updated : block).sort((a,b)=>a.startsAt-b.startsAt));
    if (Capacitor.isNativePlatform() && item.reminder && prefs.notifications) {
      void LocalNotifications.cancel({ notifications: [{ id: item.notificationId }] }).catch(() => undefined);
      if (updated.startsAt - 5 * 60_000 > Date.now()) void LocalNotifications.schedule({ notifications: [{
        id: item.notificationId, title: 'Study block coming up', body: updated.subject + ': ' + updated.title,
        schedule: { at: new Date(updated.startsAt - 5 * 60_000), allowWhileIdle: true }
      }] }).catch(() => undefined);
    }
  }
  function exportData() {
    const storage: Record<string, string> = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith('target.')) {
        const value = localStorage.getItem(key);
        if (value !== null) storage[key] = value;
      }
    }
    const data = { app: 'Target', version: 3, exportedAt: new Date().toISOString(), storage };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = 'target-full-backup-' + asDateInput(now) + '.json'; link.click(); URL.revokeObjectURL(url);
  }
  function restoreData(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result)) as {
          app?: string; version?: number; storage?: Record<string, unknown>;
          sessions?: Session[]; breakLogs?: BreakLog[]; schedule?: ScheduleBlock[]; subjects?: string[]; prefs?: Preferences;
        };
        if (data.app === 'Target' && data.version === 3 && data.storage && typeof data.storage === 'object' && !Array.isArray(data.storage)) {
          const entries = Object.entries(data.storage);
          if (!entries.length || entries.some(([key, value]) => !key.startsWith('target.') || typeof value !== 'string')) throw new Error('Invalid backup');
          if (!window.confirm('Restore all Target data from this backup? Current Target data will be replaced.')) return;
          for (let index = localStorage.length - 1; index >= 0; index -= 1) {
            const key = localStorage.key(index);
            if (key?.startsWith('target.')) localStorage.removeItem(key);
          }
          for (const [key, value] of entries) localStorage.setItem(key, value as string);
          window.location.reload();
          return;
        }
        // Keep compatibility with older version-2 clock-only backups.
        if (!Array.isArray(data.sessions) || !Array.isArray(data.schedule) || !Array.isArray(data.subjects)) throw new Error('Invalid backup');
        if (!window.confirm('Replace this device saved clock history and schedule with this backup?')) return;
        setSessions(data.sessions); setBreakLogs(Array.isArray(data.breakLogs) ? data.breakLogs : []); setSchedule(data.schedule); setSubjects(data.subjects);
        if (data.prefs) setPrefs({ ...DEFAULT_PREFS, ...data.prefs });
      } catch { window.alert('This file is not a valid Target backup.'); }
    };
    reader.readAsText(file);
  }
  async function toggleNotifications(enabled: boolean) {
    if (!enabled) { setPrefs(old => ({ ...old, notifications: false })); return; }
    if (Capacitor.isNativePlatform()) {
      try {
        let permission = await LocalNotifications.checkPermissions();
        if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions();
        setPrefs(old => ({ ...old, notifications: permission.display === 'granted' }));
      } catch { setPrefs(old => ({ ...old, notifications: false })); }
    } else if ('Notification' in window) {
      const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      setPrefs(old => ({ ...old, notifications: permission === 'granted' }));
    }
  }
  async function requestExactAlarms() {
    if (!Capacitor.isNativePlatform()) return;
    try { await LocalNotifications.changeExactNotificationSetting(); } catch { /* device settings may be unavailable */ }
  }
  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) { await document.documentElement.requestFullscreen(); setFullscreen(true); }
      else { await document.exitFullscreen(); setFullscreen(false); }
    } catch { /* fullscreen may be blocked */ }
  }
  function updatePreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPrefs(old => ({ ...old, [key]: value }));
  }

  const phaseTitle = mode === 'intervals' || flowIsBreak
    ? phase === 'focus' ? 'FOCUS BLOCK' : phase === 'shortBreak' ? 'SHORT BREAK' : 'LONG BREAK'
    : mode === 'flowtime' ? 'FLOWTIME' : 'COUNTDOWN';
  const phaseAction = focus.status === 'paused' ? 'Resume'
    : mode === 'intervals' && phase !== 'focus' ? 'Start break' : 'Start focus';
  const period = getStudyPeriod(now, insightRange);
  const { start: periodStart, end: periodEnd, previousStart, previousEnd, dayCount } = period;
  const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();
  const monthStartDate = new Date(now); monthStartDate.setDate(1); monthStartDate.setHours(0, 0, 0, 0);
  const insightSessions = sessions.filter(item => item.startedAt >= periodStart && item.startedAt < periodEnd);
  const previousSessions = sessions.filter(item => item.startedAt >= previousStart && item.startedAt < previousEnd);
  const insightTotal = insightSessions.reduce((sum, item) => sum + item.durationMs, 0);
  const previousTotal = previousSessions.reduce((sum, item) => sum + item.durationMs, 0);
  const insightQuestions = insightSessions.reduce((sum, item) => sum + item.questions, 0);
  const previousQuestions = previousSessions.reduce((sum, item) => sum + item.questions, 0);
  const subjectTotals = Array.from(new Set([...subjects, ...insightSessions.map(item => item.subject)]))
    .map(name => ({ name, duration: insightSessions.filter(item => item.subject === name).reduce((sum, item) => sum + item.durationMs, 0) }))
    .filter(item => item.duration > 0).sort((a, b) => b.duration - a.duration);
  const maxSubjectDuration = Math.max(1, ...subjectTotals.map(item => item.duration));
  const subjectColors = ['#c5f36b', '#a994f4', '#79c7ee', '#f0b66b', '#e58fa7', '#8ed4b7', '#d1b5ef'];
  let donutCursor = 0;
  const donutStops = subjectTotals.map((item, index) => {
    const start = donutCursor; donutCursor += insightTotal ? item.duration / insightTotal * 100 : 0;
    return subjectColors[index % subjectColors.length] + ' ' + start + '% ' + donutCursor + '%';
  });
  const subjectDonut = subjectTotals.length ? 'conic-gradient(' + donutStops.join(',') + ')' : 'conic-gradient(#343b30 0% 100%)';
  const dayBars = Array.from({ length: dayCount }, (_, index) => {
    const day = new Date(periodStart); day.setDate(day.getDate() + index);
    const start = day.getTime(); const nextDay = new Date(day); nextDay.setDate(nextDay.getDate() + 1); const end = nextDay.getTime();
    return { key: asDateInput(start), label: insightRange === 'month' ? String(day.getDate()) : day.toLocaleDateString(undefined, { weekday: 'short' }),
      duration: insightSessions.filter(item => item.startedAt >= start && item.startedAt < end).reduce((sum, item) => sum + item.durationMs, 0) };
  });
  const maxDayDuration = Math.max(1, ...dayBars.map(item => item.duration));
  const monthDays = getMonthActivity(now, sessions);
  const heatmapMax = Math.max(1, ...monthDays.map(item => item.duration));
  const calendarCells: ({ key: string; day: number; duration: number; level: number } | null)[] = [
    ...Array.from({ length: monthStartDate.getDay() }, () => null),
    ...monthDays.map(item => ({ ...item, level: item.duration === 0 ? 0 : Math.min(4, Math.ceil(item.duration / heatmapMax * 4)) }))
  ];
  const selectedDayKey = selectedHeatmapDate ?? asDateInput(now);
  const selectedDaySessions = sessions.filter(item => asDateInput(item.startedAt) === selectedDayKey);
  const selectedDayDuration = selectedDaySessions.reduce((sum, item) => sum + item.durationMs, 0);
  const plannedMs = schedule.filter(item => !item.skipped && item.startsAt >= periodStart && item.startsAt < periodEnd)
    .reduce((sum, item) => sum + item.durationMinutes * 60_000, 0);
  const averageMs = insightSessions.length ? insightTotal / insightSessions.length : 0;
  const activeDays = new Set(insightSessions.map(item => asDateInput(item.startedAt))).size;
  const elapsedDays = insightRange === 'month' ? new Date(now).getDate() : dayCount;
  const breakTotal = breakLogs.filter(item => item.startedAt >= periodStart && item.startedAt < periodEnd)
    .reduce((sum, item) => sum + item.durationMs, 0);
  const periodLabel = insightRange === 'today' ? 'previous day' : insightRange === 'week' ? 'previous 7 days' : 'same days last month';
  const comparison = (current: number, previous: number, suffix = '') => previous === 0
    ? (current > 0 ? 'New activity' : 'No change') : (current >= previous ? '+' : '') +
      (Math.round((current - previous) / previous * 100)) + '%' + suffix + ' vs ' + periodLabel;
  const { current: currentStreak, best: bestStreak } = getStudyStreaks(sessions, now);
  const weekdayTotals = Array.from({ length: 7 }, (_, weekday) => {
    let total = 0;
    sessions.forEach(item => { const date = new Date(item.startedAt); if (date.getDay() === weekday && item.startedAt >= todayStartMs - 56 * 86400_000 && item.startedAt < periodEnd) total += item.durationMs; });
    return { label: new Date(2024, 0, 7 + weekday).toLocaleDateString(undefined, { weekday: 'short' }), duration: total / 8 };
  });
  const maxWeekday = Math.max(1, ...weekdayTotals.map(item => item.duration));

  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('home')} aria-label="Go to clock home"><span className="brand-mark"><TargetIcon size={21}/></span><span>target</span></button>
      <div className="side-label">YOUR STUDY SPACE</div>
      <nav className="desktop-nav" aria-label="Main navigation">
        <button className={tab === 'home' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('home')}><House size={18}/>Home</button>
        <button className={tab === 'planner' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('planner')}><CalendarDays size={18}/>Planner</button>
        <button className={tab === 'clock' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('clock')}><Timer size={18}/>Clock</button>
        <button className={tab === 'syllabus' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('syllabus')}><BookOpen size={18}/>Syllabus</button>
        <button className={tab === 'practice' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('practice')}><BrainCircuit size={18}/>Practice</button>
      </nav>
      <div className="sidebar-bottom"><span className="offline-dot"/>Offline ready</div>
    </aside>
    <main className="main">
      <header className="topbar">
        <button className="mobile-brand" onClick={() => navigate('home')}><span className="brand-mark"><TargetIcon size={19}/></span>target</button>
        <div className="top-date">{dateText(new Date(now))}</div>
        <button className="icon-btn" aria-label="Clock settings" onClick={() => setShowSettings(true)}><Settings2 size={19}/></button>
      </header>

      {tab === 'home' && <section className="page">
        <div className="welcome-row"><div><div className="eyebrow">YOUR STUDY SPACE</div><h1>Home</h1></div><button className="primary small" onClick={() => navigate('clock')}><Play size={15} fill="currentColor"/> Start studying</button></div>
        <div className="clock-card"><div className="clock-left"><div className="eyebrow light">LOCAL TIME · {timeZone()}</div><div className="live-clock">{clockText(new Date(now), prefs.hour12, prefs.showSeconds)}</div><div className="clock-date">{dateText(new Date(now))}</div></div><div className="clock-symbol"><Clock3 size={34}/></div></div>
        <div className="stats-grid">
          <div className="stat-card"><div className="stat-head"><span>TODAY'S STUDY</span><Clock3 size={16}/></div><strong>{formatDuration(todayStudy)}</strong><small>Saved focus time</small></div>
          <div className="stat-card"><div className="stat-head"><span>SESSIONS</span><Flame size={16}/></div><strong>{todaySessions.length}</strong><small>Today</small></div>
          <div className="stat-card"><div className="stat-head"><span>QUESTIONS</span><Check size={16}/></div><strong>{todaySessions.reduce((sum, item) => sum + item.questions, 0)}</strong><small>Logged today</small></div>
        </div>
        {nextBlock && <div className="next-block-card"><div className="next-block-top"><span className="eyebrow">UP NEXT</span><span className="count-pill">{nextBlock.startsAt <= now ? 'Scheduled now' : 'In ' + formatDuration(nextBlock.startsAt - now)}</span></div><h2>{nextBlock.title}</h2><p>{nextBlock.subject} · {timeText(new Date(nextBlock.startsAt), prefs.hour12)} · {nextBlock.durationMinutes} min</p><button className="primary small" onClick={() => startBlock(nextBlock)}><Play size={14} fill="currentColor"/> Start block</button></div>}
        <div className="section-heading"><div><div className="eyebrow">CLOCK MODES</div><h2>Choose how to time your study</h2></div></div>
        <div className="tool-grid">
          <button className="tool-card" onClick={() => { switchMode('timer'); navigate('clock'); }}><span className="tool-icon lime"><Timer size={21}/></span><span><b>Countdown timer</b><small>Set a focused study duration</small></span><ArrowRight size={17}/></button>
          <button className="tool-card" onClick={() => { switchMode('intervals'); navigate('clock'); }}><span className="tool-icon violet"><CalendarClock size={21}/></span><span><b>Study intervals</b><small>Focus blocks with planned breaks</small></span><ArrowRight size={17}/></button>
          <button className="tool-card" onClick={() => { switchMode('flowtime'); navigate('clock'); }}><span className="tool-icon blue"><Zap size={21}/></span><span><b>Flowtime</b><small>Study at your own pace</small></span><ArrowRight size={17}/></button>
          <button className="tool-card" onClick={() => { switchMode('stopwatch'); navigate('clock'); }}><span className="tool-icon blue"><AlarmClock size={21}/></span><span><b>Stopwatch</b><small>Measure open-ended study time</small></span><ArrowRight size={17}/></button>
        </div>
        <div className="section-heading recent-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h2>Latest sessions</h2></div><span className="count-pill">Progress below</span></div>
        {sessions.length === 0 ? <div className="empty-state"><History size={22}/><span>No sessions recorded yet</span></div> : <SessionList sessions={sessions.slice(0, 3)} onDelete={id => setSessions(old => old.filter(item => item.id !== id))}/>}
      </section>}

      {tab === 'clock' && <section className="page focus-page">
        <div className="welcome-row"><div className="page-title-group"><button className="back-btn" onClick={goBack}><ArrowLeft size={17}/><span>Back</span></button><div><div className="eyebrow">CLOCK MODES</div><h1>Study timer</h1></div></div>
          <div className="mode-switch" role="group" aria-label="Clock mode">
            <button className={mode === 'timer' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'timer'} onClick={() => switchMode('timer')}>Timer</button>
            <button className={mode === 'intervals' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'intervals'} onClick={() => switchMode('intervals')}>Intervals</button>
            <button className={mode === 'flowtime' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'flowtime'} onClick={() => switchMode('flowtime')}>Flowtime</button>
            <button className={mode === 'stopwatch' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'stopwatch'} onClick={() => switchMode('stopwatch')}>Stopwatch</button>
          </div>
        </div>
        <div className="focus-layout">
          <div className="timer-card">
            {!stopwatchMode ? <>
              <div className="timer-top"><span className="live-tag"><span/> {timerRunning ? 'RUNNING' : focus.status === 'paused' ? 'PAUSED' : ((mode === 'intervals' && phase !== 'focus') || flowIsBreak) ? 'BREAK READY' : 'READY'}</span><span className="timer-label">{phaseTitle}</span></div>
              <div className="timer-ring" style={{'--progress': Math.max(0, Math.min(1, 1 - left / Math.max(1, focus.durationMs))) * 100 + '%'} as React.CSSProperties}><div className="ring-inner"><div className="timer-value">{formatDuration(left)}</div><div className="timer-caption">REMAINING</div></div></div>
              <div className="timer-subline"><span>{timerRunning ? 'Ends at' : 'Would end at'} {timeText(finishAt, prefs.hour12)}</span>{mode === 'intervals' && <span>Round {completedRounds % longBreakEvery + 1} of {longBreakEvery}</span>}</div>
              {mode === 'timer' && <div className="preset-row">{[15,25,45,60].map(value=><button key={value} className={minutes === value ? 'preset active' : 'preset'} disabled={timerRunning || focus.status === 'paused'} aria-pressed={minutes === value} onClick={()=>setPreset(value)}>{value} min</button>)}</div>}
              {(mode === 'intervals' || flowIsBreak) && <div className="cycle-summary"><span className="cycle-dot active"/><span className="cycle-text">Focus {minutes}m</span><span className="cycle-divider"/><span className="cycle-dot break"/><span className="cycle-text active">Break {phase === 'longBreak' ? longBreakMinutes : shortBreakMinutes}m</span></div>}
              <div className="timer-actions"><button className="primary main-action" onClick={toggleFocus}>{timerRunning ? <><Pause size={17} fill="currentColor"/> Pause</> : <><Play size={17} fill="currentColor"/> {phaseAction}</>}</button><button className="secondary" onClick={resetCurrent} aria-label="Reset timer"><RotateCcw size={18}/></button></div>
              {(timerRunning || focus.status === 'paused') && phase === 'focus' && <button className="finish-session-btn" onClick={finishFocus}><Check size={15}/> Finish and save session</button>}
              {(timerRunning || focus.status === 'paused') && <button className="discard-session-btn" onClick={discardFocus}>Discard session</button>}
              {phase !== 'focus' && <div className="break-actions"><button className="secondary" onClick={skipBreak}><SkipForward size={15}/> Skip break</button><button className="secondary" onClick={extendBreak}><Plus size={15}/> Add 5 min</button></div>}
              {mode === 'intervals' && phase === 'shortBreak' && focus.status === 'idle' && <p className="phase-hint">Your focus block is complete. Start your break when ready.</p>}
            </> : <>
              <div className="timer-top"><span className="live-tag"><span/> {stopwatch.running ? 'RUNNING' : watchElapsed > 0 ? 'PAUSED' : 'READY'}</span><span className="timer-label">{mode === 'flowtime' ? 'FLOWTIME' : 'STOPWATCH'}</span></div>
              <div className="stopwatch-face"><div className="stopwatch-value">{formatDuration(watchElapsed)}</div><div className="timer-caption">ELAPSED TIME</div></div>
              <div className="timer-subline"><span>Counts actual elapsed time</span><span>Open-ended</span></div>
              <div className="timer-actions stopwatch-actions"><button className="primary main-action" onClick={toggleStopwatch}>{stopwatch.running ? <><Pause size={17} fill="currentColor"/> Pause</> : <><Play size={17} fill="currentColor"/> {watchElapsed ? 'Resume' : 'Start'}</>}</button><button className="secondary" onClick={resetStopwatch} aria-label="Reset stopwatch"><RotateCcw size={18}/></button>{!stopwatch.running && watchElapsed > 0 && <button className="secondary save-btn" onClick={saveStopwatch}><Check size={17}/> Save</button>}</div>
              {mode === 'flowtime' && watchElapsed >= 60_000 && <button className="finish-session-btn" onClick={beginFlowBreak}><Coffee size={15}/> Finish focus and take a break</button>}
              {mode === 'stopwatch' && watchElapsed > 0 && !stopwatch.running && <button className="finish-session-btn" onClick={saveStopwatch}><Check size={15}/> Finish and save session</button>}
            </>}
            <div className="timer-utility-row"><button className="text-btn" onClick={toggleFullscreen}><Expand size={15}/>{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</button><span>Session is saved on this device</span></div>
          </div>
          <div className="focus-side">
            <div className="panel"><div className="panel-title">SESSION SETUP <ChevronDown size={15}/></div>
              <label className="field-label" htmlFor="subject">Subject</label><select id="subject" value={subject} disabled={anyClockRunning} onChange={event=>setSubject(event.target.value)}>{subjects.map(item=><option key={item}>{item}</option>)}</select>
              <label className="field-label task-label" htmlFor="study-task">What are you working on?</label><input id="study-task" className="task-input" value={task} disabled={anyClockRunning} onChange={event=>setTask(event.target.value)} maxLength={100} placeholder="e.g. Rotational motion practice"/>
              <div className="question-row"><div><label className="field-label">Questions solved</label><small>Count as you work</small></div><div className="stepper"><button aria-label="Decrease questions" onClick={()=>setQuestions(value=>Math.max(0,value-1))}>−</button><b>{questions}</b><button aria-label="Increase questions" onClick={()=>setQuestions(value=>value+1)}>+</button></div></div>
              <div className="save-note"><Check size={15}/> Session context is restored if the app closes.</div>
            </div>
            {mode !== 'stopwatch' && mode !== 'flowtime' && <div className="panel"><div className="panel-title">{mode === 'intervals' ? 'INTERVAL PLAN' : 'DURATION'} <Timer size={15}/></div>
              {mode === 'intervals' ? <>
                <div className="field-label">Study and short-break presets</div><div className="interval-presets">
                  <button className={minutes===12&&shortBreakMinutes===3?'interval-preset active':'interval-preset'} disabled={anyClockRunning||focus.status==='paused'} onClick={()=>applyIntervalPreset(12,3)}><b>12 / 3</b><small>Short blocks</small></button>
                  <button className={minutes===24&&shortBreakMinutes===6?'interval-preset active':'interval-preset'} disabled={anyClockRunning||focus.status==='paused'} onClick={()=>applyIntervalPreset(24,6)}><b>24 / 6</b><small>Balanced</small></button>
                  <button className={minutes===25&&shortBreakMinutes===5?'interval-preset active':'interval-preset'} disabled={anyClockRunning||focus.status==='paused'} onClick={()=>applyIntervalPreset(25,5)}><b>25 / 5</b><small>Classic</small></button>
                </div>
                <div className="duration-fields"><label><span>Focus minutes</span><input type="number" min="1" max="180" value={customMinutes} disabled={anyClockRunning||focus.status==='paused'} onChange={event=>setCustomMinutes(event.target.value)}/></label><label><span>Short break</span><input type="number" min="1" max="30" value={shortBreakMinutes} disabled={anyClockRunning} onChange={event=>setShortBreakMinutes(Math.min(30,Math.max(1,Number(event.target.value)||1)))}/></label><label><span>Long break</span><input type="number" min="1" max="60" value={longBreakMinutes} disabled={anyClockRunning} onChange={event=>setLongBreakMinutes(Math.min(60,Math.max(1,Number(event.target.value)||1)))}/></label></div>
                <div className="duration-fields one-field"><label><span>Long break after focus blocks</span><input type="number" min="2" max="12" value={longBreakEvery} disabled={anyClockRunning} onChange={event=>setLongBreakEvery(Math.min(12,Math.max(2,Number(event.target.value)||4)))}/></label></div>
                <button className="apply-duration" disabled={anyClockRunning||focus.status==='paused'} onClick={applyCustomDuration}>Apply focus duration</button><p className="interval-note">Breaks are optional. The next focus block only starts when you choose it.</p>
              </> : <>
                <div className="field-label">Quick durations</div><div className="preset-row setting-presets">{[15,25,45,60].map(value=><button key={value} className={minutes===value?'preset active':'preset'} disabled={anyClockRunning||focus.status==='paused'} onClick={()=>setPreset(value)}>{value}m</button>)}</div>
                <div className="custom-duration"><label className="field-label" htmlFor="custom-minutes">Custom minutes (1–180)</label><div className="custom-duration-row"><input id="custom-minutes" type="number" min="1" max="180" value={customMinutes} disabled={anyClockRunning||focus.status==='paused'} onChange={event=>setCustomMinutes(event.target.value)}/><button className="apply-duration" disabled={anyClockRunning||focus.status==='paused'} onClick={applyCustomDuration}>Apply</button></div></div>
              </>}
            </div>}
            <div className="panel quick-panel"><button className="quick-row" onClick={()=>navigate('planner')}><CalendarDays size={17}/> Today's planner <ArrowRight size={15}/></button><button className="quick-row" onClick={()=>navigate('home')}><BarChart3 size={17}/> Study insights <ArrowRight size={15}/></button><button className="quick-row" onClick={()=>setShowSettings(true)}><Settings2 size={17}/> Clock preferences <ArrowRight size={15}/></button></div>
          </div>
        </div>
      </section>}

      {tab === 'planner' && <section className="page planner-page">
        <div className="welcome-row"><div className="page-title-group"><button className="back-btn" onClick={goBack}><ArrowLeft size={17}/><span>Back</span></button><div><div className="eyebrow">YOUR SPACE TO THINK AHEAD</div><h1>Planner</h1></div></div><span className="count-pill">{plannerNotes.filter(note=>!note.done).length + schedule.filter(item=>!item.done&&!item.skipped).length} open plans</span></div>
        <div className="planner-calendar panel">
          <div className="planner-calendar-head"><div><div className="eyebrow">YOUR CALENDAR</div><h2>{plannerView==='month'?plannerMonth.toLocaleDateString(undefined,{month:'long',year:'numeric'}):plannerWeekDays[0].toLocaleDateString(undefined,{day:'numeric',month:'short'})+' – '+plannerWeekDays[6].toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</h2></div><div className="calendar-tools"><button className="icon-btn" aria-label="Previous month" onClick={()=>changePlannerMonth(-1)}><ChevronLeft size={18}/></button><button className="text-btn today-btn" onClick={()=>{const today=asDateInput(Date.now());setSelectedPlannerDate(today);setNoteDate(today);setPlannerMonth(new Date(new Date().getFullYear(),new Date().getMonth(),1));}}>Today</button><button className="icon-btn" aria-label="Next month" onClick={()=>changePlannerMonth(1)}><ChevronRight size={18}/></button></div></div>
          <div className="calendar-view-switch"><button className={plannerView==='month'?'selected':''} onClick={()=>setPlannerView('month')}>Month</button><button className={plannerView==='week'?'selected':''} onClick={()=>setPlannerView('week')}>Week</button></div>
          <div className="calendar-grid">
            {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><div className="calendar-weekday" key={day}>{day}</div>)}
            {(plannerView==='month'?plannerMonthDays:plannerWeekDays).map(day=>{
              const key=asDateInput(day.getTime()); const inMonth=day.getMonth()===plannerMonth.getMonth();
              const count=plannerNotes.filter(note=>note.date===key&&!note.done).length + schedule.filter(item=>asDateInput(item.startsAt)===key&&!item.done&&!item.skipped).length;
              return <button key={key} className={'calendar-day '+(key===selectedPlannerDate?'chosen ':'')+(key===asDateInput(now)?'today ':'')+(!inMonth&&plannerView==='month'?'muted':'')} onClick={()=>{setSelectedPlannerDate(key);setNoteDate(key);setBlockDate(key);if(plannerView==='week'||!inMonth)setPlannerMonth(new Date(day.getFullYear(),day.getMonth(),1));}}>
                <span>{day.getDate()}</span>{count>0&&<i className="calendar-dots">{Array.from({length:Math.min(3,count)},(_,i)=><b key={i}/>)}</i>}
              </button>;
            })}
          </div>
          <div className="calendar-foot"><span><i className="calendar-key-dot"/> Planned items</span><span>{dateText(new Date(selectedPlannerDate+'T12:00:00'))}</span></div>
        </div>
        <div className="planner-daybar"><div><div className="eyebrow">SELECTED DAY</div><h2>{new Date(selectedPlannerDate+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</h2><small>{selectedNotes.length + plannerDateItems.length} planned items</small></div><button className="secondary" onClick={()=>{setBlockDate(selectedPlannerDate);document.getElementById('block-title')?.focus();}}><Plus size={15}/> Add to day</button></div>
        <div className="planner-layout">
          <div className="panel planner-form"><div className="panel-title">SCHEDULE A STUDY BLOCK <CalendarClock size={16}/></div>
            <label className="field-label" htmlFor="block-title">What will you study?</label><input id="block-title" className="task-input" value={blockTitle} maxLength={100} onChange={event=>setBlockTitle(event.target.value)} placeholder="e.g. Electrostatics numericals"/>
            <label className="field-label task-label" htmlFor="block-subject">Subject</label><select id="block-subject" value={blockSubject} onChange={event=>setBlockSubject(event.target.value)}>{subjects.map(item=><option key={item}>{item}</option>)}</select>
            <div className="schedule-fields"><label><span>Date</span><input type="date" value={blockDate} onChange={event=>setBlockDate(event.target.value)}/></label><label><span>Start time</span><input type="time" value={blockTime} onChange={event=>setBlockTime(event.target.value)}/></label><label><span>Duration (min)</span><input type="number" min="5" max="240" value={blockDuration} onChange={event=>setBlockDuration(event.target.value)}/></label></div>
            <label className="toggle-row"><input type="checkbox" checked={blockReminder} onChange={event=>setBlockReminder(event.target.checked)}/><span><Bell size={16}/> Remind me 5 minutes before</span></label>
            <button className="primary full" disabled={!blockTitle.trim()} onClick={addScheduleBlock}><Plus size={16}/> Add study block</button>
            {!Capacitor.isNativePlatform() && <p className="interval-note">Plans are saved offline. Device reminders are delivered by Android when notifications are enabled.</p>}
          </div>
          <div className="schedule-list-panel panel"><div className="section-heading"><div><div className="eyebrow">YOUR DAY</div><h2>Timeline</h2></div><span className="count-pill">{plannerDateItems.length} blocks</span></div>
            {plannerDateItems.length===0&&selectedNotes.length===0?<div className="empty-state tall"><CalendarDays size={24}/><span>A clear day</span><small>Add a study block or pin a note below.</small></div>:<div className="schedule-list">
              {plannerDateItems.map(item=><div className={'schedule-item '+(item.done?'is-done ':'')+(item.skipped?'is-skipped':'')} key={item.id}><div className="schedule-time"><b>{timeText(new Date(item.startsAt),prefs.hour12)}</b><small>{item.durationMinutes} min</small></div><div className="schedule-main"><b>{item.title}</b><small>{item.subject}</small><div className="schedule-actions">{!item.done&&!item.skipped&&<><button className="text-btn" onClick={()=>startBlock(item)}><Play size={13}/> Start</button><button className="text-btn" onClick={()=>setSchedule(old=>old.map(block=>block.id===item.id?{...block,done:true}:block))}><Check size={13}/> Done</button><button className="text-btn" onClick={()=>postponeBlock(item,15)}>+15m</button><button className="text-btn" onClick={()=>postponeBlock(item,60)}>+1h</button><button className="text-btn" onClick={()=>setSchedule(old=>old.map(block=>block.id===item.id?{...block,skipped:true}:block))}>Skip</button></>}<button className="text-btn danger-text" onClick={()=>deleteScheduleBlock(item)}><Trash2 size={13}/> Remove</button></div></div><span className="status-label">{item.done?'Done':item.skipped?'Skipped':'Planned'}</span></div>)}
              {selectedNotes.map(note=><div className={'day-note-row note-'+note.color} key={note.id}><StickyNote size={16}/><div><b>{note.title}</b><small>{note.kind==='goal'?'Goal':note.kind==='task'?'Task':'Note'}{note.reminderAt?' · Reminder set':''}</small></div><button className="text-btn" onClick={()=>setPlannerNotes(old=>old.map(item=>item.id===note.id?{...item,done:!item.done}:item))}>{note.done?'Reopen':'Done'}</button></div>)}
            </div>}
          </div>
        </div>
        <div className="board-heading"><div><div className="eyebrow">YOUR IDEAS, OUT IN THE OPEN</div><h2>Planning board</h2><p>Pin a thought, goal or task. Move it to a date when you're ready.</p></div><div className="board-filter"><button className={boardFilter==='all'?'selected':''} onClick={()=>setBoardFilter('all')}>All notes</button><button className={boardFilter==='selected'?'selected':''} onClick={()=>setBoardFilter('selected')}>This day</button></div></div>
        <div className="board-workspace">
          <div className="sticky-composer panel"><div className="panel-title">NEW STICKY NOTE <StickyNote size={16}/></div>
            <div className="note-kind-switch"><button className={noteKind==='task'?'selected':''} onClick={()=>setNoteKind('task')}>Task</button><button className={noteKind==='goal'?'selected':''} onClick={()=>setNoteKind('goal')}>Goal</button><button className={noteKind==='note'?'selected':''} onClick={()=>setNoteKind('note')}>Note</button></div>
            <input className="task-input" aria-label="Sticky note title" placeholder="Write a task or idea..." value={noteTitle} maxLength={100} onChange={event=>setNoteTitle(event.target.value)}/>
            <textarea className="note-body-input" aria-label="Sticky note details" placeholder="Add details, steps or a little reminder..." value={noteBody} maxLength={1000} onChange={event=>setNoteBody(event.target.value)}/>
            <div className="note-colors" aria-label="Sticky note colour">{(['butter','sage','lavender','peach'] as const).map(color=><button key={color} aria-label={color+' note'} className={'note-color '+color+(noteColor===color?' selected':'')} onClick={()=>setNoteColor(color)}/>)}</div>
            <label className="field-label" htmlFor="note-date">Pin to date</label><input id="note-date" type="date" value={noteDate} onChange={event=>setNoteDate(event.target.value)}/>
            <label className="toggle-row"><input type="checkbox" checked={noteHasReminder} onChange={event=>setNoteHasReminder(event.target.checked)}/><span><Bell size={15}/> Set a reminder</span></label>
            {noteHasReminder&&<label className="field-label" htmlFor="note-reminder-time">Reminder time</label>}
            {noteHasReminder&&<input id="note-reminder-time" type="time" value={noteReminderTime} onChange={event=>setNoteReminderTime(event.target.value)}/>}
            <button className="primary full" disabled={!noteTitle.trim()} onClick={addPlannerNote}><Plus size={16}/> {editingNoteId?'Save changes':'Pin to board'}</button>{editingNoteId&&<button className="text-btn" onClick={()=>{setEditingNoteId(null);setNoteTitle('');setNoteBody('');setNoteHasReminder(false);}}>Cancel edit</button>}
          </div>
          <div className="sticky-board">
            {visibleNotes.length===0?<div className="board-empty"><StickyNote size={28}/><b>Your board is waiting</b><span>Create a sticky note and pin it here.</span></div>:<div className="sticky-grid">{visibleNotes.map(note=><article key={note.id} className={'sticky-card '+note.color+(note.done?' completed':'')}>
              <div className="sticky-top"><span>{note.kind==='goal'?'GOAL':note.kind==='task'?'TASK':'NOTE'}</span><div><button aria-label={note.pinned?'Unpin note':'Pin note'} onClick={()=>setPlannerNotes(old=>old.map(item=>item.id===note.id?{...item,pinned:!item.pinned}:item))}><Pin size={15} fill={note.pinned?'currentColor':'none'}/></button><button aria-label="Delete note" onClick={()=>deletePlannerNote(note)}><X size={16}/></button></div></div>
              <h3>{note.title}</h3>{note.body&&<p>{note.body}</p>}<div className="sticky-meta">{note.date?<button onClick={()=>{setSelectedPlannerDate(note.date!);setNoteDate(note.date!);setPlannerMonth(new Date(note.date!+'T12:00:00'));setBoardFilter('selected');}}><CalendarDays size={12}/>{new Date(note.date+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short'})}</button>:<span>Unscheduled</span>}{note.reminderAt&&<span><Bell size={11}/>{timeText(new Date(note.reminderAt),prefs.hour12)}</span>}</div>
              <div className="sticky-actions"><button onClick={()=>{setEditingNoteId(note.id);setNoteTitle(note.title);setNoteBody(note.body);setNoteKind(note.kind);setNoteColor(note.color);setNoteDate(note.date??asDateInput(now));setNoteHasReminder(!!note.reminderAt);setNoteReminderTime(note.reminderAt?asTimeInput(note.reminderAt):asTimeInput(now+60*60_000));const composer=document.querySelector('.sticky-composer');if(composer&&'scrollIntoView' in composer)composer.scrollIntoView({behavior:'smooth',block:'start'});}}><StickyNote size={13}/>Edit</button><button onClick={()=>setPlannerNotes(old=>old.map(item=>item.id===note.id?{...item,done:!item.done}:item))}><Check size={13}/>{note.done?'Reopen':'Done'}</button><select aria-label={'Move '+note.title+' to date'} value={note.date??''} onChange={event=>movePlannerNote(note,event.target.value||null)}><option value="">No date</option>{Array.from({length:35},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i);return <option key={asDateInput(d.getTime())} value={asDateInput(d.getTime())}>{d.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'})}</option>;})}</select></div>
            </article>)}</div>}
          </div>
        </div>
      </section>}
      {tab === 'home' && <section className="page insights-page home-insights">
        <div className="welcome-row"><div><div className="eyebrow">YOUR PROGRESS, ALL IN ONE PLACE</div><h2>Study insights</h2></div><button className="secondary" onClick={exportData}><Download size={15}/> Export data</button></div>
        <div className="range-switch"><button className={insightRange==='today'?'selected':''} onClick={()=>setInsightRange('today')}>Today</button><button className={insightRange==='week'?'selected':''} onClick={()=>setInsightRange('week')}>7 days</button><button className={insightRange==='month'?'selected':''} onClick={()=>setInsightRange('month')}>This month</button></div>
        <div className="insight-summary"><div><span className="eyebrow">{insightRange==='today'?'TODAY':insightRange==='week'?'LAST 7 DAYS':monthStartDate.toLocaleDateString(undefined,{month:'long',year:'numeric'}).toUpperCase()}</span><strong>{formatDuration(insightTotal)}</strong><small>Recorded focus time · {activeDays} study days</small></div><div className="summary-change"><span>{comparison(insightTotal,previousTotal)}</span><small>Compared with {periodLabel}</small></div></div>
        <div className="stats-grid insights-stats">
          <div className="stat-card"><div className="stat-head"><span>STUDY TIME</span><Clock3 size={16}/></div><strong>{formatDuration(insightTotal)}</strong><small>{comparison(insightTotal,previousTotal)}</small></div>
          <div className="stat-card"><div className="stat-head"><span>SESSIONS</span><History size={16}/></div><strong>{insightSessions.length}</strong><small>{comparison(insightSessions.length,previousSessions.length)}</small></div>
          <div className="stat-card"><div className="stat-head"><span>QUESTIONS</span><Check size={16}/></div><strong>{insightQuestions.toLocaleString()}</strong><small>{comparison(insightQuestions,previousQuestions)}</small></div>
        </div>
        <div className="stats-grid insights-stats secondary-stats">
          <div className="stat-card"><div className="stat-head"><span>DAILY AVERAGE</span><BarChart3 size={16}/></div><strong>{formatDuration(activeDays ? insightTotal / elapsedDays : 0)}</strong><small>Across calendar days</small></div>
          <div className="stat-card"><div className="stat-head"><span>AVG. SESSION</span><Clock3 size={16}/></div><strong>{formatDuration(averageMs)}</strong><small>Per saved session</small></div>
          <div className="stat-card"><div className="stat-head"><span>ACTIVE DAYS</span><CalendarDays size={16}/></div><strong>{activeDays}/{elapsedDays}</strong><small>{insightRange==='month'?'Elapsed days this month':'Days in range'}</small></div>
        </div>
        <div className="insights-grid">
          <div className="panel trend-panel"><div className="panel-title"><span>DAILY FOCUS TREND</span><BarChart3 size={16}/></div><div className="chart-subtitle">Hours studied each day · tap a bar to inspect the date</div>
            <div className="day-chart"><div className="chart-y-labels"><span>{formatDuration(maxDayDuration)}</span><span>{formatDuration(maxDayDuration/2)}</span><span>0</span></div>{dayBars.map((item,index)=><button className={'day-column '+(selectedHeatmapDate===item.key?'chosen':'')} key={item.key} title={item.key+': '+formatDuration(item.duration)} onClick={()=>setSelectedHeatmapDate(item.key)}><div className="day-bar-track"><div className="day-bar" style={{height:(item.duration?Math.max(3,item.duration/maxDayDuration*100):0)+'%'}}/></div><small>{item.label}</small></button>)}</div>
          </div>
          <div className="panel subject-panel"><div className="panel-title"><span>SUBJECT DISTRIBUTION</span><TargetIcon size={16}/></div><div className="chart-subtitle">Share of your total focus time</div>
            {subjectTotals.length===0?<div className="empty-inline">Complete a session to see your subject split.</div>:<><div className="donut-layout"><div className="donut-chart" style={{background:subjectDonut}} role="img" aria-label={'Subject distribution: '+subjectTotals.map(item=>item.name+' '+Math.round(item.duration/insightTotal*100)+'%').join(', ')}><div className="donut-hole"><strong>{formatDuration(insightTotal)}</strong><small>Total focus</small></div></div><div className="donut-legend">{subjectTotals.map((item,index)=><div className="legend-item" key={item.name}><span style={{background:subjectColors[index%subjectColors.length]}}/><div><b>{item.name}</b><small>{formatDuration(item.duration)}</small></div><strong>{Math.round(item.duration/insightTotal*100)}%</strong></div>)}</div></div></>}
          </div>
        </div>
        <div className="panel heatmap-panel">
          <div className="panel-title"><span>MONTHLY STUDY ACTIVITY</span><CalendarDays size={16}/></div>
          <div className="heatmap-heading"><div><strong>{monthStartDate.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</strong><small>{monthDays.filter(item=>item.duration>0).length} days with study recorded</small></div><div className="heatmap-legend"><span>Less</span>{[0,1,2,3,4].map(level=><i key={level} className={'heat-cell level-'+level} />)}<span>More</span></div></div>
          <div className="heatmap-grid">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=><span className="heatmap-weekday" key={day}>{day}</span>)}{calendarCells.map((item,index)=>item?<button key={item.key} className={'heat-cell level-'+item.level+(selectedDayKey===item.key?' selected':'')} title={item.key+' · '+formatDuration(item.duration)} aria-label={item.key+', '+formatDuration(item.duration)} onClick={()=>setSelectedHeatmapDate(item.key)}>{item.day}</button>:<span className="heat-cell empty" key={'blank-'+index}/>)}</div>
          <div className="selected-day-detail"><div><span className="eyebrow">SELECTED DAY</span><strong>{new Date(selectedDayKey+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</strong><small>{selectedDaySessions.length} sessions · {selectedDaySessions.reduce((sum,item)=>sum+item.questions,0)} questions</small></div><strong>{formatDuration(selectedDayDuration)}</strong></div>
          {selectedDaySessions.length>0&&<div className="heatmap-sessions">{selectedDaySessions.map(item=><div key={item.id}><span>{item.subject}{item.task?' · '+item.task:''}</span><b>{formatDuration(item.durationMs)}</b></div>)}</div>}
        </div>
        <div className="insights-grid lower-insights">
          <div className="panel"><div className="panel-title"><span>WEEKLY RHYTHM</span><CalendarDays size={16}/></div><div className="chart-subtitle">Average focus time by weekday · last 8 weeks</div><div className="weekday-chart">{weekdayTotals.map(item=><div className="weekday-column" key={item.label}><div className="weekday-track"><span style={{height:(item.duration/maxWeekday*100)+'%'}}/></div><small>{item.label}</small><b>{formatDuration(item.duration)}</b></div>)}</div></div>
          <div className="panel"><div className="panel-title"><span>CONSISTENCY & RECORDS</span><Flame size={16}/></div><div className="record-list"><div><span>Current streak</span><strong>{currentStreak} days</strong></div><div><span>Best streak</span><strong>{bestStreak} days</strong></div><div><span>Best day this month</span><strong>{formatDuration(Math.max(0,...monthDays.map(item=>item.duration)))}</strong></div><div><span>Questions per focus hour</span><strong>{insightTotal?Math.round(insightQuestions/(insightTotal/3600000)):0}</strong></div><div><span>Break time</span><strong>{formatDuration(breakTotal)}</strong></div><div><span>Planned time in range</span><strong>{formatDuration(plannedMs)}</strong></div></div></div>
        </div>
        <div className="section-heading recent-heading"><div><div className="eyebrow">SESSION LOG</div><h2>Recent sessions</h2></div><span className="count-pill">{sessions.length} total</span></div>
        {sessions.length===0?<div className="empty-state"><History size={22}/><span>No sessions recorded yet</span></div>:<SessionList sessions={sessions} onDelete={id=>setSessions(old=>old.filter(item=>item.id!==id))}/>}
      </section>}
    </main>

    <nav className="mobile-nav" aria-label="Main navigation">
      <div className="nav-side nav-left">
        <button className={tab==='home'?'mobile-nav-item active':'mobile-nav-item'} aria-current={tab==='home'?'page':undefined} onClick={()=>navigate('home')}><House size={20}/><span>Home</span></button>
        <button className={tab==='planner'?'mobile-nav-item active':'mobile-nav-item'} aria-current={tab==='planner'?'page':undefined} onClick={()=>navigate('planner')}><CalendarDays size={20}/><span>Planner</span></button>
      </div>
      <button className={tab==='clock'?'nav-clock active':'nav-clock'} aria-label="Open study clock" aria-current={tab==='clock'?'page':undefined} onClick={()=>navigate('clock')}><span className="nav-clock-orbit"><Timer size={25}/></span><span>Clock</span></button>
      <div className="nav-side nav-right">
        <button className={tab==='syllabus'?'mobile-nav-item active':'mobile-nav-item'} aria-current={tab==='syllabus'?'page':undefined} onClick={()=>navigate('syllabus')}><BookOpen size={20}/><span>Syllabus</span></button>
        <button className={tab==='practice'?'mobile-nav-item active':'mobile-nav-item'} aria-current={tab==='practice'?'page':undefined} onClick={()=>navigate('practice')}><BrainCircuit size={20}/><span>Practice</span></button>
      </div>
    </nav>      {tab === 'syllabus' && <section className="page"><div className="welcome-row"><div><div className="eyebrow">YOUR LEARNING ROADMAP</div><h1>Syllabus</h1></div><span className="count-pill">{subjects.length} subjects</span></div><div className="panel"><div className="panel-title"><span>SUBJECT OVERVIEW</span><BookOpen size={17}/></div><p className="chart-subtitle">Recorded study time by subject. Schedule topics in Planner and track sessions with Clock.</p>{subjects.map(name=>{const items=sessions.filter(item=>item.subject===name);const total=items.reduce((sum,item)=>sum+item.durationMs,0);return <div className="syllabus-subject" key={name}><div><b>{name}</b><span>{items.length} sessions · {formatDuration(total)}</span></div><div className="subject-track"><span style={{width:(total/Math.max(1,totalStudy)*100)+'%'}}/></div></div>;})}</div><div className="panel"><div className="panel-title"><span>PLAN A SYLLABUS BLOCK</span><CalendarDays size={17}/></div><p className="chart-subtitle">Add a topic to your Planner to give it a date, duration and reminder.</p><button className="primary" onClick={()=>navigate('planner')}>Open Planner <ArrowRight size={15}/></button></div></section>}
      {tab === 'practice' && <section className="page"><div className="welcome-row"><div><div className="eyebrow">QUESTION PRACTICE LOG</div><h1>Practice</h1></div><span className="count-pill">{sessions.reduce((sum,item)=>sum+item.questions,0)} questions logged</span></div><div className="stats-grid"><div className="stat-card"><div className="stat-head"><span>QUESTIONS SOLVED</span><Check size={16}/></div><strong>{sessions.reduce((sum,item)=>sum+item.questions,0)}</strong><small>Across saved sessions</small></div><div className="stat-card"><div className="stat-head"><span>FOCUS SESSIONS</span><Timer size={16}/></div><strong>{sessions.length}</strong><small>Saved study sessions</small></div><div className="stat-card"><div className="stat-head"><span>SUBJECTS</span><BookOpen size={16}/></div><strong>{new Set(sessions.map(item=>item.subject)).size}</strong><small>With recorded activity</small></div></div><div className="panel"><div className="panel-title"><span>PRACTICE HISTORY</span><BrainCircuit size={17}/></div>{sessions.filter(item=>item.questions>0).length===0?<div className="empty-inline">Start a clock session and log questions as you practise. Saved sessions will appear here.</div>:<SessionList sessions={sessions.filter(item=>item.questions>0)} onDelete={id=>setSessions(old=>old.filter(item=>item.id!==id))}/>}</div><button className="primary" onClick={()=>navigate('clock')}><Play size={15} fill="currentColor"/> Start a practice session</button></section>}
    {showSettings&&<div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setShowSettings(false);}}>
      <div className="settings-modal settings-wide" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-head"><h2 id="settings-title">Clock preferences</h2><button className="icon-btn" onClick={()=>setShowSettings(false)} aria-label="Close settings"><X size={19}/></button></div>
        <div className="settings-grid">
          <label className="setting-check"><input type="checkbox" checked={prefs.hour12} onChange={event=>updatePreference('hour12',event.target.checked)}/> 12-hour clock</label>
          <label className="setting-check"><input type="checkbox" checked={prefs.showSeconds} onChange={event=>updatePreference('showSeconds',event.target.checked)}/> Show seconds</label>
          <label className="setting-check"><input type="checkbox" checked={prefs.sound} onChange={event=>updatePreference('sound',event.target.checked)}/> Completion sound</label>
          <label className="setting-check"><input type="checkbox" checked={prefs.vibration} onChange={event=>updatePreference('vibration',event.target.checked)}/> Vibration on Android</label>
          <label className="setting-check"><input type="checkbox" checked={prefs.keepAwake} onChange={event=>updatePreference('keepAwake',event.target.checked)}/> Keep screen awake while timing</label>
          <label className="setting-check"><input type="checkbox" checked={prefs.notifications} onChange={event=>void toggleNotifications(event.target.checked)}/> Background notifications</label>
        </div>
        <div className="settings-info"><CircleHelp size={16}/> Android can schedule timer and study-block alerts while Target is in the background. Web/PWA alerts depend on browser support and may not fire after the app is closed. Timers use absolute deadlines and recover after app restarts.</div>
        {Capacitor.isNativePlatform() && <button className="secondary exact-alarm-button" onClick={()=>void requestExactAlarms()}>Allow precise scheduled alarms in Android settings</button>}
        <div className="subject-manager"><div className="panel-title">YOUR SUBJECTS <Plus size={15}/></div><div className="subject-chips">{subjects.map(item=><span className="subject-chip" key={item}>{item}{!DEFAULT_SUBJECTS.includes(item)&&<button aria-label={'Remove '+item} onClick={()=>setSubjects(old=>old.filter(s=>s!==item))}><X size={12}/></button>}</span>)}</div><div className="custom-duration-row"><input aria-label="New subject" value={newSubject} maxLength={32} onChange={event=>setNewSubject(event.target.value)} placeholder="Add a subject"/><button className="apply-duration" onClick={addSubject}>Add</button></div></div>
        <div className="data-controls"><button className="secondary" onClick={exportData}><Download size={15}/> Export backup</button><button className="secondary" onClick={()=>restoreInputRef.current?.click()}>Restore backup</button><input ref={restoreInputRef} type="file" accept="application/json,.json" hidden onChange={event=>restoreData(event.target.files?.[0])}/></div>
        <button className="primary full" onClick={()=>setShowSettings(false)}>Done</button>
      </div>
    </div>}
  </div>;
}

function SessionList({ sessions, onDelete }: { sessions: Session[]; onDelete: (id: string) => void }) {
  return <div className="session-list">{sessions.map(item=><div className="session-item" key={item.id}>
    <span className={item.kind==='focus'?'session-icon lime':'session-icon violet'}>{item.kind==='focus'?<Timer size={17}/>:item.kind==='flowtime'?<Zap size={17}/>:<AlarmClock size={17}/>}</span>
    <div className="session-main"><b>{item.subject} · {item.kind==='focus'?'Focus':item.kind==='flowtime'?'Flowtime':'Stopwatch'}</b><small>{new Date(item.startedAt).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}{item.task?' · '+item.task:''}{item.questions?' · '+item.questions+' questions':''}</small></div>
    <strong>{formatDuration(item.durationMs)}</strong><button className="session-delete" aria-label={'Delete session '+item.subject} onClick={()=>onDelete(item.id)}><Trash2 size={15}/></button>
  </div>)}</div>;
}
