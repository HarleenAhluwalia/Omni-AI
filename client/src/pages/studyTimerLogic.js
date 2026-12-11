export function createTimer(focus = 25, rest = 5) {
  return { focus, rest, mode: 'focus', remaining: focus * 60000, deadline: null, completed: 0, finished: 0 };
}
export function updateTimer(state, action) {
  const duration = (mode = state.mode) => (mode === 'focus' ? state.focus : state.rest) * 60000;
  switch (action.type) {
    case 'start': return state.deadline === null ? { ...state, deadline: action.now + state.remaining } : state;
    case 'tick':
    case 'pause': {
      if (state.deadline === null) return state;
      const remaining = Math.max(0, state.deadline - action.now);
      if (remaining === 0) {
        const mode = state.mode === 'focus' ? 'break' : 'focus';
        return { ...state, mode, remaining: duration(mode), deadline: null, completed: state.completed + Number(state.mode === 'focus'), finished: state.finished + 1 };
      }
      return { ...state, remaining, deadline: action.type === 'pause' ? null : state.deadline };
    }
    case 'reset': return { ...state, remaining: duration(), deadline: null };
    case 'mode': return ['focus', 'break'].includes(action.mode) ? { ...state, mode: action.mode, remaining: duration(action.mode), deadline: null } : state;
    case 'settings': {
      if (state.deadline !== null || ![action.focus, action.rest].every(n => Number.isInteger(n) && n >= 1 && n <= 120)) return state;
      return { ...state, focus: action.focus, rest: action.rest, remaining: (state.mode === 'focus' ? action.focus : action.rest) * 60000 };
    }
    default: return state;
  }
}
export function formatTime(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
