import { useEffect, useMemo, useState } from 'react';
import { AlarmClock, ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, Clock3, Flame, History, Pause, Play, RotateCcw, Settings2, Sparkles, Target as TargetIcon, Timer, X } from 'lucide-react';
import { formatDuration, pauseFocus, remainingAt, resetFocus, startFocus, type FocusState } from './timer';

type Session = { id: string; startedAt: number; durationMs: number; subject: string; questions: number; kind: 'focus' | 'stopwatch' };
const read = <T,>(key: string, fallback: T): T => {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; }
  catch { return fallback; }
};
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage can be unavailable */ } };
const initialFocus = (): FocusState => {
  const saved = read<FocusState | null>('target.focus.v1', null);
  if (!saved) return resetFocus(25 * 60_000);
  return saved;
};
const clockText = (date: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(date);
const dateText = (date: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' }).format(date);

export default function App() {
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<'overview' | 'focus' | 'history'>('overview');
  const [focus, setFocus] = useState<FocusState>(initialFocus);
  const [minutes, setMinutes] = useState(25);
  const [subject, setSubject] = useState('Physics');
  const [questions, setQuestions] = useState(0);
  const [stopwatch, setStopwatch] = useState({ running: false, elapsed: 0, startedAt: 0 });
  const [sessions, setSessions] = useState<Session[]>(() => read('target.sessions.v1', []));
  const [showSettings, setShowSettings] = useState(false);
  const [mode, setMode] = useState<'focus' | 'stopwatch'>('focus');

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => { save('target.focus.v1', focus); }, [focus]);
  useEffect(() => { save('target.sessions.v1', sessions); }, [sessions]);

  const left = remainingAt(focus, now);
  useEffect(() => {
    if (focus.status === 'running' && left <= 0) {
      const finished: Session = { id: crypto.randomUUID(), startedAt: now - focus.durationMs, durationMs: focus.durationMs, subject, questions, kind: 'focus' as const };
      setSessions(old => [finished, ...old].slice(0, 100));
      setFocus(resetFocus(focus.durationMs));
      setQuestions(0);
    }
  }, [focus.status, left <= 0]);
  const watchElapsed = stopwatch.elapsed + (stopwatch.running ? now - stopwatch.startedAt : 0);
  const totalStudy = useMemo(() => sessions.reduce((sum, item) => sum + item.durationMs, 0), [sessions]);
  const progress = focus.durationMs ? 1 - left / focus.durationMs : 0;

  function toggleFocus() {
    setFocus(current => current.status === 'running' ? pauseFocus(current, Date.now()) : startFocus(current, Date.now()));
  }
  function resetCurrent() { setFocus(resetFocus(minutes * 60_000)); setQuestions(0); }
  function setPreset(value: number) { setMinutes(value); setFocus(resetFocus(value * 60_000)); }
  function toggleStopwatch() {
    setStopwatch(current => current.running
      ? { running: false, elapsed: current.elapsed + Date.now() - current.startedAt, startedAt: 0 }
      : { ...current, running: true, startedAt: Date.now() });
  }
  function resetStopwatch() { setStopwatch({ running: false, elapsed: 0, startedAt: 0 }); }
  function saveStopwatch() {
    if (watchElapsed < 1000) return;
    const finished: Session = { id: crypto.randomUUID(), startedAt: Date.now() - watchElapsed, durationMs: watchElapsed, subject, questions, kind: 'stopwatch' };
    setSessions(old => [finished, ...old].slice(0, 100));
    resetStopwatch(); setQuestions(0);
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); setTab('overview'); }}><span className="brand-mark"><TargetIcon size={21}/></span><span>target</span></a>
      <div className="side-label">WORKSPACE</div>
      <nav>
        <button className={tab === 'overview' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('overview')}><BookOpen size={18}/>Overview</button>
        <button className={tab === 'focus' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('focus')}><Timer size={18}/>Focus room</button>
        <button className={tab === 'history' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('history')}><History size={18}/>Sessions</button>
      </nav>
      <div className="sidebar-bottom"><div className="offline-dot"/>Offline ready</div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="mobile-brand"><span className="brand-mark"><TargetIcon size={19}/></span>target</div><div className="top-date">{dateText(new Date(now))}</div><button className="icon-btn" aria-label="Settings" onClick={() => setShowSettings(true)}><Settings2 size={19}/></button></header>
      {tab === 'overview' && <section className="page">
        <div className="welcome-row"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>Overview</h1></div><button className="primary small" onClick={() => setTab('focus')}><Play size={15} fill="currentColor"/> Start studying</button></div>
        <div className="clock-card"><div className="clock-left"><div className="eyebrow light">INDIA STANDARD TIME · IST</div><div className="live-clock">{clockText(new Date(now))}</div><div className="clock-date">{dateText(new Date(now))}</div></div><div className="clock-symbol"><Clock3 size={34}/></div></div>
        <div className="stats-grid"><div className="stat-card"><div className="stat-head"><span>STUDY TIME</span><Clock3 size={16}/></div><strong>{formatDuration(totalStudy)}</strong><small>Recorded sessions</small></div><div className="stat-card"><div className="stat-head"><span>SESSIONS</span><Flame size={16}/></div><strong>{sessions.length}</strong><small>Completed sessions</small></div><div className="stat-card"><div className="stat-head"><span>QUESTIONS</span><Check size={16}/></div><strong>{sessions.reduce((sum, item) => sum + item.questions, 0)}</strong><small>Logged questions</small></div></div>
        <div className="section-heading"><div><div className="eyebrow">GET STARTED</div><h2>Study tools</h2></div></div>
        <div className="tool-grid"><button className="tool-card" onClick={() => { setMode('focus'); setTab('focus'); }}><span className="tool-icon lime"><Timer size={21}/></span><span><b>Focus timer</b><small>Timed study session</small></span><ArrowRight size={17}/></button><button className="tool-card" onClick={() => { setMode('stopwatch'); setTab('focus'); }}><span className="tool-icon violet"><AlarmClock size={21}/></span><span><b>Stopwatch</b><small>Track open-ended study</small></span><ArrowRight size={17}/></button></div>
        <div className="section-heading recent-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h2>Latest sessions</h2></div><button className="text-btn" onClick={() => setTab('history')}>View all <ArrowRight size={14}/></button></div>
        {sessions.length === 0 ? <div className="empty-state"><History size={22}/><span>No sessions recorded yet</span></div> : <SessionList sessions={sessions.slice(0, 3)}/>}
      </section>}
      {tab === 'focus' && <section className="page focus-page">
        <div className="welcome-row"><div><div className="eyebrow">STUDY TOOLS</div><h1>Focus room</h1></div><div className="mode-switch"><button className={mode === 'focus' ? 'selected' : ''} onClick={() => setMode('focus')}>Timer</button><button className={mode === 'stopwatch' ? 'selected' : ''} onClick={() => setMode('stopwatch')}>Stopwatch</button></div></div>
        <div className="focus-layout"><div className="timer-card">
          {mode === 'focus' ? <>
            <div className="timer-top"><span className="live-tag"><span/> {focus.status === 'running' ? 'IN SESSION' : focus.status === 'paused' ? 'PAUSED' : 'READY'}</span><span className="timer-label">FOCUS TIMER</span></div>
            <div className="timer-ring" style={{'--progress': `${Math.max(0, Math.min(1, progress)) * 100}%`} as React.CSSProperties}><div className="ring-inner"><div className="timer-value">{formatDuration(left)}</div><div className="timer-caption">REMAINING</div></div></div>
            <div className="preset-row">{[15, 25, 45, 60].map(value => <button key={value} className={minutes === value ? 'preset active' : 'preset'} disabled={focus.status === 'running'} onClick={() => setPreset(value)}>{value} min</button>)}</div>
            <div className="timer-actions"><button className="primary" onClick={toggleFocus}>{focus.status === 'running' ? <><Pause size={17} fill="currentColor"/> Pause</> : <><Play size={17} fill="currentColor"/> {focus.status === 'paused' ? 'Resume' : 'Start focus'}</>}</button><button className="secondary" onClick={resetCurrent} aria-label="Reset timer"><RotateCcw size={17}/></button></div>
          </> : <>
            <div className="timer-top"><span className="live-tag"><span/> {stopwatch.running ? 'RUNNING' : watchElapsed > 0 ? 'PAUSED' : 'READY'}</span><span className="timer-label">STOPWATCH</span></div>
            <div className="stopwatch-value">{formatDuration(watchElapsed)}</div><div className="timer-caption">ELAPSED TIME</div>
            <div className="timer-actions stopwatch-actions"><button className="primary" onClick={toggleStopwatch}>{stopwatch.running ? <><Pause size={17} fill="currentColor"/> Pause</> : <><Play size={17} fill="currentColor"/> {watchElapsed ? 'Resume' : 'Start'}</>}</button><button className="secondary" onClick={resetStopwatch} aria-label="Reset stopwatch"><RotateCcw size={17}/></button>{!stopwatch.running && watchElapsed > 0 && <button className="secondary save-btn" onClick={saveStopwatch}><Check size={17}/> Save</button>}</div>
          </>}
        </div>
        <div className="focus-side"><div className="panel"><div className="panel-title">SESSION DETAILS <ChevronDown size={15}/></div><label className="field-label" htmlFor="subject">Subject</label><select id="subject" value={subject} onChange={e => setSubject(e.target.value)}><option>Physics</option><option>Chemistry</option><option>Mathematics</option><option>Biology</option><option>Other</option></select><div className="question-row"><div><label className="field-label">Questions solved</label><small>Keep count during this session</small></div><div className="stepper"><button aria-label="Decrease questions" onClick={() => setQuestions(q => Math.max(0, q - 1))}>−</button><b>{questions}</b><button aria-label="Increase questions" onClick={() => setQuestions(q => q + 1)}>+</button></div></div><div className="save-note"><Sparkles size={15}/> Session logs are saved on this device.</div></div><div className="panel mini-panel"><div className="panel-title">QUICK CONTROLS</div><button className="quick-row" onClick={() => setShowSettings(true)}><Settings2 size={17}/> Timer preferences <ArrowRight size={15}/></button><button className="quick-row" onClick={() => setTab('history')}><History size={17}/> Session history <ArrowRight size={15}/></button></div></div></div>
      </section>}
      {tab === 'history' && <section className="page"><div className="welcome-row"><div><div className="eyebrow">YOUR ACTIVITY</div><h1>Sessions</h1></div><span className="count-pill">{sessions.length} total</span></div>{sessions.length === 0 ? <div className="empty-state tall"><History size={24}/><span>No sessions recorded yet</span></div> : <SessionList sessions={sessions}/>}</section>}
    </main>
    {showSettings && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowSettings(false); }}><div className="settings-modal"><div className="modal-head"><h2>Preferences</h2><button className="icon-btn" onClick={() => setShowSettings(false)} aria-label="Close settings"><X size={19}/></button></div><label className="field-label" htmlFor="default-duration">Default focus duration</label><select id="default-duration" value={minutes} onChange={e => { const n = Number(e.target.value); setMinutes(n); if (focus.status !== 'running') setFocus(resetFocus(n * 60_000)); }}><option value="15">15 minutes</option><option value="25">25 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select><div className="settings-info"><CircleHelp size={16}/> Clock uses Asia/Kolkata. Timers and sessions are stored locally on this device.</div><button className="primary full" onClick={() => setShowSettings(false)}>Done</button></div></div>}
  </div>;
}

function SessionList({ sessions }: { sessions: Session[] }) {
  return <div className="session-list">{sessions.map(item => <div className="session-item" key={item.id}><span className={item.kind === 'focus' ? 'session-icon lime' : 'session-icon violet'}>{item.kind === 'focus' ? <Timer size={17}/> : <AlarmClock size={17}/>}</span><div className="session-main"><b>{item.subject} · {item.kind === 'focus' ? 'Focus' : 'Stopwatch'}</b><small>{new Date(item.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{item.questions ? ` · ${item.questions} questions` : ''}</small></div><strong>{formatDuration(item.durationMs)}</strong></div>)}</div>;
}