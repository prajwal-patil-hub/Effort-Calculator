/**
 * Export and import.
 *
 * Four formats, each with a different job:
 *   CSV   - round-trips. Export, edit in Excel, import back.
 *   XLSX  - a formatted multi-sheet workbook for sharing. Read-only in intent.
 *   PDF   - a summary report to attach to an email or a status pack.
 *   JSON  - a complete backup, including your tuned settings and type catalog.
 */

// jsPDF and the XLSX writer are heavy (~500 kB together) and are only needed
// the moment someone clicks Export, so they are imported dynamically inside
// their functions rather than at module load. Only the type import is static,
// and type imports are erased at build time.
import type { CellObject } from 'write-excel-file/browser';

import { ACTIVITY_KEYS, ACTIVITY_LABELS, ROLE_KEYS } from '../types';
import type {
  AccuracyStats,
  EffortResult,
  Issue,
  IssueType,
  PersistedState,
  PortfolioTotals,
  Settings,
} from '../types';
import { formatPercent, round2 } from '../calc/effort';

export interface ExportBundle {
  issues: Issue[];
  results: Map<string, EffortResult>;
  issueTypes: IssueType[];
  settings: Settings;
  totals: PortfolioTotals;
  accuracy: AccuracyStats;
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function timestamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function variancePercent(issue: Issue, result: EffortResult | undefined): number | null {
  if (!result || issue.actualHours === null || result.totalHours <= 0) return null;
  return ((issue.actualHours - result.totalHours) / result.totalHours) * 100;
}

function methodLabel(method: Issue['method']): string {
  if (method === 'factor') return 'Factor-driven';
  if (method === 'pert') return 'Three-point (PERT)';
  return 'Manual';
}

function labelFor(levels: { id: string; label: string }[], id: string): string {
  return levels.find((l) => l.id === id)?.label ?? '';
}

/** The one row shape shared by the CSV, XLSX and PDF exporters. */
function buildRows(bundle: ExportBundle) {
  const { issues, results, issueTypes, settings } = bundle;
  return issues.map((issue) => {
    const result = results.get(issue.id);
    const type = issueTypes.find((t) => t.id === issue.typeId);
    const variance = variancePercent(issue, result);
    const isFactor = issue.method === 'factor';

    return {
      reference: issue.reference,
      typeName: type?.name ?? 'Unknown type',
      description: issue.description,
      method: methodLabel(issue.method),
      complexity: isFactor ? labelFor(settings.complexityLevels, issue.complexityId) : '',
      familiarity: isFactor ? labelFor(settings.familiarityLevels, issue.familiarityId) : '',
      impact: isFactor ? labelFor(settings.impactLevels, issue.impactId) : '',
      skill: isFactor ? labelFor(settings.skillLevels, issue.skillId) : '',
      clarity: isFactor ? labelFor(settings.clarityLevels, issue.clarityId) : '',
      riskBuffer: isFactor ? issue.riskBuffer : null,
      optimistic: issue.method === 'pert' ? issue.optimistic : null,
      mostLikely: issue.method === 'pert' ? issue.mostLikely : null,
      pessimistic: issue.method === 'pert' ? issue.pessimistic : null,
      manualHours: issue.method === 'manual' ? issue.manualHours : null,
      activities: ACTIVITY_KEYS.map((key) => (result?.activities ? round2(result.activities[key]) : null)),
      contingencyHours: result ? round2(result.riskHours) : 0,
      processOverheadHours: result ? round2(result.fixedOverheadHours) : 0,
      estimatedHours: result ? round2(result.totalHours) : 0,
      estimatedDays: result ? round2(result.totalDays) : 0,
      blockedDays: issue.blockedDays,
      elapsedDays: result ? round2(result.duration.elapsedDays) : 0,
      cost: result ? Math.round(result.totalCost) : 0,
      actualHours: issue.actualHours,
      variance: variance === null ? null : round2(variance),
      notes: issue.notes,
    };
  });
}

const CSV_HEADERS = [
  'Reference',
  'Issue Type',
  'Description',
  'Method',
  'Complexity',
  'Familiarity',
  'Impact',
  'Skill',
  'Clarity',
  'Risk Buffer %',
  'Optimistic (h)',
  'Most Likely (h)',
  'Pessimistic (h)',
  'Manual (h)',
  ...ACTIVITY_KEYS.map((k) => `${ACTIVITY_LABELS[k]} (h)`),
  'Contingency (h)',
  'Process Overhead (h)',
  'Estimated Hours',
  'Estimated Days',
  'Blocked Days',
  'Elapsed Days',
  'Cost',
  'Actual Hours',
  'Variance %',
  'Notes',
];

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildCsv(bundle: ExportBundle): string {
  const rows = buildRows(bundle).map((r) => [
    r.reference,
    r.typeName,
    r.description,
    r.method,
    r.complexity,
    r.familiarity,
    r.impact,
    r.skill,
    r.clarity,
    r.riskBuffer,
    r.optimistic,
    r.mostLikely,
    r.pessimistic,
    r.manualHours,
    ...r.activities,
    r.contingencyHours,
    r.processOverheadHours,
    r.estimatedHours,
    r.estimatedDays,
    r.blockedDays,
    r.elapsedDays,
    r.cost,
    r.actualHours,
    r.variance,
    r.notes,
  ]);

  return [CSV_HEADERS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function exportCsv(bundle: ExportBundle): void {
  // The BOM makes Excel open UTF-8 correctly instead of mangling the currency
  // symbol and any non-ASCII text in descriptions.
  const blob = new Blob(['﻿', buildCsv(bundle)], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `effort-estimates-${timestamp()}.csv`);
}

/**
 * Minimal RFC 4180 parser — handles quoted fields, escaped quotes and
 * newlines inside quotes, which a naive `split(',')` does not.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const input = text.replace(/^﻿/, '');

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface CsvImportResult {
  issues: Issue[];
  warnings: string[];
}

/**
 * Rebuild issues from a CSV. Matching is by *name* rather than internal id,
 * because the file is expected to have been through Excel and hand-edited.
 * Anything unrecognised falls back to a sensible default and is reported.
 */
export function importCsv(
  text: string,
  issueTypes: IssueType[],
  settings: Settings,
  makeBlank: () => Issue,
): CsvImportResult {
  const rows = parseCsv(text);
  const warnings: string[] = [];
  if (rows.length < 2) return { issues: [], warnings: ['The file has no data rows.'] };

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const index = (name: string) => header.indexOf(name.toLowerCase());

  const col = {
    reference: index('Reference'),
    type: index('Issue Type'),
    description: index('Description'),
    method: index('Method'),
    complexity: index('Complexity'),
    familiarity: index('Familiarity'),
    impact: index('Impact'),
    skill: index('Skill'),
    clarity: index('Clarity'),
    risk: index('Risk Buffer %'),
    blocked: index('Blocked Days'),
    optimistic: index('Optimistic (h)'),
    mostLikely: index('Most Likely (h)'),
    pessimistic: index('Pessimistic (h)'),
    manual: index('Manual (h)'),
    actual: index('Actual Hours'),
    notes: index('Notes'),
  };

  if (col.type === -1 || col.description === -1) {
    return {
      issues: [],
      warnings: ['Could not find the "Issue Type" and "Description" columns — is this a file exported from here?'],
    };
  }

  const cell = (row: string[], i: number) => (i >= 0 ? (row[i] ?? '').trim() : '');
  const num = (row: string[], i: number) => {
    const value = Number(cell(row, i));
    return Number.isFinite(value) && value >= 0 ? value : 0;
  };
  const matchId = (levels: { id: string; label: string }[], label: string, fallback: string) => {
    if (!label) return fallback;
    const hit = levels.find((l) => l.label.toLowerCase() === label.toLowerCase() || l.id === label);
    return hit?.id ?? fallback;
  };

  const issues: Issue[] = [];
  const unknownTypes = new Set<string>();

  rows.slice(1).forEach((row, i) => {
    const blank = makeBlank();
    const typeName = cell(row, col.type);
    const type =
      issueTypes.find((t) => t.name.toLowerCase() === typeName.toLowerCase()) ??
      issueTypes.find((t) => t.id === typeName);

    if (!type && typeName) unknownTypes.add(typeName);

    const rawMethod = cell(row, col.method).toLowerCase();
    const method: Issue['method'] = rawMethod.includes('pert') || rawMethod.includes('three')
      ? 'pert'
      : rawMethod.includes('manual')
        ? 'manual'
        : 'factor';

    const actualText = cell(row, col.actual);
    const actual = actualText === '' ? null : Number(actualText);

    issues.push({
      ...blank,
      reference: cell(row, col.reference) || `Row ${i + 2}`,
      typeId: type?.id ?? blank.typeId,
      description: cell(row, col.description),
      method,
      complexityId: matchId(settings.complexityLevels, cell(row, col.complexity), blank.complexityId),
      familiarityId: matchId(settings.familiarityLevels, cell(row, col.familiarity), blank.familiarityId),
      impactId: matchId(settings.impactLevels, cell(row, col.impact), blank.impactId),
      skillId: matchId(settings.skillLevels, cell(row, col.skill), blank.skillId),
      clarityId: matchId(settings.clarityLevels, cell(row, col.clarity), blank.clarityId),
      blockedDays: num(row, col.blocked),
      riskBuffer: col.risk >= 0 && cell(row, col.risk) !== ''
        ? num(row, col.risk)
        : (type?.defaultRiskBuffer ?? blank.riskBuffer),
      optimistic: num(row, col.optimistic),
      mostLikely: num(row, col.mostLikely),
      pessimistic: num(row, col.pessimistic),
      manualHours: num(row, col.manual),
      actualHours: actual !== null && Number.isFinite(actual) && actual >= 0 ? actual : null,
      notes: cell(row, col.notes),
    });
  });

  if (unknownTypes.size > 0) {
    warnings.push(
      `${unknownTypes.size} unrecognised issue type(s) fell back to the first type in your catalog: ${[...unknownTypes].join(', ')}.`,
    );
  }

  return { issues, warnings };
}

/* ------------------------------------------------------------------ */
/* XLSX                                                                */
/* ------------------------------------------------------------------ */

type XlsxCell = CellObject;

function textCell(value: string): XlsxCell {
  // `undefined` rather than `null`, so the library writes a genuinely blank
  // cell instead of the string "null".
  return { value: value || undefined, type: String };
}

function numCell(value: number | null): XlsxCell {
  return { value: value === null ? undefined : value, type: Number, align: 'right' };
}

function headerCell(value: string): XlsxCell {
  return { value, type: String, fontWeight: 'bold' };
}

export async function exportXlsx(bundle: ExportBundle): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const { settings, totals, accuracy, issueTypes } = bundle;
  const rows = buildRows(bundle);

  const issuesSheet = [
    CSV_HEADERS.map(headerCell),
    ...rows.map((r) => [
      textCell(r.reference),
      textCell(r.typeName),
      textCell(r.description),
      textCell(r.method),
      textCell(r.complexity),
      textCell(r.familiarity),
      textCell(r.impact),
      textCell(r.skill),
      textCell(r.clarity),
      numCell(r.riskBuffer),
      numCell(r.optimistic),
      numCell(r.mostLikely),
      numCell(r.pessimistic),
      numCell(r.manualHours),
      ...r.activities.map(numCell),
      numCell(r.contingencyHours),
      numCell(r.processOverheadHours),
      numCell(r.estimatedHours),
      numCell(r.estimatedDays),
      numCell(r.blockedDays),
      numCell(r.elapsedDays),
      numCell(r.cost),
      numCell(r.actualHours),
      numCell(r.variance),
      textCell(r.notes),
    ]),
  ];

  const summarySheet: XlsxCell[][] = [
    [headerCell('Effort Summary'), textCell('')],
    [textCell('Generated'), textCell(new Date().toLocaleString())],
    [textCell('Currency'), textCell(settings.currencyCode)],
    [textCell('Hours per day'), numCell(settings.hoursPerDay)],
    [textCell(''), textCell('')],
    [headerCell('Metric'), headerCell('Value')],
    [textCell('Issues'), numCell(totals.issueCount)],
    [textCell('Total effort (hours)'), numCell(round2(totals.totalHours))],
    [textCell('Total effort (person-days)'), numCell(round2(totals.totalDays))],
    [textCell('Elapsed days, run in sequence'), numCell(round2(totals.totalElapsedDays))],
    [textCell('Focus factor'), numCell(settings.focusFactor)],
    [textCell(`Total cost (${settings.currencyCode})`), numCell(Math.round(totals.totalCost))],
    [textCell(''), textCell('')],
    [headerCell('Effort by role'), headerCell('')],
    [headerCell('Role'), headerCell('Hours'), headerCell('Rate'), headerCell('Cost')],
    ...ROLE_KEYS.map((role) => [
      textCell(settings.roles[role].label),
      numCell(round2(totals.hoursByRole[role])),
      numCell(settings.roles[role].rate),
      numCell(Math.round(totals.costByRole[role])),
    ]),
    [textCell(''), textCell('')],
    [headerCell('Effort by activity'), headerCell('Hours')],
    ...ACTIVITY_KEYS.map((key) => [
      textCell(ACTIVITY_LABELS[key]),
      numCell(round2(totals.hoursByActivity[key])),
    ]),
    [textCell('Contingency'), numCell(round2(totals.contingencyHours))],
    [textCell('Fixed process overhead'), numCell(round2(totals.fixedOverheadHours))],
    [textCell('PERT / manual (no breakdown)'), numCell(round2(totals.unbrokenDownHours))],
    [textCell(''), textCell('')],
    [headerCell('Effort by issue type'), headerCell('Count'), headerCell('Hours')],
    ...totals.hoursByType.map((t) => [textCell(t.typeName), numCell(t.count), numCell(round2(t.hours))]),
    [textCell(''), textCell('')],
    [headerCell('Estimate vs actual'), headerCell('Value')],
    [textCell('Issues with actuals logged'), numCell(accuracy.sampleSize)],
    [textCell('Estimated hours (that subset)'), numCell(round2(accuracy.estimatedHours))],
    [textCell('Actual hours'), numCell(round2(accuracy.actualHours))],
    [textCell('Overall variance %'), numCell(round2(accuracy.variancePercent))],
    [textCell('MAPE % (precision)'), numCell(round2(accuracy.mape))],
    [textCell('Bias % (calibration)'), numCell(round2(accuracy.bias))],
  ];

  const catalogSheet: XlsxCell[][] = [
    [
      headerCell('Issue Type'),
      headerCell('Category'),
      headerCell('Base dev hours'),
      ...ACTIVITY_KEYS.map((k) => headerCell(`${ACTIVITY_LABELS[k]} ratio`)),
      headerCell('Fixed process h'),
      headerCell('Default risk %'),
      headerCell('Rationale'),
    ],
    ...issueTypes.map((t) => [
      textCell(t.name),
      textCell(t.category),
      numCell(t.baseHours),
      ...ACTIVITY_KEYS.map((k) => numCell(t.ratios[k])),
      numCell(t.fixedOverheadHours ?? 0),
      numCell(t.defaultRiskBuffer),
      textCell(t.rationale),
    ]),
  ];

  // Column widths matter here: without them the description and rationale
  // columns collapse to a few characters and the workbook is unreadable.
  await writeXlsxFile(
    [
      {
        sheet: 'Summary',
        data: summarySheet,
        columns: [{ width: 34 }, { width: 16 }, { width: 14 }, { width: 16 }],
      },
      {
        sheet: 'Issues',
        data: issuesSheet,
        columns: CSV_HEADERS.map((header) =>
          header === 'Description' ? { width: 52 } : header === 'Notes' ? { width: 34 } : { width: 15 },
        ),
        stickyRowsCount: 1,
      },
      {
        sheet: 'Type Catalog',
        data: catalogSheet,
        columns: [
          { width: 30 },
          { width: 12 },
          { width: 14 },
          ...ACTIVITY_KEYS.map(() => ({ width: 13 })),
          { width: 15 },
          { width: 13 },
          { width: 70 },
        ],
        stickyRowsCount: 1,
      },
    ],
  ).toFile(`effort-estimates-${timestamp()}.xlsx`);
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

export async function exportPdf(bundle: ExportBundle): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const { settings, totals, accuracy } = bundle;
  const rows = buildRows(bundle);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const money = (n: number) => `${settings.currencySymbol}${Math.round(n).toLocaleString()}`;

  doc.setFontSize(17);
  doc.text('Developer Effort Estimate', 40, 44);

  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Generated ${new Date().toLocaleString()}`, 40, 60);
  doc.text(
    `${totals.issueCount} issues  ·  ${round2(totals.totalHours)} h  ·  ${round2(totals.totalDays)} person-days` +
      (totals.totalCost > 0 ? `  ·  ${money(totals.totalCost)}` : ''),
    40,
    73,
  );
  doc.setTextColor(0);

  const summaryBody: string[][] = [
    ['Total effort', `${round2(totals.totalHours)} h`],
    ['Total effort (person-days)', `${round2(totals.totalDays)} d @ ${settings.hoursPerDay} h/day`],
  ];
  if (totals.fixedOverheadHours > 0) {
    summaryBody.push([
      '  of which fixed process overhead',
      `${round2(totals.fixedOverheadHours)} h  (change control, review, audit)`,
    ]);
  }
  // Elapsed time is a separate promise from effort, so the report states both
  // rather than letting a reader assume person-days are calendar days.
  summaryBody.push([
    'Elapsed days, run in sequence',
    `${round2(totals.totalElapsedDays)} d @ ${Math.round(settings.focusFactor * 100)}% focus, blocked time included`,
  ]);
  if (totals.totalCost > 0) summaryBody.push(['Total cost', money(totals.totalCost)]);
  for (const role of ROLE_KEYS) {
    if (totals.hoursByRole[role] <= 0) continue;
    summaryBody.push([
      settings.roles[role].label,
      `${round2(totals.hoursByRole[role])} h` +
        (totals.costByRole[role] > 0 ? `  (${money(totals.costByRole[role])})` : ''),
    ]);
  }
  if (accuracy.sampleSize > 0) {
    summaryBody.push(['Estimate accuracy (MAPE)', `${round2(accuracy.mape)}%  over ${accuracy.sampleSize} closed issues`]);
    summaryBody.push(['Estimate bias', formatPercent(accuracy.bias)]);
  }

  autoTable(doc, {
    startY: 88,
    head: [['Summary', '']],
    body: summaryBody,
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fontStyle: 'bold', fillColor: [240, 242, 245], textColor: 40 },
    columnStyles: { 0: { cellWidth: 190 }, 1: { cellWidth: 300 } },
    margin: { left: 40, right: 40 },
  });

  const afterSummary = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  autoTable(doc, {
    startY: afterSummary + 22,
    head: [['Ref', 'Type', 'Description', 'Method', 'Hours', 'Days', 'Elapsed', 'Cost', 'Actual', 'Var %']],
    body: rows.map((r) => [
      r.reference,
      r.typeName,
      r.description,
      r.method,
      String(r.estimatedHours),
      String(r.estimatedDays),
      String(r.elapsedDays),
      r.cost > 0 ? money(r.cost) : '—',
      r.actualHours === null ? '—' : String(r.actualHours),
      r.variance === null ? '—' : formatPercent(r.variance),
    ]),
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [47, 107, 255], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 62 },
      2: { cellWidth: 210 },
      4: { halign: 'right', cellWidth: 46 },
      5: { halign: 'right', cellWidth: 42 },
      6: { halign: 'right', cellWidth: 50 },
      7: { halign: 'right', cellWidth: 62 },
      8: { halign: 'right', cellWidth: 46 },
      9: { halign: 'right', cellWidth: 46 },
    },
    margin: { left: 40, right: 40 },
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(
        'Effort includes analysis, development, testing, review, deployment, contingency and change control. Elapsed adds blocked time.',
        40,
        doc.internal.pageSize.getHeight() - 22,
      );
      doc.text(`Page ${page}`, pageWidth - 40, doc.internal.pageSize.getHeight() - 22, { align: 'right' });
      doc.setTextColor(0);
    },
  });

  doc.save(`effort-estimates-${timestamp()}.pdf`);
}

/* ------------------------------------------------------------------ */
/* JSON backup                                                         */
/* ------------------------------------------------------------------ */

export function exportJson(state: PersistedState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `effort-calculator-backup-${timestamp()}.json`);
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}
