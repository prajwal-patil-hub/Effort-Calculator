/**
 * Pure construction and persistence helpers.
 *
 * Kept out of `AppContext.tsx` so that file exports components and hooks only
 * — both for fast-refresh granularity and because none of this needs React.
 */

import {
  DEFAULT_COMPLEXITY_ID,
  DEFAULT_FAMILIARITY_ID,
  DEFAULT_IMPACT_ID,
  DEFAULT_ISSUE_TYPES,
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  STORAGE_KEY,
} from '../defaults';
import type { Issue, IssueType, PersistedState, Settings } from '../types';

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function freshState(): PersistedState {
  return {
    version: SCHEMA_VERSION,
    issues: [],
    issueTypes: structuredClone(DEFAULT_ISSUE_TYPES),
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

export function blankIssue(issueTypes: IssueType[], settings: Settings): Issue {
  const type = issueTypes[0];
  const pick = (levels: { id: string }[], preferred: string) =>
    levels.some((l) => l.id === preferred) ? preferred : (levels[0]?.id ?? '');

  return {
    id: newId(),
    reference: '',
    typeId: type?.id ?? '',
    description: '',
    method: 'factor',
    complexityId: pick(settings.complexityLevels, DEFAULT_COMPLEXITY_ID),
    familiarityId: pick(settings.familiarityLevels, DEFAULT_FAMILIARITY_ID),
    impactId: pick(settings.impactLevels, DEFAULT_IMPACT_ID),
    riskBuffer: type?.defaultRiskBuffer ?? 15,
    optimistic: 0,
    mostLikely: 0,
    pessimistic: 0,
    manualHours: 0,
    actualHours: null,
    notes: '',
    createdAt: new Date().toISOString(),
  };
}

export function blankIssueType(): IssueType {
  return {
    id: newId(),
    name: 'New issue type',
    category: 'change',
    baseHours: 8,
    ratios: {
      analysis: 0.3,
      design: 0.15,
      development: 1,
      unitTesting: 0.3,
      codeReview: 0.2,
      qaRegression: 0.4,
      uatSupport: 0.1,
      deployment: 0.1,
      documentation: 0.1,
    },
    defaultRiskBuffer: 15,
    rationale: '',
    builtIn: false,
  };
}

/**
 * Merge a loaded document over the defaults.
 *
 * Anything the saved file is missing (because it predates a feature) is filled
 * in from defaults rather than left undefined, so old saves keep working after
 * an upgrade instead of producing NaN deep inside the calculator.
 */
export function reconcile(raw: unknown): PersistedState {
  const base = freshState();
  if (!raw || typeof raw !== 'object') return base;

  const loaded = raw as Partial<PersistedState>;

  const settings: Settings = {
    ...base.settings,
    ...(loaded.settings ?? {}),
    roles: { ...base.settings.roles, ...(loaded.settings?.roles ?? {}) },
    roleWeights: { ...base.settings.roleWeights, ...(loaded.settings?.roleWeights ?? {}) },
    defaultRoleMix: { ...base.settings.defaultRoleMix, ...(loaded.settings?.defaultRoleMix ?? {}) },
    complexityLevels: loaded.settings?.complexityLevels?.length
      ? loaded.settings.complexityLevels
      : base.settings.complexityLevels,
    familiarityLevels: loaded.settings?.familiarityLevels?.length
      ? loaded.settings.familiarityLevels
      : base.settings.familiarityLevels,
    impactLevels: loaded.settings?.impactLevels?.length
      ? loaded.settings.impactLevels
      : base.settings.impactLevels,
  };

  const issueTypes =
    Array.isArray(loaded.issueTypes) && loaded.issueTypes.length ? loaded.issueTypes : base.issueTypes;

  const template = blankIssue(issueTypes, settings);
  const issues = Array.isArray(loaded.issues)
    ? loaded.issues.map((issue) => ({ ...template, ...issue, id: issue?.id ?? newId() }))
    : [];

  return { version: SCHEMA_VERSION, issues, issueTypes, settings };
}

export function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    return reconcile(JSON.parse(raw));
  } catch (error) {
    console.warn('Could not read saved data; starting from defaults.', error);
    return freshState();
  }
}

export function saveState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    // Most likely the storage quota, or Safari private browsing.
    console.warn('Could not save data to this browser.', error);
  }
}
