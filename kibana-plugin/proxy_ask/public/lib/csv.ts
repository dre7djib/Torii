import type { Query } from '../state/types';

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Strings only: a negative number must stay a number. Apostrophe stops Excel running a formula.
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: Array<{ name: string }>, rows: unknown[][]): string {
  return [columns.map((c) => c.name), ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function downloadCsv(q: Query) {
  const blob = new Blob(['﻿', toCsv(q.columns ?? [], q.values ?? [])], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ask.csv';
  a.click();
  URL.revokeObjectURL(url);
}
