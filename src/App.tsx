import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  AlarmClock, ArrowLeft, ArrowRight, CalendarClock, Check, ChevronDown,
  CircleHelp, Clock3, Flame, History, Pause, Play, RotateCcw, Settings2,
  Target as TargetIcon, Timer, X
} from 'lucide-react';
import {
  advanceInterval, formatDuration, pauseFocus, remainingAt, resetFocus, startFocus,
  type FocusState, type IntervalPhase
} from './timer';

type Session = {
  id: string;
  startedAt: number;
  durationMs: number;
  subject: string;
  task: string;
  questions: number;
  kind: 'focus' | 'stopwatch';
};
type Tab = 'overview' | 'focus' | 'history';
type ClockMode = 'timer' | 'intervals' | 'stopwatch';

const read = <T,>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage can be unavailable */ }
};
const initialFocus = (): FocusState => read<FocusState | null>('target.focus.v1', null) ?? resetFocus(25 * 60_000);
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Device time';
const clockText = (date: Date) => new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}).format(date);
const dateText = (date: Date) => new Intl.DateTimeFormat(undefined, {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
}).format(date);
const timeText = (date: Date) => new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', hour12: true
}).format(date);
const isTab = (value: unknown): value is Tab =>
  value === 'overview' || value === 'focus' || value === 'history';

export default function App() {
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<Tab>('overview');
  const [mode, setMode] = useState<ClockMode>('timer');
  const [phase, setPhase] = useState<IntervalPhase>('focus');
  const [completedRounds, setCompletedRounds] = useState(() => read('target.interval-rounds.v1', 0));
  const [focus, setFocus] = useState<FocusState>(initialFocus);
  const [minutes, setMinutes] = useState(() => read('target.focus-minutes.v1', 25));
  const [customMinutes, setCustomMinutes] = useState('30');
  const [shortBreakMinutes, setShortBreakMinutes] = useState(() => read('target.short-break.v1', 5));
  const [longBreakMinutes, setLongBreakMinutes] = useState(() => read('target.long-break.v1', 15));
  const [subject, setSubject] = useState('Physics');
  const [task, setTask] = useState('');
  const [questions, setQuestions] = useState(0);
  const [stopwatch, setStopwatch] = useState({ running: false, elapsed: 0, startedAt: 0 });
  const [sessions, setSessions] = useState<Session[]>(() => read('target.sessions.v1', []));
  const [showSettings, setShowSettings] = useState(false);
  const historyDepth = useRef(0);
  const backHandler = useRef<() => void>(() => undefined);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    save('target.focus.v1', focus);
    save('target.focus-minutes.v1', minutes);
    save('target.interval-rounds.v1', completedRounds);
    save('target.short-break.v1', shortBreakMinutes);
    save('target.long-break.v1', longBreakMinutes);
  }, [focus, minutes, completedRounds, shortBreakMinutes, longBreakMinutes]);
  useEffect(() => { save('target.sessions.v1', sessions); }, [sessions]);

  const navigate = useCallback((next: Tab) => {
    if (next === tab) return;
    window.history.pushState(
      { targetTab: next },
      '',
      window.location.pathname + window.location.search + '#' + next
    );
    historyDepth.current += 1;
    setTab(next);
    setShowSettings(false);
  }, [tab]);

  const goBack = useCallback(() => {
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    if (historyDepth.current > 0) {
      window.history.back();
      return;
    }
    if (tab !== 'overview') {
      setTab('overview');
      window.history.replaceState(
        { targetTab: 'overview' },
        '',
        window.location.pathname + window.location.search + '#overview'
      );
      return;
    }
    if (Capacitor.isNativePlatform()) void NativeApp.exitApp();
  }, [showSettings, tab]);

  backHandler.current = goBack;

  useEffect(() => {
    const initial = window.location.hash.slice(1);
    if (isTab(initial)) setTab(initial);
    window.history.replaceState(
      { targetTab: isTab(initial) ? initial : 'overview' },
      '',
      window.location.pathname + window.location.search + '#' + (isTab(initial) ? initial : 'overview')
    );

    const onPopState = (event: PopStateEvent) => {
      historyDepth.current = Math.max(0, historyDepth.current - 1);
      const destination = (event.state as { targetTab?: unknown } | null)?.targetTab;
      setTab(isTab(destination) ? destination : 'overview');
      setShowSettings(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let mounted = true;
    const listeners: { remove: () => Promise<void> }[] = [];
    void NativeApp.addListener('backButton', () => backHandler.current())
      .then(handle => {
        if (mounted) listeners.push(handle);
        else void handle.remove();
      })
      .catch(() => undefined);
    void NativeApp.addListener('edgeGesture', event => {
      if (event.phase === 'commit') backHandler.current();
    })
      .then(handle => {
        if (mounted) listeners.push(handle);
        else void handle.remove();
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
      for (const listener of listeners) void listener.remove();
    };
  }, []);

  const left = remainingAt(focus, now);
  useEffect(() => {
    if (focus.status !== 'running' || left > 0) return;

    if (mode === 'intervals' && phase !== 'focus') {
      setPhase('focus');
      setFocus(resetFocus(minutes * 60_000));
      return;
    }

    const finished: Session = {
      id: crypto.randomUUID(),
      startedAt: Date.now() - focus.durationMs,
      durationMs: focus.durationMs,
      subject,
      task: task.trim(),
      questions,
      kind: 'focus'
    };
    setSessions(old => [finished, ...old].slice(0, 200));
    setQuestions(0);

    if (mode === 'intervals') {
      const next = advanceInterval(phase, completedRounds);
      setCompletedRounds(next.completedFocusRounds);
      setPhase(next.phase);
      const breakDuration = next.phase === 'longBreak' ? longBreakMinutes : shortBreakMinutes;
      setFocus(resetFocus(breakDuration * 60_000));
    } else {
      setFocus(resetFocus(minutes * 60_000));
    }
  }, [
    focus.status, focus.durationMs, left, mode, phase, completedRounds,
    minutes, shortBreakMinutes, longBreakMinutes, subject, task, questions
  ]);

  const watchElapsed = stopwatch.elapsed + (stopwatch.running ? now - stopwatch.startedAt : 0);
  const totalStudy = useMemo(
    () => sessions.reduce((sum, item) => sum + item.durationMs, 0),
    [sessions]
  );
  const progress = focus.durationMs > 0 ? 1 - left / focus.durationMs : 0;
  const timerRunning = focus.status === 'running';
  const anyClockRunning = timerRunning || stopwatch.running;
  const finishAt = new Date(now + left);

  function toggleFocus() {
    const timestamp = Date.now();
    setFocus(focus.status === 'running'
      ? pauseFocus(focus, timestamp)
      : startFocus(focus, timestamp));
  }
  function resetCurrent() {
    setPhase('focus');
    setFocus(resetFocus(minutes * 60_000));
    setQuestions(0);
  }
  function setPreset(value: number) {
    const safeValue = Math.min(180, Math.max(1, Math.round(value)));
    setMinutes(safeValue);
    setCustomMinutes(String(safeValue));
    setPhase('focus');
    setFocus(resetFocus(safeValue * 60_000));
  }
  function applyCustomDuration() {
    const value = Number(customMinutes);
    if (Number.isFinite(value) && value >= 1 && value <= 180) setPreset(value);
  }
  function applyIntervalPreset(focusLength: number, breakLength: number) {
    setMinutes(focusLength);
    setCustomMinutes(String(focusLength));
    setShortBreakMinutes(breakLength);
    setPhase('focus');
    setFocus(resetFocus(focusLength * 60_000));
  }
  function switchMode(next: ClockMode) {
    if (anyClockRunning || next === mode) return;
    setMode(next);
    setPhase('focus');
    setFocus(resetFocus(minutes * 60_000));
  }
  function toggleStopwatch() {
    const timestamp = Date.now();
    setStopwatch(current => current.running
      ? { running: false, elapsed: current.elapsed + timestamp - current.startedAt, startedAt: 0 }
      : { ...current, running: true, startedAt: timestamp });
  }
  function resetStopwatch() {
    setStopwatch({ running: false, elapsed: 0, startedAt: 0 });
  }
  function saveStopwatch() {
    if (watchElapsed < 1000) return;
    const finished: Session = {
      id: crypto.randomUUID(),
      startedAt: Date.now() - watchElapsed,
      durationMs: watchElapsed,
      subject,
      task: task.trim(),
      questions,
      kind: 'stopwatch'
    };
    setSessions(old => [finished, ...old].slice(0, 200));
    resetStopwatch();
    setQuestions(0);
  }

  const phaseTitle = mode === 'intervals'
    ? phase === 'focus' ? 'FOCUS BLOCK' : phase === 'shortBreak' ? 'SHORT BREAK' : 'LONG BREAK'
    : 'COUNTDOWN';
  const phaseAction = focus.status === 'paused'
    ? 'Resume'
    : mode === 'intervals' && phase === 'shortBreak'
      ? 'Start break'
      : mode === 'intervals' && phase === 'longBreak'
        ? 'Start long break'
        : 'Start focus';

  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('overview')} aria-label="Go to clock home">
        <span className="brand-mark"><TargetIcon size={21}/></span><span>target</span>
      </button>
      <div className="side-label">CLOCK</div>
      <nav className="desktop-nav" aria-label="Main navigation">
        <button className={tab === 'overview' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('overview')}><Clock3 size={18}/>Clock</button>
        <button className={tab === 'focus' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('focus')}><Timer size={18}/>Study timer</button>
        <button className={tab === 'history' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('history')}><History size={18}/>Sessions</button>
      </nav>
      <div className="sidebar-bottom"><span className="offline-dot"/>Offline ready</div>
    </aside>

    <main className="main">
      <header className="topbar">
        <button className="mobile-brand" onClick={() => navigate('overview')}>
          <span className="brand-mark"><TargetIcon size={19}/></span>target
        </button>
        <div className="top-date">{dateText(new Date(now))}</div>
        <button className="icon-btn" aria-label="Clock settings" onClick={() => setShowSettings(true)}><Settings2 size={19}/></button>
      </header>

      {tab === 'overview' && <section className="page">
        <div className="welcome-row">
          <div><div className="eyebrow">YOUR LOCAL CLOCK</div><h1>Clock</h1></div>
          <button className="primary small" onClick={() => navigate('focus')}><Play size={15} fill="currentColor"/> Start studying</button>
        </div>

        <div className="clock-card">
          <div className="clock-left">
            <div className="eyebrow light">LOCAL TIME · {timeZone()}</div>
            <div className="live-clock">{clockText(new Date(now))}</div>
            <div className="clock-date">{dateText(new Date(now))}</div>
          </div>
          <div className="clock-symbol"><Clock3 size={34}/></div>
        </div>

        <div className="stats-grid">
          <div className="stat-card"><div className="stat-head"><span>RECORDED STUDY</span><Clock3 size={16}/></div><strong>{formatDuration(totalStudy)}</strong><small>Saved study time</small></div>
          <div className="stat-card"><div className="stat-head"><span>SESSIONS</span><Flame size={16}/></div><strong>{sessions.length}</strong><small>Saved sessions</small></div>
          <div className="stat-card"><div className="stat-head"><span>QUESTIONS</span><Check size={16}/></div><strong>{sessions.reduce((sum, item) => sum + item.questions, 0)}</strong><small>Logged in sessions</small></div>
        </div>

        <div className="section-heading"><div><div className="eyebrow">CLOCK MODES</div><h2>Choose how to time your study</h2></div></div>
        <div className="tool-grid">
          <button className="tool-card" onClick={() => { switchMode('timer'); navigate('focus'); }}>
            <span className="tool-icon lime"><Timer size={21}/></span>
            <span><b>Countdown timer</b><small>Set a focused study duration</small></span><ArrowRight size={17}/>
          </button>
          <button className="tool-card" onClick={() => { switchMode('intervals'); navigate('focus'); }}>
            <span className="tool-icon violet"><CalendarClock size={21}/></span>
            <span><b>Study intervals</b><small>Focus blocks with planned breaks</small></span><ArrowRight size={17}/>
          </button>
          <button className="tool-card" onClick={() => { switchMode('stopwatch'); navigate('focus'); }}>
            <span className="tool-icon blue"><AlarmClock size={21}/></span>
            <span><b>Stopwatch</b><small>Measure open-ended study time</small></span><ArrowRight size={17}/>
          </button>
        </div>

        <div className="section-heading recent-heading">
          <div><div className="eyebrow">RECENT ACTIVITY</div><h2>Latest sessions</h2></div>
          <button className="text-btn" onClick={() => navigate('history')}>View all <ArrowRight size={14}/></button>
        </div>
        {sessions.length === 0
          ? <div className="empty-state"><History size={22}/><span>No sessions recorded yet</span></div>
          : <SessionList sessions={sessions.slice(0, 3)}/>}
      </section>}

      {tab === 'focus' && <section className="page focus-page">
        <div className="welcome-row">
          <div className="page-title-group">
            <button className="back-btn" onClick={goBack}><ArrowLeft size={17}/><span>Back</span></button>
            <div><div className="eyebrow">CLOCK MODES</div><h1>Study timer</h1></div>
          </div>
          <div className="mode-switch" role="group" aria-label="Clock mode">
            <button className={mode === 'timer' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'timer'} onClick={() => switchMode('timer')}>Timer</button>
            <button className={mode === 'intervals' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'intervals'} onClick={() => switchMode('intervals')}>Intervals</button>
            <button className={mode === 'stopwatch' ? 'selected' : ''} disabled={anyClockRunning && mode !== 'stopwatch'} onClick={() => switchMode('stopwatch')}>Stopwatch</button>
          </div>
        </div>

        <div className="focus-layout">
          <div className="timer-card">
            {mode !== 'stopwatch' ? <>
              <div className="timer-top">
                <span className="live-tag"><span/> {timerRunning ? 'RUNNING' : focus.status === 'paused' ? 'PAUSED' : mode === 'intervals' && phase !== 'focus' ? 'BREAK READY' : 'READY'}</span>
                <span className="timer-label">{phaseTitle}</span>
              </div>
              <div className="timer-ring" style={{'--progress': Math.max(0, Math.min(1, progress)) * 100 + '%'} as React.CSSProperties}>
                <div className="ring-inner">
                  <div className="timer-value">{formatDuration(left)}</div>
                  <div className="timer-caption">REMAINING</div>
                </div>
              </div>
              <div className="timer-subline">
                <span>{timerRunning ? 'Ends at' : 'Would end at'} {timeText(finishAt)}</span>
                {mode === 'intervals' && <span>{phase === 'focus' ? 'Round ' + (completedRounds % 4 + 1) + ' of 4' : 'After round ' + completedRounds}</span>}
              </div>

              {mode === 'timer' ? <div className="preset-row">
                {[15, 25, 45, 60].map(value =>
                  <button key={value} className={minutes === value ? 'preset active' : 'preset'} disabled={timerRunning} aria-pressed={minutes === value} onClick={() => setPreset(value)}>{value} min</button>
                )}
              </div> : <div className="cycle-summary">
                <span className="cycle-dot active"/><span className={phase === 'focus' ? 'cycle-text active' : 'cycle-text'}>Focus {minutes}m</span>
                <span className="cycle-divider"/>
                <span className="cycle-dot break"/><span className={phase !== 'focus' ? 'cycle-text active' : 'cycle-text'}>Break {phase === 'longBreak' ? longBreakMinutes : shortBreakMinutes}m</span>
              </div>}

              <div className="timer-actions">
                <button className="primary main-action" onClick={toggleFocus}>
                  {timerRunning ? <><Pause size={17} fill="currentColor"/> Pause</> : <><Play size={17} fill="currentColor"/> {phaseAction}</>}
                </button>
                <button className="secondary" onClick={resetCurrent} aria-label="Reset timer"><RotateCcw size={18}/></button>
              </div>
              {mode === 'intervals' && focus.status === 'idle' && phase !== 'focus' &&
                <p className="phase-hint">That focus block is complete. Start your break when you are ready.</p>}
            </> : <>
              <div className="timer-top">
                <span className="live-tag"><span/> {stopwatch.running ? 'RUNNING' : watchElapsed > 0 ? 'PAUSED' : 'READY'}</span>
                <span className="timer-label">STOPWATCH</span>
              </div>
              <div className="stopwatch-face">
                <div className="stopwatch-value">{formatDuration(watchElapsed)}</div>
                <div className="timer-caption">ELAPSED TIME</div>
              </div>
              <div className="timer-subline"><span>Counts actual elapsed time</span><span>Open-ended</span></div>
              <div className="timer-actions stopwatch-actions">
                <button className="primary main-action" onClick={toggleStopwatch}>
                  {stopwatch.running ? <><Pause size={17} fill="currentColor"/> Pause</> : <><Play size={17} fill="currentColor"/> {watchElapsed ? 'Resume' : 'Start stopwatch'}</>}
                </button>
                <button className="secondary" onClick={resetStopwatch} aria-label="Reset stopwatch"><RotateCcw size={18}/></button>
                {!stopwatch.running && watchElapsed > 0 && <button className="secondary save-btn" onClick={saveStopwatch}><Check size={17}/> Save</button>}
              </div>
            </>}
          </div>

          <div className="focus-side">
            <div className="panel">
              <div className="panel-title">SESSION SETUP <ChevronDown size={15}/></div>
              <label className="field-label" htmlFor="subject">Subject</label>
              <select id="subject" value={subject} onChange={event => setSubject(event.target.value)}>
                <option>Physics</option><option>Chemistry</option><option>Mathematics</option><option>Biology</option><option>Other</option>
              </select>
              <label className="field-label task-label" htmlFor="study-task">What are you working on?</label>
              <input id="study-task" className="task-input" value={task} onChange={event => setTask(event.target.value)} maxLength={80} placeholder="e.g. Rotational motion practice"/>
              <div className="question-row">
                <div><label className="field-label">Questions solved</label><small>Count as you work</small></div>
                <div className="stepper">
                  <button aria-label="Decrease questions" onClick={() => setQuestions(value => Math.max(0, value - 1))}>−</button>
                  <b>{questions}</b>
                  <button aria-label="Increase questions" onClick={() => setQuestions(value => value + 1)}>+</button>
                </div>
              </div>
              <div className="save-note"><Check size={15}/> Session details are saved with completed focus time.</div>
            </div>

            {mode !== 'stopwatch' && <>
            <div className="panel">
              <div className="panel-title">{mode === 'intervals' ? 'INTERVAL PLAN' : 'DURATION'} <Timer size={15}/></div>
              {mode === 'intervals' ? <>
                <div className="field-label">Study and short-break presets</div>
                <div className="interval-presets">
                  <button className={minutes === 12 && shortBreakMinutes === 3 ? 'interval-preset active' : 'interval-preset'} disabled={timerRunning} onClick={() => applyIntervalPreset(12, 3)}><b>12 / 3</b><small>Short blocks</small></button>
                  <button className={minutes === 24 && shortBreakMinutes === 6 ? 'interval-preset active' : 'interval-preset'} disabled={timerRunning} onClick={() => applyIntervalPreset(24, 6)}><b>24 / 6</b><small>Balanced</small></button>
                  <button className={minutes === 25 && shortBreakMinutes === 5 ? 'interval-preset active' : 'interval-preset'} disabled={timerRunning} onClick={() => applyIntervalPreset(25, 5)}><b>25 / 5</b><small>Classic</small></button>
                </div>
                <div className="duration-fields">
                  <label><span>Focus minutes</span><input type="number" min="1" max="180" value={customMinutes} disabled={timerRunning} onChange={event => setCustomMinutes(event.target.value)}/></label>
                  <label><span>Short break</span><input type="number" min="1" max="30" value={shortBreakMinutes} disabled={timerRunning} onChange={event => {
                    const value = Math.min(30, Math.max(1, Number(event.target.value) || 1));
                    setShortBreakMinutes(value);
                    if (phase === 'shortBreak' && focus.status !== 'running') setFocus(resetFocus(value * 60_000));
                  }}/></label>
                  <label><span>Long break</span><input type="number" min="1" max="60" value={longBreakMinutes} disabled={timerRunning} onChange={event => {
                    const value = Math.min(60, Math.max(1, Number(event.target.value) || 1));
                    setLongBreakMinutes(value);
                    if (phase === 'longBreak' && focus.status !== 'running') setFocus(resetFocus(value * 60_000));
                  }}/></label>
                </div>
                <button className="apply-duration" disabled={timerRunning} onClick={() => applyCustomDuration()}>Apply focus duration</button>
                <p className="interval-note">A long break is offered after every 4 completed focus blocks. The next block only starts when you choose it.</p>
              </> : <>
                <div className="field-label">Quick durations</div>
                <div className="preset-row setting-presets">
                  {[15, 25, 45, 60].map(value =>
                    <button key={value} className={minutes === value ? 'preset active' : 'preset'} disabled={timerRunning} onClick={() => setPreset(value)}>{value}m</button>
                  )}
                </div>
                <div className="custom-duration">
                  <label className="field-label" htmlFor="custom-minutes">Custom minutes (1–180)</label>
                  <div className="custom-duration-row">
                    <input id="custom-minutes" type="number" min="1" max="180" value={customMinutes} disabled={timerRunning} onChange={event => setCustomMinutes(event.target.value)}/>
                    <button className="apply-duration" disabled={timerRunning} onClick={applyCustomDuration}>Apply</button>
                  </div>
                </div>
              </>}
            </div>
            </>}
            <div className="panel quick-panel">
              <button className="quick-row" onClick={() => navigate('history')}><History size={17}/> Session history <ArrowRight size={15}/></button>
              <button className="quick-row" onClick={() => setShowSettings(true)}><Settings2 size={17}/> Clock preferences <ArrowRight size={15}/></button>
            </div>
          </div>
        </div>
      </section>}

      {tab === 'history' && <section className="page">
        <div className="welcome-row">
          <div className="page-title-group">
            <button className="back-btn" onClick={goBack}><ArrowLeft size={17}/><span>Back</span></button>
            <div><div className="eyebrow">RECORDED CLOCK ACTIVITY</div><h1>Sessions</h1></div>
          </div>
          <span className="count-pill">{sessions.length} saved</span>
        </div>
        {sessions.length === 0
          ? <div className="empty-state tall"><History size={24}/><span>No sessions recorded yet</span></div>
          : <SessionList sessions={sessions}/>}
      </section>}
    </main>

    <nav className="mobile-nav" aria-label="Main navigation">
      <button className={tab === 'overview' ? 'mobile-nav-item active' : 'mobile-nav-item'} onClick={() => navigate('overview')}><Clock3 size={19}/><span>Clock</span></button>
      <button className={tab === 'focus' ? 'mobile-nav-item active' : 'mobile-nav-item'} onClick={() => navigate('focus')}><Timer size={19}/><span>Timer</span></button>
      <button className={tab === 'history' ? 'mobile-nav-item active' : 'mobile-nav-item'} onClick={() => navigate('history')}><History size={19}/><span>Sessions</span></button>
    </nav>

    {showSettings && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowSettings(false); }}>
      <div className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-head"><h2 id="settings-title">Clock preferences</h2><button className="icon-btn" onClick={() => setShowSettings(false)} aria-label="Close settings"><X size={19}/></button></div>
        <label className="field-label" htmlFor="default-duration">Default focus duration</label>
        <select id="default-duration" value={minutes} disabled={anyClockRunning} onChange={event => { const value = Number(event.target.value); setPreset(value); }}>
          <option value="15">15 minutes</option><option value="25">25 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option>
        </select>
        <div className="settings-info"><CircleHelp size={16}/> Clock follows this device's local time zone. Countdown timers use an absolute end time, so they remain accurate when the app is backgrounded.</div>
        <button className="primary full" onClick={() => setShowSettings(false)}>Done</button>
      </div>
    </div>}
  </div>;
}

function SessionList({ sessions }: { sessions: Session[] }) {
  return <div className="session-list">
    {sessions.map(item => <div className="session-item" key={item.id}>
      <span className={item.kind === 'focus' ? 'session-icon lime' : 'session-icon violet'}>
        {item.kind === 'focus' ? <Timer size={17}/> : <AlarmClock size={17}/>}
      </span>
      <div className="session-main">
        <b>{item.subject} · {item.kind === 'focus' ? 'Focus' : 'Stopwatch'}</b>
        <small>{new Date(item.startedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{item.task ? ' · ' + item.task : ''}{item.questions ? ' · ' + item.questions + ' questions' : ''}</small>
      </div>
      <strong>{formatDuration(item.durationMs)}</strong>
    </div>)}
  </div>;
}
