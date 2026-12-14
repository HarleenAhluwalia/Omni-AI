import { useEffect, useReducer, useRef, useState } from 'react';
import { createTimer, updateTimer, formatTime } from './studyTimerLogic';
import './StudyTimer.css';

export default function StudyTimer() {
  const [timer, dispatch] = useReducer(updateTimer, undefined, () => createTimer());
  const [focus, setFocus] = useState('25');
  const [rest, setRest] = useState('5');
  const [sound, setSound] = useState(true);
  const audio = useRef(null);
  const lastFinished = useRef(0);
  const running = timer.deadline !== null;
  useEffect(() => {
    if (!running) return;
    const tick = () => dispatch({ type: 'tick', now: Date.now() });
    const interval = setInterval(tick, 200);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', tick); };
  }, [running]);
  useEffect(() => {
    if (lastFinished.current === timer.finished) return;
    lastFinished.current = timer.finished;
    const ctx = audio.current;
    if (!sound || !ctx || ctx.state !== 'running') return;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.frequency.value = 660;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    tone.connect(gain).connect(ctx.destination);
    tone.start(); tone.stop(ctx.currentTime + 0.6);
  }, [timer.finished, sound]);
  useEffect(() => () => { if (audio.current) { audio.current.close().catch(() => {}); audio.current = null; } }, []);
  function start() {
    if (sound) {
      try { const Audio = window.AudioContext || window.webkitAudioContext; if (Audio) { audio.current ||= new Audio(); audio.current.resume().catch(() => {}); } } catch { /* Timer works without audio. */ }
    }
    dispatch({ type: 'start', now: Date.now() });
  }
  const total = (timer.mode === 'focus' ? timer.focus : timer.rest) * 60000;
  const progress = Math.max(0, Math.min(1, timer.remaining / total));
  const paused = !running && timer.remaining < total;
  const isFocus = timer.mode === 'focus';
  const status = running ? 'Session in progress' : paused ? 'Paused' : timer.finished ? `Ready for ${isFocus ? 'focus' : 'a break'}` : 'Ready to start';
  return (
    <section className="study-timer">
      <div className="calendar-header">
        <div>
          <h1>Study Timer</h1>
          <p>Focus on your work, then take a short break.</p>
        </div>
      </div>
      <div className="study-timer-layout">
        <div className={`settings-card study-timer-main${isFocus ? '' : ' study-timer-main--break'}`}>
          <div className="study-timer-modes" role="group" aria-label="Session type">
            {['focus', 'break'].map(mode => (
              <button key={mode} type="button" aria-pressed={timer.mode === mode} disabled={running} onClick={() => dispatch({ type: 'mode', mode })}>
                {mode === 'focus' ? 'Focus session' : 'Short break'}
              </button>
            ))}
          </div>
          <div className="study-timer-ring">
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <circle className="study-timer-track" cx="100" cy="100" r="92" />
              {progress > 0 && <circle className="study-timer-progress" cx="100" cy="100" r="92" pathLength="100" strokeDasharray={`${progress * 100} 100`} />}
            </svg>
            <div>
              <span className="study-timer-time" role="timer">{formatTime(timer.remaining)}</span>
              <p className="study-timer-status" role="status">{status}</p>
            </div>
          </div>
          <div className="study-timer-actions">
            <button type="button" className="settings-button settings-button--primary" onClick={running ? () => dispatch({ type: 'pause', now: Date.now() }) : start}>{running ? 'Pause' : paused ? 'Resume' : 'Start'}</button>
            <button type="button" className="settings-button" onClick={() => dispatch({ type: 'reset' })}>Reset</button>
          </div>
        </div>
        <div className="study-timer-side">
          <div className="settings-card study-timer-count">
            <strong>{timer.completed}</strong>
            <span>Completed study sessions</span>
          </div>
          <div className="settings-card">
            <h2>Timer settings</h2>
            <form onSubmit={e => { e.preventDefault(); dispatch({ type: 'settings', focus: Number(focus), rest: Number(rest) }); }}>
              <label>Focus minutes<input type="number" min="1" max="120" required value={focus} disabled={running} onChange={e => setFocus(e.target.value)} /></label>
              <label>Break minutes<input type="number" min="1" max="120" required value={rest} disabled={running} onChange={e => setRest(e.target.value)} /></label>
              <button type="submit" className="settings-button" disabled={running}>Apply durations</button>
            </form>
            <div className="settings-row study-timer-sound">
              <strong>Completion sound</strong>
              <label className="settings-switch">
                <input type="checkbox" checked={sound} onChange={e => setSound(e.target.checked)} />
                <span aria-hidden="true" />
                <span className="sr-only">Completion sound</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
