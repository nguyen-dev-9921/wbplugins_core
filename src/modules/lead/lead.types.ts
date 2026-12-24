export const LEAD_API_PATHS = {
  create: '/v1/leads',
  telegramWebhook: '/v1/telegram/webhook',
} as const;

export const LEAD_PHONE_PATTERN = /^\+?(?:[ ().-]*\d){8,15}[ ().-]*$/;
export const LEAD_PHONE_MAX_LENGTH = 32;
export const LEAD_EMAIL_MAX_LENGTH = 254;
export const LEAD_MESSAGE_MAX_LENGTH = 1000;
export const LEAD_MAX_SHOPS = 1000;

export interface LeadRequest {
  phone: string;
  email?: string | undefined;
  message?: string | undefined;
  shops: number;
  website?: string | undefined;
}

export interface TelegramCallback {
  id: string;
  data?: string | undefined;
  from: { first_name: string; last_name?: string | undefined };
  message?: { message_id: number; chat: { id: number }; text?: string | undefined } | undefined;
}

export interface TelegramUpdate {
  callback_query?: TelegramCallback | undefined;
}
