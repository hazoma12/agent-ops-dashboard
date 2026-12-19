import { useEffect, useReducer } from 'react';
import { initialState, resolveApproval, retryAgent, setAgentRunning, setIncident, step, type IncidentStatus, type Settings, type State } from './model';

export type Action =
  | { type: 'tick' }
  | { type: 'live'; on?: boolean }
  | { type: 'retry'; id: string }
  | { type: 'approval'; id: string; approve: boolean }
  | { type: 'budget'; by: number }
  | { type: 'dismiss'; id: number }
  | { type: 'incident'; id: string; status: IncidentStatus }
  | { type: 'agentRun'; id: string; on: boolean }
  | { type: 'settings'; patch: Partial<Settings>; limit?: number; alertAt?: number };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'tick':
      return step(s);
    case 'live':
      return { ...s, live: a.on ?? !s.live };
    case 'retry':
      return retryAgent(s, a.id);
    case 'approval':
      return resolveApproval(s, a.id, a.approve);
    case 'budget':
      return { ...s, budget: { ...s.budget, limit: Math.min(2000, Math.max(100, s.budget.limit + a.by)) } };
    case 'dismiss':
      return { ...s, notices: s.notices.filter((n) => n.id !== a.id) };
    case 'incident':
      return setIncident(s, a.id, a.status);
    case 'agentRun':
      return setAgentRunning(s, a.id, a.on);
    case 'settings':
      return {
        ...s,
        settings: { ...s.settings, ...a.patch },
        budget: { ...s.budget, limit: a.limit ?? s.budget.limit, alertAt: a.alertAt ?? s.budget.alertAt },
      };
  }
}

export function useLive() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  useEffect(() => {
    if (!state.live) return;
    const id = window.setInterval(() => {
      if (!document.hidden) dispatch({ type: 'tick' });
    }, state.settings.refreshSec * 1000);
    return () => window.clearInterval(id);
  }, [state.live, state.settings.refreshSec]);
  return [state, dispatch] as const;
}
