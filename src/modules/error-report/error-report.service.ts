import type { Database } from '#db/client';
import { AppError } from '#errors/app-error';
import { ErrorCode } from '#errors/error-codes';
import type { SendTelegramDocument } from '#lib/telegram';
import type { LicenseRepository } from '#modules/license/license.repository';
import type { ReadLicenseToken } from '#modules/license/license-token';
import { describeErrorReport } from './error-report.message';
import type { ErrorReportRequest } from './error-report.types';

export interface ErrorReportServiceDeps {
  db: Database;
  repo: LicenseRepository;
  readToken: ReadLicenseToken;
  sendDocument: SendTelegramDocument;
  chatId?: string | undefined;
  threadId?: number | undefined;
  now: () => Date;
}

export class ErrorReportService {
  readonly #deps: ErrorReportServiceDeps;

  constructor(deps: ErrorReportServiceDeps) {
    this.#deps = deps;
  }

  async submit(token: string, report: ErrorReportRequest): Promise<void> {
    const { sendDocument, chatId, threadId, now } = this.#deps;
    const customer = await this.#findCustomer(token);
    const isSent =
      chatId !== undefined &&
      chatId !== '' &&
      (await sendDocument({
        chatId,
        threadId,
        caption: describeErrorReport(report, customer),
        fileName: `${report.reportId}.json`,
        content: JSON.stringify({ customer, receivedAt: now().toISOString(), ...report }, null, 2),
      }));
    if (!isSent) throw new AppError(ErrorCode.ERROR_REPORT_NOT_DELIVERED);
  }

  async #findCustomer(token: string): Promise<string> {
    const { db, repo, readToken } = this.#deps;
    const licenseId = await readToken(token);
    const license =
      licenseId === null ? null : await repo.findById(db, licenseId, { forUpdate: false });
    if (!license) throw new AppError(ErrorCode.LICENSE_INVALID);
    return license.identity ?? `key #${String(license.id)}`;
  }
}
