import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';

import { useApp } from '../store/AppContext';
import { formatCurrency, formatPercent, ratesAreUnset, round2 } from '../calc/effort';
import { ACTIVITY_KEYS, ACTIVITY_LABELS, ROLE_KEYS } from '../types';

const SERIES = ['#2f6bff', '#f5a524', '#8e4ec6', '#29a35a', '#e5484d', '#00a2c7', '#d6409f', '#6b7280'];

const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--text)',
};

const AXIS_TICK = { fontSize: 11, fill: 'var(--text-muted)' };

/**
 * Recharts types tooltip callback values as possibly-undefined unions, so the
 * narrowing happens here once instead of at every call site.
 */
function hours(value: unknown): string {
  return `${Number(value ?? 0)} h`;
}

function payloadOf(item: unknown): { name?: string; count?: number } {
  return (item as { payload?: { name?: string; count?: number } })?.payload ?? {};
}

/** Round an axis maximum up to a readable step (5, 10, 25, 50, 100 …). */
function niceCeiling(value: number): number {
  if (value <= 10) return Math.ceil(value);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / (magnitude / 2)) * (magnitude / 2);
}

export function DashboardView() {
  const { issues, settings, totals, accuracy, results } = useApp();
  const noRates = ratesAreUnset(settings);

  if (issues.length === 0) {
    return (
      <div className="card">
        <div className="empty">
          <h3>Nothing to summarise yet</h3>
          <p className="small">Add issues on the Issues tab and the totals, charts and accuracy tracking appear here.</p>
        </div>
      </div>
    );
  }

  const activityData = ACTIVITY_KEYS.map((key) => ({
    name: ACTIVITY_LABELS[key],
    hours: round2(totals.hoursByActivity[key]),
  }))
    .concat(
      totals.contingencyHours > 0 ? [{ name: 'Contingency', hours: round2(totals.contingencyHours) }] : [],
    )
    .concat(
      totals.fixedOverheadHours > 0
        ? [{ name: 'Process overhead', hours: round2(totals.fixedOverheadHours) }]
        : [],
    )
    .concat(
      totals.unbrokenDownHours > 0
        ? [{ name: 'PERT / manual', hours: round2(totals.unbrokenDownHours) }]
        : [],
    )
    .filter((d) => d.hours > 0);

  // Distinct colour per slice rather than per category: two "ops" types would
  // otherwise both be orange, which makes the pie impossible to read.
  const typeData = totals.hoursByType.map((t, i) => ({
    name: t.typeName,
    hours: round2(t.hours),
    count: t.count,
    fill: SERIES[i % SERIES.length],
  }));

  // Presented in the order the levels are defined (Trivial → Very High) rather
  // than by size, so the bars read as a scale.
  const complexityOrder = settings.complexityLevels.map((l) => l.label);
  const complexityData = [...totals.hoursByComplexity]
    .sort((a, b) => complexityOrder.indexOf(a.label) - complexityOrder.indexOf(b.label))
    .map((c) => ({
      name: c.label,
      hours: round2(c.hours),
      count: c.count,
    }));

  const roleData = ROLE_KEYS.map((role) => ({
    name: settings.roles[role].label,
    hours: round2(totals.hoursByRole[role]),
    cost: Math.round(totals.costByRole[role]),
  })).filter((r) => r.hours > 0);

  // Only issues with an actual logged can appear on the accuracy scatter.
  const accuracyPoints = issues
    .filter((i) => i.actualHours !== null)
    .map((i) => {
      const result = results.get(i.id);
      return {
        reference: i.reference || '(no ref)',
        estimated: round2(result?.totalHours ?? 0),
        actual: round2(i.actualHours ?? 0),
      };
    })
    .filter((p) => p.estimated > 0);

  // Rounded up to a whole number of hours: a raw `max * 1.1` puts float noise
  // like "53.99900000000001 h" straight onto the axis tick labels.
  const accuracyMax = niceCeiling(Math.max(1, ...accuracyPoints.flatMap((p) => [p.estimated, p.actual])) * 1.1);

  return (
    <div className="stack">
      <div className="kpi-grid">
        <div className="kpi">
          <div className="k">Issues</div>
          <div className="v">{totals.issueCount}</div>
          <div className="sub">{typeData.length} distinct type{typeData.length === 1 ? '' : 's'}</div>
        </div>
        <div className="kpi">
          <div className="k">Total effort</div>
          <div className="v">{round2(totals.totalHours)} h</div>
          <div className="sub">across all activities, contingency included</div>
        </div>
        <div className="kpi">
          <div className="k">Person-days</div>
          <div className="v">{round2(totals.totalDays)} d</div>
          <div className="sub">at {settings.hoursPerDay} h per day</div>
        </div>
        <div className="kpi">
          <div className="k">Elapsed, in sequence</div>
          <div className="v">{round2(totals.totalElapsedDays)} d</div>
          <div className="sub">
            at {Math.round(settings.focusFactor * 100)}% focus, blocked time included
          </div>
        </div>
        <div className="kpi">
          <div className="k">Estimated cost</div>
          <div className="v">{noRates ? '—' : formatCurrency(totals.totalCost, settings)}</div>
          <div className="sub">{noRates ? 'set role rates in Settings' : `${settings.currencyCode}, by role`}</div>
        </div>
      </div>

      <div className="chart-grid">
        <div className="card">
          <div className="card-head">
            <h3>Where the effort goes</h3>
            <span className="small faint">by activity</span>
          </div>
          <div className="card-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityData} layout="vertical" margin={{ left: 10, right: 20, top: 4, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" />
                  <XAxis type="number" tick={AXIS_TICK} stroke="var(--border)" />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={140}
                    tick={AXIS_TICK}
                    stroke="var(--border)"
                  />
                  <Tooltip
                    formatter={(v: unknown) => [hours(v), 'Effort']}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Bar dataKey="hours" fill="#2f6bff" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="small faint" style={{ marginTop: 6 }}>
              If development is under half the total, the model is working — the rest is the work people forget to quote.
            </p>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Effort by issue type</h3>
            <span className="small faint">hours</span>
          </div>
          <div className="card-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={typeData}
                    dataKey="hours"
                    nameKey="name"
                    innerRadius="45%"
                    outerRadius="76%"
                    paddingAngle={1}
                    stroke="var(--surface)"
                  >
                    {typeData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: unknown, _n: unknown, item: unknown) => {
                      const p = payloadOf(item);
                      return [`${hours(v)} · ${p.count ?? 0} issue(s)`, p.name ?? ''];
                    }}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: 'var(--text-muted)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Effort by complexity</h3>
            <span className="small faint">factor-driven issues only</span>
          </div>
          <div className="card-body">
            {complexityData.length === 0 ? (
              <p className="muted small">No factor-driven issues yet — complexity only applies to that method.</p>
            ) : (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={complexityData} margin={{ left: 0, right: 12, top: 4, bottom: 4 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="name" tick={AXIS_TICK} stroke="var(--border)" />
                    <YAxis tick={AXIS_TICK} stroke="var(--border)" />
                    <Tooltip
                      formatter={(v: unknown, _n: unknown, item: unknown) => [
                        `${hours(v)} · ${payloadOf(item).count ?? 0} issue(s)`,
                        'Effort',
                      ]}
                      contentStyle={TOOLTIP_STYLE}
                    />
                    <Bar dataKey="hours" radius={[3, 3, 0, 0]}>
                      {complexityData.map((entry, i) => (
                        <Cell key={entry.name} fill={SERIES[i % SERIES.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Effort and cost by role</h3>
            <span className="small faint">{noRates ? 'rates not set' : settings.currencyCode}</span>
          </div>
          <div className="card-body">
            <table className="plain">
              <thead>
                <tr>
                  <th>Role</th>
                  <th style={{ textAlign: 'right' }}>Hours</th>
                  <th style={{ textAlign: 'right' }}>Days</th>
                  <th style={{ textAlign: 'right' }}>Rate</th>
                  <th style={{ textAlign: 'right' }}>Cost</th>
                </tr>
              </thead>
              <tbody>
                {roleData.map((r, i) => {
                  const role = ROLE_KEYS[ROLE_KEYS.findIndex((k) => settings.roles[k].label === r.name)];
                  return (
                    <tr key={r.name}>
                      <td>
                        <span className="row" style={{ gap: 7, flexWrap: 'nowrap' }}>
                          <span className="dot" style={{ background: SERIES[i % SERIES.length] }} />
                          {r.name}
                        </span>
                      </td>
                      <td className="num">{r.hours}</td>
                      <td className="num">{round2(r.hours / (settings.hoursPerDay || 8))}</td>
                      <td className="num">{role ? formatCurrency(settings.roles[role].rate, settings) : '—'}</td>
                      <td className="num">{r.cost > 0 ? formatCurrency(r.cost, settings) : '—'}</td>
                    </tr>
                  );
                })}
                <tr style={{ fontWeight: 650 }}>
                  <td>Total</td>
                  <td className="num">{round2(totals.totalHours)}</td>
                  <td className="num">{round2(totals.totalDays)}</td>
                  <td />
                  <td className="num">{noRates ? '—' : formatCurrency(totals.totalCost, settings)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Estimated vs actual</h3>
          <span className="small faint">
            {accuracy.sampleSize} of {issues.length} issues have actuals logged
          </span>
        </div>
        <div className="card-body">
          {accuracy.sampleSize === 0 ? (
            <div className="banner">
              <span>
                Nothing to compare yet. Once an issue is closed, type the hours it really took into the{' '}
                <strong>Actual</strong> column on the Issues tab. After roughly 20 closed issues the numbers below
                become meaningful, and you can retune the baselines in Settings from evidence instead of instinct.
              </span>
            </div>
          ) : (
            <>
              <div className="kpi-grid" style={{ marginBottom: 16 }}>
                <div className="kpi">
                  <div className="k">Estimated vs actual</div>
                  <div className="v">{formatPercent(accuracy.variancePercent)}</div>
                  <div className="sub">
                    {round2(accuracy.estimatedHours)} h estimated → {round2(accuracy.actualHours)} h actual
                  </div>
                </div>
                <div className="kpi">
                  <div className="k">MAPE — precision</div>
                  <div className="v">{round2(accuracy.mape)}%</div>
                  <div className="sub">average error size, direction ignored</div>
                </div>
                <div className="kpi">
                  <div className="k">Bias — calibration</div>
                  <div className="v">{formatPercent(accuracy.bias)}</div>
                  <div className="sub">
                    {accuracy.bias > 5
                      ? 'consistently under-estimating'
                      : accuracy.bias < -5
                        ? 'consistently over-estimating'
                        : 'well calibrated'}
                  </div>
                </div>
                <div className="kpi">
                  <div className="k">Within ±10%</div>
                  <div className="v">
                    {accuracy.withinTenPercent}/{accuracy.sampleSize}
                  </div>
                  <div className="sub">
                    {accuracy.overruns} overran · {accuracy.underruns} came in under
                  </div>
                </div>
              </div>

              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ left: 8, right: 20, top: 8, bottom: 12 }}>
                    <CartesianGrid stroke="var(--border)" />
                    <XAxis
                      type="number"
                      dataKey="estimated"
                      name="Estimated"
                      unit=" h"
                      domain={[0, accuracyMax]}
                      tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      stroke="var(--border)"
                      label={{ value: 'Estimated (h)', position: 'insideBottom', offset: -6, fontSize: 11, fill: 'var(--text-muted)' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="actual"
                      name="Actual"
                      unit=" h"
                      domain={[0, accuracyMax]}
                      tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      stroke="var(--border)"
                      label={{ value: 'Actual (h)', angle: -90, position: 'insideLeft', fontSize: 11, fill: 'var(--text-muted)' }}
                    />
                    <ZAxis range={[70, 70]} />
                    {/* Points on this line were estimated perfectly. */}
                    <ReferenceLine
                      segment={[
                        { x: 0, y: 0 },
                        { x: accuracyMax, y: accuracyMax },
                      ]}
                      stroke="var(--text-faint)"
                      strokeDasharray="4 4"
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      formatter={(v: unknown, name: unknown) => [hours(v), String(name ?? '')]}
                      labelFormatter={() => ''}
                      contentStyle={TOOLTIP_STYLE}
                    />
                    <Scatter data={accuracyPoints} fill="#2f6bff" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <p className="small faint" style={{ marginTop: 6 }}>
                The dashed line is a perfect estimate. Points above it overran; points below came in under. A cloud
                sitting mostly above the line means your baselines are too low — raise them in Settings.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
