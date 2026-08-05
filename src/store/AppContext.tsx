/**
 * Application state: the issue list, the type catalog and settings.
 *
 * Everything lives in one context and is mirrored to localStorage. Persistence
 * is deliberately defensive — a corrupt or half-written save should drop the
 * user back to working defaults, never to a blank screen or a crash.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';

import { DEFAULT_ISSUE_TYPES, DEFAULT_SETTINGS } from '../defaults';
import { calculateIssueEffort, calculateAccuracy, calculatePortfolioTotals } from '../calc/effort';
import { blankIssue, loadState, newId, saveState } from './factories';
import type {
  AccuracyStats,
  EffortResult,
  Issue,
  IssueType,
  PersistedState,
  PortfolioTotals,
  Settings,
} from '../types';

/* ------------------------------------------------------------------ */
/* Reducer                                                             */
/* ------------------------------------------------------------------ */

type Action =
  | { type: 'addIssue' }
  | { type: 'duplicateIssue'; id: string }
  | { type: 'updateIssue'; id: string; patch: Partial<Issue> }
  | { type: 'deleteIssue'; id: string }
  | { type: 'clearIssues' }
  | { type: 'appendIssues'; issues: Issue[] }
  | { type: 'upsertIssueType'; issueType: IssueType }
  | { type: 'deleteIssueType'; id: string }
  | { type: 'restoreDefaultTypes' }
  | { type: 'updateSettings'; patch: Partial<Settings> }
  | { type: 'restoreDefaultSettings' }
  | { type: 'replaceAll'; state: PersistedState };

function reducer(state: PersistedState, action: Action): PersistedState {
  switch (action.type) {
    case 'addIssue':
      return { ...state, issues: [...state.issues, blankIssue(state.issueTypes, state.settings)] };

    case 'duplicateIssue': {
      const index = state.issues.findIndex((i) => i.id === action.id);
      if (index === -1) return state;
      const source = state.issues[index];
      const copy: Issue = {
        ...source,
        id: newId(),
        reference: source.reference ? `${source.reference} (copy)` : '',
        // A duplicate is a new piece of work, so it starts without an actual.
        actualHours: null,
        createdAt: new Date().toISOString(),
      };
      const issues = [...state.issues];
      issues.splice(index + 1, 0, copy);
      return { ...state, issues };
    }

    case 'updateIssue':
      return {
        ...state,
        issues: state.issues.map((i) => (i.id === action.id ? { ...i, ...action.patch } : i)),
      };

    case 'deleteIssue':
      return { ...state, issues: state.issues.filter((i) => i.id !== action.id) };

    case 'clearIssues':
      return { ...state, issues: [] };

    case 'appendIssues':
      return { ...state, issues: [...state.issues, ...action.issues] };

    case 'upsertIssueType': {
      const exists = state.issueTypes.some((t) => t.id === action.issueType.id);
      return {
        ...state,
        issueTypes: exists
          ? state.issueTypes.map((t) => (t.id === action.issueType.id ? action.issueType : t))
          : [...state.issueTypes, action.issueType],
      };
    }

    case 'deleteIssueType':
      // Issues keep their now-dangling typeId; the calculator surfaces that as
      // a warning on the row rather than silently reassigning the issue to
      // some other type behind the user's back.
      return { ...state, issueTypes: state.issueTypes.filter((t) => t.id !== action.id) };

    case 'restoreDefaultTypes': {
      const custom = state.issueTypes.filter((t) => !t.builtIn);
      return { ...state, issueTypes: [...structuredClone(DEFAULT_ISSUE_TYPES), ...custom] };
    }

    case 'updateSettings':
      return { ...state, settings: { ...state.settings, ...action.patch } };

    case 'restoreDefaultSettings':
      return { ...state, settings: structuredClone(DEFAULT_SETTINGS) };

    case 'replaceAll':
      return action.state;

    default:
      return state;
  }
}

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */

interface AppContextValue {
  issues: Issue[];
  issueTypes: IssueType[];
  settings: Settings;
  /** Effort result per issue id, recomputed whenever any input changes. */
  results: Map<string, EffortResult>;
  totals: PortfolioTotals;
  accuracy: AccuracyStats;

  addIssue: () => void;
  duplicateIssue: (id: string) => void;
  updateIssue: (id: string, patch: Partial<Issue>) => void;
  deleteIssue: (id: string) => void;
  clearIssues: () => void;
  appendIssues: (issues: Issue[]) => void;
  upsertIssueType: (issueType: IssueType) => void;
  deleteIssueType: (id: string) => void;
  restoreDefaultTypes: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  restoreDefaultSettings: () => void;
  replaceAll: (state: PersistedState) => void;
  snapshot: () => PersistedState;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);

  useEffect(() => {
    saveState(state);
  }, [state]);

  const results = useMemo(() => {
    const map = new Map<string, EffortResult>();
    for (const issue of state.issues) {
      const type = state.issueTypes.find((t) => t.id === issue.typeId);
      map.set(issue.id, calculateIssueEffort(issue, type, state.settings));
    }
    return map;
  }, [state.issues, state.issueTypes, state.settings]);

  const totals = useMemo(
    () => calculatePortfolioTotals(state.issues, results, state.issueTypes, state.settings),
    [state.issues, results, state.issueTypes, state.settings],
  );

  const accuracy = useMemo(() => calculateAccuracy(state.issues, results), [state.issues, results]);

  const snapshot = useCallback(() => state, [state]);

  const value: AppContextValue = useMemo(
    () => ({
      issues: state.issues,
      issueTypes: state.issueTypes,
      settings: state.settings,
      results,
      totals,
      accuracy,
      addIssue: () => dispatch({ type: 'addIssue' }),
      duplicateIssue: (id) => dispatch({ type: 'duplicateIssue', id }),
      updateIssue: (id, patch) => dispatch({ type: 'updateIssue', id, patch }),
      deleteIssue: (id) => dispatch({ type: 'deleteIssue', id }),
      clearIssues: () => dispatch({ type: 'clearIssues' }),
      appendIssues: (issues) => dispatch({ type: 'appendIssues', issues }),
      upsertIssueType: (issueType) => dispatch({ type: 'upsertIssueType', issueType }),
      deleteIssueType: (id) => dispatch({ type: 'deleteIssueType', id }),
      restoreDefaultTypes: () => dispatch({ type: 'restoreDefaultTypes' }),
      updateSettings: (patch) => dispatch({ type: 'updateSettings', patch }),
      restoreDefaultSettings: () => dispatch({ type: 'restoreDefaultSettings' }),
      replaceAll: (next) => dispatch({ type: 'replaceAll', state: next }),
      snapshot,
    }),
    [state, results, totals, accuracy, snapshot],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs beside its provider
export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside <AppProvider>');
  return context;
}
