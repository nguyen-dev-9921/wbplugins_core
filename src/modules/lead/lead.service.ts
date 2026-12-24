import { ErrorCode } from '#errors/error-codes';
import { AppError } from '#errors/app-error';
import type { SendMessage } from './telegram';
import type { LeadRequest } from './lead.types';

export class LeadService {
  readonly #send: SendMessage;

  constructor(send: SendMessage) {
    this.#send = send;
  }

  async create(lead: LeadRequest): Promise<void> {
    if (lead.website) return;
    if (!(await this.#send(describeLead(lead)))) throw new AppError(ErrorCode.LEAD_NOT_DELIVERED);
  }
}

function describeLead({ phone, email, message, shops }: LeadRequest): string {
  return [
    'Khách cần tư vấn',
    `SĐT: ${phone}`,
    ...(email ? [`Email: ${email}`] : []),
    `Số cửa hàng: ${String(shops)}`,
    ...(message ? [`Lời nhắn: ${message}`] : []),
  ].join('\n');
}
