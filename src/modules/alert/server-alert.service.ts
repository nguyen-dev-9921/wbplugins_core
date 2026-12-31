import { formatVietnamTime } from '#lib/dates';
import { toSafeError, type SafeError } from '#logging/safe-error';

export const REPEAT_WINDOW_MS = 10 * 60 * 1000;
export const MAX_ALERTS_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;
const DETAIL_MAX_LENGTH = 300;

export interface ServerFailure {
  where: string;
  status?: number;
  error: unknown;
  licenseKey?: string;
  customer?: string;
}

export interface ServerAlertDeps {
  send: (text: string) => Promise<unknown>;
  now: () => Date;
}

interface Repeat {
  sentAt: number;
  skipped: number;
}

function describeFailure(
  { where, status, customer }: ServerFailure,
  error: SafeError,
  { at, times }: { at: Date; times: number },
): string {
  const summary = [error.type, error.cause ?? error.message].join(' · ');
  return [
    `🔴 Server lỗi · ${formatVietnamTime(at)}`,
    status === undefined ? where : `${where} → ${String(status)}`,
    customer === undefined ? null : `Khách: ${customer}`,
    summary.slice(0, DETAIL_MAX_LENGTH),
    error.query?.slice(0, DETAIL_MAX_LENGTH),
    times > 1 ? `Lặp ${String(times)} lần` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export class ServerAlertService {
  readonly #deps: ServerAlertDeps;
  readonly #repeats = new Map<string, Repeat>();
  #sentTimes: number[] = [];

  constructor(deps: ServerAlertDeps) {
    this.#deps = deps;
  }

  async report(failure: ServerFailure): Promise<void> {
    const at = this.#deps.now();
    const error = toSafeError(failure.error);
    const fingerprint = [failure.where, error.type, error.code, failure.customer].join('|');
    const times = this.#countTowardsSending(fingerprint, at.getTime());
    if (times === null) return;
    await this.#deps.send(describeFailure(failure, error, { at, times }));
  }

  #countTowardsSending(fingerprint: string, now: number): number | null {
    const previous = this.#repeats.get(fingerprint);
    const skipped = previous?.skipped ?? 0;
    this.#sentTimes = this.#sentTimes.filter((time) => now - time < HOUR_MS);
    const isRecent = previous !== undefined && now - previous.sentAt < REPEAT_WINDOW_MS;
    if (isRecent || this.#sentTimes.length >= MAX_ALERTS_PER_HOUR) {
      this.#repeats.set(fingerprint, {
        sentAt: previous?.sentAt ?? Number.NEGATIVE_INFINITY,
        skipped: skipped + 1,
      });
      return null;
    }
    this.#repeats.set(fingerprint, { sentAt: now, skipped: 0 });
    this.#sentTimes.push(now);
    return skipped + 1;
  }
}
