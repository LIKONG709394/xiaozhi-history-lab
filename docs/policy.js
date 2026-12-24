export function initialState() {
  return {previous:null, attempts:0, level:0, done:false};
}

export function transition(task, mode, state, action) {
  const next = {...state};
  let decision;
  if (state.done) {
    decision = 'closed';
  } else if (action === 'help') {
    decision = task.hints.length ? 'requested_hint' : 'unavailable';
  } else {
    if (!task.options.some(([id]) => id === action)) throw Error('未知選項');
    next.attempts++;
    next.previous = action;
    if (action === task.correct) {
      decision = 'correct';
      next.done = true;
    } else if (task.hints.length && mode === 'adaptive' && state.previous === action) {
      decision = 'repeat_hint';
    } else {
      decision = 'wait';
    }
  }
  if (isHint(decision)) next.level = Math.min(task.hints.length, state.level + 1);
  return {state:next, decision};
}
export const isHint = code => code === 'requested_hint' || code === 'repeat_hint';
export const labels = {wait:'等待重試', requested_hint:'應求助提示', repeat_hint:'重錯提示', correct:'答對結束', unavailable:'獨立題無提示', closed:'已結束'};
