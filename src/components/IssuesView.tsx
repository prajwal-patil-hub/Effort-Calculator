import { useMemo, useRef, useState } from 'react';

import { useApp } from '../store/AppContext';
import { blankIssue, reconcile } from '../store/factories';
import {
  formatCurrency,
  formatPercent,
  ratesAreUnset,
  round2,
} from '../calc/effort';
import { ACTIVITY_KEYS, ACTIVITY_LABELS } from '../types';
import type { EffortResult, Issue } from '../types';
import {
  exportCsv,
  exportJson,
  exportPdf,
  exportXlsx,
  importCsv,
  readFileAsText,
  type ExportBundle,
} from '../export/exporters';
import { CategoryDot, NumberField } from './ui';

const SAMPLE: { reference: string; typeId: string; description: string; complexityId: string; familiarityId: string; impactId: string }[] = [
  {
    reference: 'INC-4471',
    typeId: 'bug-sev1',
    description: 'Checkout fails with 500 for all card payments after 14:20 UTC',
    complexityId: 'high',
    familiarityId: 'familiar',
    impactId: 'few',
  },
  {
    reference: 'CR-1180',
    typeId: 'change-request',
    description: 'Add GST breakdown line to the customer invoice PDF',
    complexityId: 'medium',
    familiarityId: 'familiar',
    impactId: 'few',
  },
  {
    reference: 'INC-4488',
    typeId: 'data-fix',
    description: 'Correct duplicated ledger entries for 42 accounts created during the failed nightly job',
    complexityId: 'medium',
    familiarityId: 'some',
    impactId: 'single',
  },
  {
    reference: 'SEC-207',
    typeId: 'security-patch',
    description: 'Upgrade transitive dependency flagged by the scanner (CVE, high severity)',
    complexityId: 'low',
    familiarityId: 'some',
    impactId: 'several',
  },
];

export function IssuesView() {
  const app = useApp();
  const { issues, issueTypes, settings, results, totals, accuracy } = app;
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);

  const bundle: ExportBundle = useMemo(
    () => ({ issues, results, issueTypes, settings, totals, accuracy }),
    [issues, results, issueTypes, settings, totals, accuracy],
  );

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function loadSample() {
    const seeded: Issue[] = SAMPLE.map((s) => {
      const base = blankIssue(issueTypes, settings);
      const type = issueTypes.find((t) => t.id === s.typeId);
      return {
        ...base,
        ...s,
        typeId: type?.id ?? base.typeId,
        riskBuffer: type?.defaultRiskBuffer ?? base.riskBuffer,
      };
    });
    app.appendIssues(seeded);
    setNotice('Loaded four sample production issues. Delete them any time — they are just here to show the shape.');
  }

  async function onCsvChosen(file: File | undefined) {
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const { issues: imported, warnings } = importCsv(text, issueTypes, settings, () =>
        blankIssue(issueTypes, settings),
      );
      if (imported.length === 0) {
        setNotice(warnings[0] ?? 'No rows could be read from that file.');
        return;
      }
      app.appendIssues(imported);
      setNotice(
        `Imported ${imported.length} issue${imported.length === 1 ? '' : 's'}.` +
          (warnings.length ? ` ${warnings.join(' ')}` : ''),
      );
    } catch (error) {
      setNotice(`Could not read that file: ${(error as Error).message}`);
    } finally {
      if (csvInput.current) csvInput.current.value = '';
    }
  }

  async function onJsonChosen(file: File | undefined) {
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const parsed = JSON.parse(text);
      app.replaceAll(reconcile(parsed));
      setNotice('Backup restored. Issues, type catalog and settings were all replaced.');
    } catch (error) {
      setNotice(`That does not look like a valid backup file: ${(error as Error).message}`);
    } finally {
      if (jsonInput.current) jsonInput.current.value = '';
    }
  }

  const noRates = ratesAreUnset(settings);

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <div className="row">
            <button className="btn btn-primary" onClick={app.addIssue}>
              + Add issue
            </button>
            <button className="btn" onClick={() => csvInput.current?.click()}>
              Import CSV
            </button>
            <button className="btn" onClick={() => jsonInput.current?.click()}>
              Restore backup
            </button>
            {issues.length === 0 && (
              <button className="btn" onClick={loadSample}>
                Load sample issues
              </button>
            )}
          </div>
          <div className="row">
            <button className="btn" disabled={issues.length === 0} onClick={() => exportCsv(bundle)}>
              CSV
            </button>
            <button className="btn" disabled={issues.length === 0} onClick={() => void exportXlsx(bundle)}>
              Excel
            </button>
            <button className="btn" disabled={issues.length === 0} onClick={() => void exportPdf(bundle)}>
              PDF
            </button>
            <button className="btn" onClick={() => exportJson(app.snapshot())}>
              Backup
            </button>
            {issues.length > 0 && (
              <button
                className="btn btn-danger"
                onClick={() => {
                  if (confirm(`Delete all ${issues.length} issues? Your settings and type catalog are kept.`)) {
                    app.clearIssues();
                  }
                }}
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        <input
          ref={csvInput}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(e) => void onCsvChosen(e.target.files?.[0])}
        />
        <input
          ref={jsonInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => void onJsonChosen(e.target.files?.[0])}
        />

        {notice && (
          <div style={{ padding: '12px 16px 0' }}>
            <div className="banner">
              <span>{notice}</span>
              <button className="btn btn-icon" style={{ marginLeft: 'auto' }} onClick={() => setNotice(null)}>
                ✕
              </button>
            </div>
          </div>
        )}

        {issues.length === 0 ? (
          <div className="empty">
            <h3>No issues yet</h3>
            <p className="small">
              Add a row, pick the type of issue, describe it, and the effort is calculated for you —
              analysis through deployment, not just coding time.
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="issues">
              <thead>
                <tr>
                  <th className="col-expand" aria-label="Expand" />
                  <th className="col-ref">Ref</th>
                  <th className="col-type">Type of issue</th>
                  <th className="col-desc">Description</th>
                  <th className="col-method">Method</th>
                  <th className="col-inputs">Effort drivers</th>
                  <th className="col-num num">Effort</th>
                  <th className="col-num num">Days</th>
                  {!noRates && <th className="col-num num">Cost</th>}
                  <th className="col-actual num">Actual</th>
                  <th className="col-num num">Var</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <IssueRow
                    key={issue.id}
                    issue={issue}
                    result={results.get(issue.id)}
                    expanded={expanded.has(issue.id)}
                    onToggle={() => toggle(issue.id)}
                    showCost={!noRates}
                  />
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6} style={{ fontWeight: 650 }}>
                    {issues.length} issue{issues.length === 1 ? '' : 's'}
                  </td>
                  <td className="num total-hours">{round2(totals.totalHours)} h</td>
                  <td className="num total-hours">{round2(totals.totalDays)} d</td>
                  {!noRates && <td className="num total-hours">{formatCurrency(totals.totalCost, settings)}</td>}
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {noRates && issues.length > 0 && (
        <div className="banner">
          <span>
            <strong>Cost is hidden</strong> because no role rates are set. Open <em>Settings → Role rates</em> and
            enter your figures — they start at zero on purpose, so the calculator never shows you a cost it invented.
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function IssueRow({
  issue,
  result,
  expanded,
  onToggle,
  showCost,
}: {
  issue: Issue;
  result: EffortResult | undefined;
  expanded: boolean;
  onToggle: () => void;
  showCost: boolean;
}) {
  const app = useApp();
  const { settings, issueTypes } = app;
  const type = issueTypes.find((t) => t.id === issue.typeId);
  const set = (patch: Partial<Issue>) => app.updateIssue(issue.id, patch);

  const variance =
    result && issue.actualHours !== null && result.totalHours > 0
      ? ((issue.actualHours - result.totalHours) / result.totalHours) * 100
      : null;

  const varianceClass =
    variance === null
      ? ''
      : Math.abs(variance) <= 10
        ? 'variance-good'
        : Math.abs(variance) <= 30
          ? 'variance-warn'
          : 'variance-bad';

  const colSpan = showCost ? 12 : 11;

  return (
    <>
      <tr className={expanded ? 'expanded' : undefined}>
        <td>
          <button
            className="btn btn-icon"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={expanded ? 'Hide breakdown' : 'Show breakdown'}
            title={expanded ? 'Hide breakdown' : 'Show how this was calculated'}
          >
            {expanded ? '▾' : '▸'}
          </button>
        </td>

        <td>
          <input
            type="text"
            value={issue.reference}
            placeholder="JIRA-123"
            aria-label="Ticket reference"
            onChange={(e) => set({ reference: e.target.value })}
          />
        </td>

        <td>
          <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
            <CategoryDot category={type?.category ?? 'other'} />
            <select
              value={issue.typeId}
              aria-label="Type of issue"
              onChange={(e) => {
                const nextType = issueTypes.find((t) => t.id === e.target.value);
                // Re-seed the buffer from the new type, since a Sev-1 and a
                // config change carry very different levels of unknown.
                set({
                  typeId: e.target.value,
                  riskBuffer: nextType?.defaultRiskBuffer ?? issue.riskBuffer,
                });
              }}
            >
              {issueTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              {!type && <option value={issue.typeId}>(deleted type)</option>}
            </select>
          </div>
        </td>

        <td>
          <input
            type="text"
            value={issue.description}
            placeholder="What is wrong, or what is being changed?"
            aria-label="Description"
            onChange={(e) => set({ description: e.target.value })}
          />
        </td>

        <td>
          <select
            value={issue.method}
            aria-label="Estimation method"
            onChange={(e) => set({ method: e.target.value as Issue['method'] })}
          >
            <option value="factor">Factors</option>
            <option value="pert">PERT</option>
            <option value="manual">Manual</option>
          </select>
        </td>

        <td>
          {issue.method === 'factor' && (
            <div className="inputs-cell">
              <label className="mini flex-1">
                <span>Complexity</span>
                <select value={issue.complexityId} onChange={(e) => set({ complexityId: e.target.value })}>
                  {settings.complexityLevels.map((l) => (
                    <option key={l.id} value={l.id} title={l.hint}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mini flex-1">
                <span>Familiarity</span>
                <select value={issue.familiarityId} onChange={(e) => set({ familiarityId: e.target.value })}>
                  {settings.familiarityLevels.map((l) => (
                    <option key={l.id} value={l.id} title={l.hint}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mini flex-1">
                <span>Impact</span>
                <select value={issue.impactId} onChange={(e) => set({ impactId: e.target.value })}>
                  {settings.impactLevels.map((l) => (
                    <option key={l.id} value={l.id} title={l.hint}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mini w-56">
                <span>Risk %</span>
                <NumberField
                  value={issue.riskBuffer}
                  max={200}
                  onChange={(v) => set({ riskBuffer: v ?? 0 })}
                  ariaLabel="Risk buffer percent"
                />
              </label>
            </div>
          )}

          {issue.method === 'pert' && (
            <div className="inputs-cell">
              <label className="mini w-64">
                <span>Optimistic</span>
                <NumberField value={issue.optimistic} step={0.5} onChange={(v) => set({ optimistic: v ?? 0 })} />
              </label>
              <label className="mini w-64">
                <span>Most likely</span>
                <NumberField value={issue.mostLikely} step={0.5} onChange={(v) => set({ mostLikely: v ?? 0 })} />
              </label>
              <label className="mini w-64">
                <span>Pessimistic</span>
                <NumberField value={issue.pessimistic} step={0.5} onChange={(v) => set({ pessimistic: v ?? 0 })} />
              </label>
              {result?.pert && result.pert.standardDeviation > 0 && (
                <span className="pill" title="68% confidence interval (expected ± 1 standard deviation)">
                  ±{round2(result.pert.standardDeviation)} h
                </span>
              )}
            </div>
          )}

          {issue.method === 'manual' && (
            <div className="inputs-cell">
              <label className="mini w-64">
                <span>Hours</span>
                <NumberField value={issue.manualHours} step={0.5} onChange={(v) => set({ manualHours: v ?? 0 })} />
              </label>
              <span className="small faint">Entered directly — no breakdown.</span>
            </div>
          )}
        </td>

        <td className="num total-hours">
          {round2(result?.totalHours ?? 0)} h
          {result && result.warnings.length > 0 && (
            <span className="warn-flag" title={result.warnings.join('\n')}>
              {' '}
              ⚠
            </span>
          )}
        </td>

        <td className="num">{round2(result?.totalDays ?? 0)} d</td>

        {showCost && <td className="num">{formatCurrency(result?.totalCost ?? 0, settings)}</td>}

        <td>
          <NumberField
            value={issue.actualHours}
            step={0.5}
            allowEmpty
            placeholder="—"
            ariaLabel="Actual hours spent"
            onChange={(v) => set({ actualHours: v })}
          />
        </td>

        <td className={`num ${varianceClass}`}>{variance === null ? '—' : formatPercent(variance, 0)}</td>

        <td>
          <div className="row" style={{ flexWrap: 'nowrap', gap: 0 }}>
            <button
              className="btn btn-icon"
              title="Duplicate this issue"
              aria-label="Duplicate issue"
              onClick={() => app.duplicateIssue(issue.id)}
            >
              ⧉
            </button>
            <button
              className="btn btn-icon"
              title="Delete this issue"
              aria-label="Delete issue"
              onClick={() => app.deleteIssue(issue.id)}
            >
              🗑
            </button>
          </div>
        </td>
      </tr>

      {expanded && (
        <tr>
          <td className="breakdown-cell" colSpan={colSpan}>
            <Breakdown issue={issue} result={result} />
          </td>
        </tr>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

function Breakdown({ issue, result }: { issue: Issue; result: EffortResult | undefined }) {
  const app = useApp();
  const { settings, issueTypes } = app;
  const type = issueTypes.find((t) => t.id === issue.typeId);
  const set = (patch: Partial<Issue>) => app.updateIssue(issue.id, patch);

  if (!result) return <div className="breakdown">No result for this row.</div>;

  const peak = result.activities
    ? Math.max(...ACTIVITY_KEYS.map((k) => result.activities![k]), 0.0001)
    : 0;

  return (
    <>
    {/* Drivers that are neutral by default live here rather than in the main
        table, so the common case stays a three-second row to fill in. */}
    <div className="extra-drivers">
      {issue.method === 'factor' && (
        <>
          <label className="mini">
            <span>Who is doing it</span>
            <select value={issue.skillId} onChange={(e) => set({ skillId: e.target.value })}>
              {settings.skillLevels.map((l) => (
                <option key={l.id} value={l.id} title={l.hint}>
                  {l.label} · ×{l.multiplier}
                </option>
              ))}
            </select>
          </label>
          <label className="mini">
            <span>How well defined</span>
            <select value={issue.clarityId} onChange={(e) => set({ clarityId: e.target.value })}>
              {settings.clarityLevels.map((l) => (
                <option key={l.id} value={l.id} title={l.hint}>
                  {l.label} · ×{l.multiplier}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className="mini">
        <span>Blocked / waiting (days)</span>
        <NumberField
          value={issue.blockedDays}
          step={0.5}
          onChange={(v) => set({ blockedDays: v ?? 0 })}
          ariaLabel="Blocked days"
        />
      </label>
      <span className="small faint" style={{ alignSelf: 'flex-end', paddingBottom: 6 }}>
        Blocked time moves the finish date. It adds no hours and no cost.
      </span>
    </div>

    <div className="breakdown">
      <div>
        <h4>How this number was reached</h4>

        {result.factors && type && (
          <>
            <div className="formula">
              {result.factors.baseHours} h base × {result.factors.complexity} complexity ×{' '}
              {result.factors.familiarity} familiarity × {result.factors.impact} impact ×{' '}
              {result.factors.skill} skill × {result.factors.clarity} clarity ={' '}
              {round2(result.factors.adjustedDevelopmentHours)} h development
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>
              Every activity below is a fixed ratio of that development figure, set per issue type.
              {result.fixedOverheadHours > 0 && (
                <>
                  {' '}
                  The {round2(result.fixedOverheadHours)} h of process overhead is added flat afterwards —
                  raising a change record costs the same whatever the size of the fix.
                </>
              )}
            </p>
          </>
        )}

        {result.pert && (
          <>
            <div className="formula">
              ({issue.optimistic} + 4×{issue.mostLikely} + {issue.pessimistic}) ÷ 6 ={' '}
              {round2(result.pert.expected)} h
            </div>
            <div className="bd-list" style={{ marginTop: 10 }}>
              <div className="bd-row">
                <span>Standard deviation</span>
                <span className="v">± {round2(result.pert.standardDeviation)} h</span>
              </div>
              <div className="bd-row">
                <span>68% confidence</span>
                <span className="v">
                  {round2(result.pert.low68)} – {round2(result.pert.high68)} h
                </span>
              </div>
              <div className="bd-row">
                <span>95% confidence</span>
                <span className="v">
                  {round2(result.pert.low95)} – {round2(result.pert.high95)} h
                </span>
              </div>
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>
              Commit to the 95% figure if the date is externally promised; quote the expected value internally.
            </p>
          </>
        )}

        {issue.method === 'manual' && (
          <p className="small muted">
            Entered directly as {issue.manualHours} h. Nothing is derived, so nothing is broken down.
          </p>
        )}

        {result.warnings.length > 0 && (
          <div className="banner banner-warn" style={{ marginTop: 12 }}>
            <span>{result.warnings.join(' ')}</span>
          </div>
        )}

        {type?.rationale && (
          <p className="small muted" style={{ marginTop: 12 }}>
            <strong>{type.name}:</strong> {type.rationale}
          </p>
        )}
      </div>

      {result.activities && (
        <div>
          <h4>Activity breakdown</h4>
          <div className="bd-list">
            {ACTIVITY_KEYS.map((key) => {
              const hours = result.activities![key];
              if (hours <= 0) return null;
              return (
                <div key={key}>
                  <div className="bd-row">
                    <span>{ACTIVITY_LABELS[key]}</span>
                    <span className="v">{round2(hours)} h</span>
                  </div>
                  <div className="bd-bar" style={{ width: `${(hours / peak) * 100}%` }} />
                </div>
              );
            })}
            <div className="bd-row sub">
              <span>Subtotal</span>
              <span className="v">{round2(result.subtotalHours)} h</span>
            </div>
            <div className="bd-row">
              <span>Contingency ({issue.riskBuffer}%)</span>
              <span className="v">+ {round2(result.riskHours)} h</span>
            </div>
            {result.fixedOverheadHours > 0 && (
              <div className="bd-row">
                <span title="Change control, review and audit evidence. Flat — not scaled by the size of the work, and not buffered.">
                  Process overhead (flat)
                </span>
                <span className="v">+ {round2(result.fixedOverheadHours)} h</span>
              </div>
            )}
            <div className="bd-row grand">
              <span>Total effort</span>
              <span className="v">
                {round2(result.totalHours)} h · {round2(result.totalDays)} d
              </span>
            </div>
          </div>
        </div>
      )}

      <div>
        <h4>Who does the work</h4>
        <div className="bd-list">
          {(['dev', 'qa', 'ba', 'devops'] as const).map((role) => {
            const hours = result.hoursByRole[role];
            if (hours <= 0.005) return null;
            const cost = result.costByRole[role];
            return (
              <div className="bd-row" key={role}>
                <span>{settings.roles[role].label}</span>
                <span className="v">
                  {round2(hours)} h{cost > 0 ? ` · ${formatCurrency(cost, settings)}` : ''}
                </span>
              </div>
            );
          })}
          {result.totalCost > 0 && (
            <div className="bd-row grand">
              <span>Cost</span>
              <span className="v">{formatCurrency(result.totalCost, settings)}</span>
            </div>
          )}
        </div>
        {result.totalCost === 0 && (
          <p className="small faint" style={{ marginTop: 8 }}>
            Set role rates in Settings to see cost here.
          </p>
        )}

        <h4 style={{ marginTop: 16 }}>How long it takes</h4>
        <div className="bd-list">
          <div className="bd-row">
            <span>Effort</span>
            <span className="v">
              {round2(result.totalHours)} h · {round2(result.totalDays)} ideal d
            </span>
          </div>
          <div className="bd-row">
            <span title={`At ${Math.round(settings.focusFactor * 100)}% focus — the rest of the day goes to meetings, review and context-switching.`}>
              At {Math.round(settings.focusFactor * 100)}% focus
            </span>
            <span className="v">{round2(result.duration.workingDays)} working d</span>
          </div>
          {result.duration.blockedDays > 0 && (
            <div className="bd-row">
              <span>Blocked / waiting</span>
              <span className="v">+ {round2(result.duration.blockedDays)} d</span>
            </div>
          )}
          <div className="bd-row grand">
            <span>Elapsed</span>
            <span className="v">{round2(result.duration.elapsedDays)} d</span>
          </div>
        </div>
        <p className="small faint" style={{ marginTop: 6 }}>
          Effort is what you bill. Elapsed is what you promise.
        </p>

        {issue.actualHours !== null && result.totalHours > 0 && (
          <>
            <h4 style={{ marginTop: 16 }}>Estimate vs actual</h4>
            <div className="bd-list">
              <div className="bd-row">
                <span>Estimated</span>
                <span className="v">{round2(result.totalHours)} h</span>
              </div>
              <div className="bd-row">
                <span>Actual</span>
                <span className="v">{round2(issue.actualHours)} h</span>
              </div>
              <div className="bd-row sub">
                <span>Variance</span>
                <span className="v">
                  {formatPercent(((issue.actualHours - result.totalHours) / result.totalHours) * 100)}
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
    </>
  );
}
