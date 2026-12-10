import { Suspense, lazy, useState } from 'react';

import { AppProvider, useApp } from './store/AppContext';
import { formatCurrency, ratesAreUnset, round2 } from './calc/effort';
import { IssuesView } from './components/IssuesView';
import { SettingsView } from './components/SettingsView';

// The dashboard pulls in the whole charting library. Loading it only when the
// tab is first opened keeps the initial download to the screen people actually
// land on.
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView })),
);

type Tab = 'issues' | 'dashboard' | 'settings';

const TABS: { id: Tab; label: string }[] = [
  { id: 'issues', label: 'Issues' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'settings', label: 'Settings' },
];

function Shell() {
  const [tab, setTab] = useState<Tab>('issues');
  const { totals, settings, issues } = useApp();
  const showCost = !ratesAreUnset(settings) && totals.totalCost > 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">Σ</div>
          <div>
            <div className="brand-title">Effort Calculator</div>
            <div className="brand-sub">production issues · change requests · bugs</div>
          </div>
        </div>

        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              className="tab"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* A real link, not a tab: the manual is a separate static page served
            alongside the app, so it opens in its own tab and never discards
            unsaved work in the table. */}
        <a className="manual-link" href="/manual/" target="_blank" rel="noopener noreferrer">
          Manual
          <span aria-hidden="true">↗</span>
        </a>

        {issues.length > 0 && (
          <div className="topbar-totals">
            <div className="topbar-total">
              <span className="k">Issues</span>
              <span className="v">{totals.issueCount}</span>
            </div>
            <div className="topbar-total">
              <span className="k">Effort</span>
              <span className="v">{round2(totals.totalHours)} h</span>
            </div>
            <div className="topbar-total">
              <span className="k">Person-days</span>
              <span className="v">{round2(totals.totalDays)} d</span>
            </div>
            {showCost && (
              <div className="topbar-total">
                <span className="k">Cost</span>
                <span className="v">{formatCurrency(totals.totalCost, settings)}</span>
              </div>
            )}
          </div>
        )}
      </header>

      <main className="content">
        {tab === 'issues' && <IssuesView />}
        {tab === 'dashboard' && (
          <Suspense fallback={<div className="card"><div className="empty">Loading charts…</div></div>}>
            <DashboardView />
          </Suspense>
        )}
        {tab === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
