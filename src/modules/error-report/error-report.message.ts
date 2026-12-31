import { formatVietnamTime } from '#lib/dates';
import type { ErrorReportRequest } from './error-report.types';

const CAPTION_MAX = 1_024;
const ERROR_LINE = /^\S+ ERROR /;
const IPC_SUMMARY_LINE = /^\S+ ERROR IPC /;
const MARKETPLACE_NAMES = { wildberries: 'Wildberries', ozon: 'Ozon' } as const;

function findCause(log: string[]): string | null {
  const line = log.findLast((entry) => ERROR_LINE.test(entry) && !IPC_SUMMARY_LINE.test(entry));
  return line === undefined ? null : line.replace(ERROR_LINE, '');
}

export function describeErrorReport(report: ErrorReportRequest, customer: string): string {
  const { app, error, shop } = report;
  const header = [`⚠️ Mango ${app.version}`, customer, shop?.name, `#${report.reportId}`];
  const failure = [
    error.action,
    shop ? MARKETPLACE_NAMES[shop.marketplace] : null,
    [error.code, error.name].filter((part) => part !== null).join(' '),
  ];
  const lines = [
    header.filter(Boolean).join(' · '),
    failure.filter(Boolean).join(' · '),
    `Lặp ${String(report.repeats)} lần · ${formatVietnamTime(new Date(report.at))}`,
    findCause(report.log),
  ];
  return lines.filter(Boolean).join('\n').slice(0, CAPTION_MAX);
}
