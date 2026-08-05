import { useState } from 'react';

import { useApp } from '../store/AppContext';
import { blankIssueType } from '../store/factories';
import { CURRENCY_PRESETS } from '../defaults';
import { round2 } from '../calc/effort';
import { ACTIVITY_KEYS, ACTIVITY_LABELS, ROLE_KEYS } from '../types';
import type { IssueType, MultiplierLevel, RoleKey, Settings } from '../types';
import { CategoryDot, Modal, NumberField } from './ui';

export function SettingsView() {
  const app = useApp();
  const { settings, issueTypes, issues } = app;
  const [editing, setEditing] = useState<IssueType | null>(null);

  function patch(p: Partial<Settings>) {
    app.updateSettings(p);
  }

  function setLevels(
    key: 'complexityLevels' | 'familiarityLevels' | 'impactLevels' | 'skillLevels' | 'clarityLevels',
    id: string,
    multiplier: number,
  ) {
    patch({
      [key]: settings[key].map((l) => (l.id === id ? { ...l, multiplier } : l)),
    } as Partial<Settings>);
  }

  const usageCount = (typeId: string) => issues.filter((i) => i.typeId === typeId).length;

  return (
    <div className="stack">
      <div className="banner">
        <span>
          These are the numbers behind every estimate. They ship as <strong>industry heuristics, not measurements
          of your team</strong> — so treat them as a starting point. Once you have logged actuals against twenty or so
          closed issues, come back and adjust the baselines to match what the Dashboard tells you.
        </span>
      </div>

      {/* ---------------- Basics ---------------- */}
      <div className="card">
        <div className="card-head">
          <h2>Basics</h2>
        </div>
        <div className="card-body">
          <div className="settings-grid">
            <label className="field">
              Working hours per day
              <NumberField
                value={settings.hoursPerDay}
                min={1}
                max={24}
                step={0.5}
                onChange={(v) => patch({ hoursPerDay: v ?? 8 })}
              />
              <span className="faint">Used to convert hours into person-days.</span>
            </label>

            <label className="field">
              Focus factor (%)
              <NumberField
                value={Math.round(settings.focusFactor * 100)}
                min={5}
                max={100}
                step={5}
                onChange={(v) => patch({ focusFactor: Math.min(1, (v ?? 65) / 100) })}
              />
              <span className="faint">
                Share of the day actually spent on the issue. Affects elapsed days only — never effort or cost.
              </span>
            </label>

            <label className="field">
              Currency
              <select
                value={settings.currencyCode}
                onChange={(e) => {
                  const preset = CURRENCY_PRESETS.find((c) => c.code === e.target.value);
                  patch({
                    currencyCode: e.target.value,
                    currencySymbol: preset?.symbol ?? settings.currencySymbol,
                  });
                }}
              >
                {CURRENCY_PRESETS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.symbol} {c.code}
                  </option>
                ))}
                {!CURRENCY_PRESETS.some((c) => c.code === settings.currencyCode) && (
                  <option value={settings.currencyCode}>{settings.currencyCode}</option>
                )}
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* ---------------- Role rates ---------------- */}
      <div className="card">
        <div className="card-head">
          <h2>Role rates</h2>
          <span className="small faint">cost per hour in {settings.currencyCode}</span>
        </div>
        <div className="card-body">
          <p className="small muted" style={{ marginTop: 0 }}>
            Rates start at zero deliberately — an invented rate would produce an invented cost that looks credible.
            Cost stays hidden until at least one rate is set.
          </p>
          <div className="settings-grid">
            {ROLE_KEYS.map((role) => (
              <label className="field" key={role}>
                <input
                  type="text"
                  value={settings.roles[role].label}
                  aria-label={`${role} name`}
                  onChange={(e) =>
                    patch({
                      roles: { ...settings.roles, [role]: { ...settings.roles[role], label: e.target.value } },
                    })
                  }
                />
                <NumberField
                  value={settings.roles[role].rate}
                  step={50}
                  onChange={(v) =>
                    patch({
                      roles: { ...settings.roles, [role]: { ...settings.roles[role], rate: v ?? 0 } },
                    })
                  }
                />
                <span className="faint">
                  {settings.currencySymbol}
                  {settings.roles[role].rate.toLocaleString()} / hour ·{' '}
                  {settings.currencySymbol}
                  {(settings.roles[role].rate * settings.hoursPerDay).toLocaleString()} / day
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* ---------------- Multiplier tables ---------------- */}
      <div className="chart-grid">
        <MultiplierCard
          title="Complexity"
          note="How hard the work itself is."
          levels={settings.complexityLevels}
          onChange={(id, m) => setLevels('complexityLevels', id, m)}
        />
        <MultiplierCard
          title="Familiarity"
          note="How well the team knows this part of the codebase."
          levels={settings.familiarityLevels}
          onChange={(id, m) => setLevels('familiarityLevels', id, m)}
        />
        <MultiplierCard
          title="Impact breadth"
          note="How many modules or systems the change touches."
          levels={settings.impactLevels}
          onChange={(id, m) => setLevels('impactLevels', id, m)}
        />
        <MultiplierCard
          title="Skill / seniority"
          note="Experience of whoever picks the issue up — separate from how well they know this codebase."
          levels={settings.skillLevels}
          onChange={(id, m) => setLevels('skillLevels', id, m)}
        />
        <MultiplierCard
          title="Clarity / reproducibility"
          note="How well defined the issue is on arrival. Usually the largest unknown on a production defect."
          levels={settings.clarityLevels}
          onChange={(id, m) => setLevels('clarityLevels', id, m)}
        />
      </div>

      {/* ---------------- Role weight matrix ---------------- */}
      <div className="card">
        <div className="card-head">
          <h2>Who performs each activity</h2>
          <span className="small faint">rows should add up to 1</span>
        </div>
        <div className="card-body">
          <p className="small muted" style={{ marginTop: 0 }}>
            This matrix turns activity hours into cost. If a row does not add up to 1 the calculator normalises it, so
            an entry of 2 / 2 / 0 / 0 behaves the same as 0.5 / 0.5 / 0 / 0.
          </p>
          <div className="matrix-scroll">
            <table className="matrix">
              <thead>
                <tr>
                  <th>Activity</th>
                  {ROLE_KEYS.map((r) => (
                    <th key={r}>{settings.roles[r].label}</th>
                  ))}
                  <th>Sum</th>
                </tr>
              </thead>
              <tbody>
                {ACTIVITY_KEYS.map((activity) => {
                  const row = settings.roleWeights[activity];
                  const sum = ROLE_KEYS.reduce((s, r) => s + (row?.[r] ?? 0), 0);
                  return (
                    <tr key={activity}>
                      <td>{ACTIVITY_LABELS[activity]}</td>
                      {ROLE_KEYS.map((role) => (
                        <td key={role}>
                          <NumberField
                            value={row?.[role] ?? 0}
                            step={0.1}
                            max={10}
                            ariaLabel={`${ACTIVITY_LABELS[activity]} ${role} weight`}
                            onChange={(v) =>
                              patch({
                                roleWeights: {
                                  ...settings.roleWeights,
                                  [activity]: { ...row, [role]: v ?? 0 },
                                },
                              })
                            }
                          />
                        </td>
                      ))}
                      <td className={Math.abs(sum - 1) < 0.001 ? 'row-sum-ok' : 'row-sum-bad'}>{round2(sum)}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td>
                    <strong>PERT / manual default mix</strong>
                    <div className="small faint">applied when there is no activity breakdown</div>
                  </td>
                  {ROLE_KEYS.map((role) => (
                    <td key={role}>
                      <NumberField
                        value={settings.defaultRoleMix[role]}
                        step={0.05}
                        max={10}
                        ariaLabel={`default mix ${role}`}
                        onChange={(v) =>
                          patch({ defaultRoleMix: { ...settings.defaultRoleMix, [role]: v ?? 0 } })
                        }
                      />
                    </td>
                  ))}
                  <td
                    className={
                      Math.abs(ROLE_KEYS.reduce((s, r) => s + settings.defaultRoleMix[r], 0) - 1) < 0.001
                        ? 'row-sum-ok'
                        : 'row-sum-bad'
                    }
                  >
                    {round2(ROLE_KEYS.reduce((s, r) => s + settings.defaultRoleMix[r], 0))}
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Fixed process overhead</strong>
                    <div className="small faint">approvals, reviews and audit trail</div>
                  </td>
                  {ROLE_KEYS.map((role) => (
                    <td key={role}>
                      <NumberField
                        value={settings.overheadRoleMix[role]}
                        step={0.05}
                        max={10}
                        ariaLabel={`overhead mix ${role}`}
                        onChange={(v) =>
                          patch({ overheadRoleMix: { ...settings.overheadRoleMix, [role]: v ?? 0 } })
                        }
                      />
                    </td>
                  ))}
                  <td
                    className={
                      Math.abs(ROLE_KEYS.reduce((s, r) => s + settings.overheadRoleMix[r], 0) - 1) < 0.001
                        ? 'row-sum-ok'
                        : 'row-sum-bad'
                    }
                  >
                    {round2(ROLE_KEYS.reduce((s, r) => s + settings.overheadRoleMix[r], 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ---------------- Issue type catalog ---------------- */}
      <div className="card">
        <div className="card-head">
          <h2>Issue type catalog</h2>
          <div className="row">
            <button className="btn btn-sm" onClick={() => setEditing(blankIssueType())}>
              + Add type
            </button>
            <button
              className="btn btn-sm"
              title="Reset the fourteen built-in types to their shipped values. Your custom types are kept."
              onClick={() => {
                if (confirm('Reset all built-in types to their default baselines? Custom types are kept.')) {
                  app.restoreDefaultTypes();
                }
              }}
            >
              Restore built-ins
            </button>
          </div>
        </div>
        <div className="type-list">
          {issueTypes.map((type) => {
            const ratioSum = ACTIVITY_KEYS.reduce((s, k) => s + (type.ratios[k] ?? 0), 0);
            const used = usageCount(type.id);
            return (
              <div className="type-item" key={type.id}>
                <CategoryDot category={type.category} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="type-name">{type.name}</div>
                  <div className="type-meta">
                    {type.baseHours} h base · ×{round2(ratioSum)} across activities ·{' '}
                    {type.defaultRiskBuffer}% contingency · +{type.fixedOverheadHours ?? 0} h process ·{' '}
                    <strong>
                      {round2(
                        type.baseHours * ratioSum * (1 + type.defaultRiskBuffer / 100) +
                          (type.fixedOverheadHours ?? 0),
                      )}{' '}
                      h
                    </strong>{' '}
                    at medium/familiar/1-module
                    {used > 0 && ` · used by ${used} issue${used === 1 ? '' : 's'}`}
                  </div>
                </div>
                {!type.builtIn && <span className="pill">custom</span>}
                <button className="btn btn-sm" onClick={() => setEditing(type)}>
                  Edit
                </button>
                <button
                  className="btn btn-icon"
                  aria-label={`Delete ${type.name}`}
                  onClick={() => {
                    const warning =
                      used > 0
                        ? `${used} issue${used === 1 ? '' : 's'} still use "${type.name}". They will show a warning until you pick a new type for them. Delete anyway?`
                        : `Delete "${type.name}"?`;
                    if (confirm(warning)) app.deleteIssueType(type.id);
                  }}
                >
                  🗑
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* ---------------- Danger zone ---------------- */}
      <div className="card">
        <div className="card-head">
          <h2>Reset</h2>
        </div>
        <div className="card-body row">
          <button
            className="btn"
            onClick={() => {
              if (confirm('Reset all settings — rates, multipliers, role weights — to their defaults? Issues are kept.')) {
                app.restoreDefaultSettings();
              }
            }}
          >
            Reset settings to defaults
          </button>
          <span className="small faint">Your issues are not touched.</span>
        </div>
      </div>

      {editing && (
        <TypeEditor
          type={editing}
          onCancel={() => setEditing(null)}
          onSave={(next) => {
            app.upsertIssueType(next);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function MultiplierCard({
  title,
  note,
  levels,
  onChange,
}: {
  title: string;
  note: string;
  levels: MultiplierLevel[];
  onChange: (id: string, multiplier: number) => void;
}) {
  return (
    <div className="card">
      <div className="card-head">
        <h2>{title}</h2>
      </div>
      <div className="card-body">
        <p className="small muted" style={{ marginTop: 0 }}>
          {note}
        </p>
        <table className="plain">
          <tbody>
            {levels.map((level) => (
              <tr key={level.id}>
                <td>
                  <div>{level.label}</div>
                  <div className="small faint">{level.hint}</div>
                </td>
                <td style={{ width: 100 }}>
                  <NumberField
                    value={level.multiplier}
                    min={0.05}
                    max={20}
                    step={0.05}
                    ariaLabel={`${level.label} multiplier`}
                    onChange={(v) => onChange(level.id, v ?? 1)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TypeEditor({
  type,
  onSave,
  onCancel,
}: {
  type: IssueType;
  onSave: (type: IssueType) => void;
  onCancel: () => void;
}) {
  const { settings } = useApp();
  const [draft, setDraft] = useState<IssueType>(structuredClone(type));

  const ratioSum = ACTIVITY_KEYS.reduce((s, k) => s + (draft.ratios[k] ?? 0), 0);
  const subtotal = draft.baseHours * ratioSum;
  const overhead = draft.fixedOverheadHours ?? 0;
  const total = subtotal * (1 + draft.defaultRiskBuffer / 100) + overhead;

  return (
    <Modal
      title={type.builtIn ? `Edit ${type.name}` : 'Issue type'}
      onClose={onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => onSave(draft)}>
            Save type
          </button>
        </>
      }
    >
      <div className="settings-grid">
        <label className="field" style={{ gridColumn: 'span 2' }}>
          Name
          <input type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label className="field">
          Category
          <select
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value as IssueType['category'] })}
          >
            <option value="bug">Bug</option>
            <option value="change">Change</option>
            <option value="ops">Operations</option>
            <option value="discovery">Discovery</option>
          </select>
        </label>
        <label className="field">
          Base development hours
          <NumberField value={draft.baseHours} step={0.5} onChange={(v) => setDraft({ ...draft, baseHours: v ?? 0 })} />
          <span className="faint">At medium complexity, familiar code, one module.</span>
        </label>
        <label className="field">
          Default contingency %
          <NumberField
            value={draft.defaultRiskBuffer}
            max={200}
            onChange={(v) => setDraft({ ...draft, defaultRiskBuffer: v ?? 0 })}
          />
        </label>
        <label className="field">
          Fixed process hours
          <NumberField
            value={draft.fixedOverheadHours ?? 0}
            step={0.25}
            onChange={(v) => setDraft({ ...draft, fixedOverheadHours: v ?? 0 })}
          />
          <span className="faint">
            Change control, review, audit evidence. Added flat — not scaled by size, not buffered.
          </span>
        </label>
      </div>

      <hr className="divider" />

      <div>
        <h3 style={{ fontSize: 13, marginBottom: 4 }}>Activity ratios</h3>
        <p className="small muted" style={{ marginTop: 0 }}>
          Each value is a multiple of the development hours above. Development is fixed at 1 — it is the unit
          everything else is measured against. Raise <em>Analysis</em> for types where finding the problem is the
          hard part.
        </p>
        <div className="ratio-grid">
          {ACTIVITY_KEYS.map((key) => (
            <label className="field" key={key}>
              {ACTIVITY_LABELS[key]}
              <NumberField
                value={draft.ratios[key] ?? 0}
                step={0.05}
                max={20}
                onChange={(v) => setDraft({ ...draft, ratios: { ...draft.ratios, [key]: v ?? 0 } })}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="banner">
        <span>
          A <strong>medium complexity, familiar codebase, single module</strong> issue of this type comes out at{' '}
          <strong>
            {round2(total)} h ({round2(total / (settings.hoursPerDay || 8))} person-days)
          </strong>
          {' '}— {draft.baseHours} h development × {round2(ratioSum)} across activities = {round2(subtotal)} h,
          plus {draft.defaultRiskBuffer}% contingency
          {overhead > 0 ? `, plus ${round2(overhead)} h flat process overhead` : ''}.
        </span>
      </div>

      <label className="field">
        Rationale (why this shape?)
        <textarea
          rows={3}
          value={draft.rationale}
          onChange={(e) => setDraft({ ...draft, rationale: e.target.value })}
          placeholder="Shown in the breakdown panel to explain the estimate to whoever questions it."
        />
      </label>
    </Modal>
  );
}

export type { RoleKey };
