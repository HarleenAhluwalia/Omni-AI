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
  return (
    <section className="study-timer">
      <h1>Study Timer</h1><p>Focus on your work, then take a short break.</p>
      <div className="study-timer-card">
        <div className="study-timer-controls">
          {['focus', 'break'].map(mode => <button key={mode} type="button" aria-pressed={timer.mode === mode} disabled={running} onClick={() => dispatch({ type: 'mode', mode })}>{mode === 'focus' ? 'Focus session' : 'Short break'}</button>)}
        </div>
        <div className="study-timer-ring" style={{ '--progress': `${progress * 100}%` }}><div><span role="timer">{formatTime(timer.remaining)}</span><small>{timer.mode === 'focus' ? 'Focus' : 'Break'}</small></div></div>
        <p role="status">{running ? 'Session in progress' : timer.remaining < total ? 'Paused' : timer.finished ? `Ready for ${timer.mode === 'focus' ? 'focus' : 'a break'}` : 'Ready to start'}</p>
        <div className="study-timer-controls">
          <button type="button" className="study-primary" onClick={running ? () => dispatch({ type: 'pause', now: Date.now() }) : start}>{running ? 'Pause' : timer.remaining < total ? 'Resume' : 'Start'}</button>
          <button type="button" onClick={() => dispatch({ type: 'reset' })}>Reset</button>
        </div>
        <p>Completed study sessions: <strong>{timer.completed}</strong></p>
        <form onSubmit={e => { e.preventDefault(); dispatch({ type: 'settings', focus: Number(focus), rest: Number(rest) }); }}>
          <label>Focus minutes<input type="number" min="1" max="120" required value={focus} disabled={running} onChange={e => setFocus(e.target.value)} /></label>
          <label>Break minutes<input type="number" min="1" max="120" required value={rest} disabled={running} onChange={e => setRest(e.target.value)} /></label>
          <button type="submit" disabled={running}>Apply durations</button>
        </form>
        <label className="study-sound"><input type="checkbox" checked={sound} onChange={e => setSound(e.target.checked)} /> Completion sound</label>
      </div>
    </section>
  );
}
