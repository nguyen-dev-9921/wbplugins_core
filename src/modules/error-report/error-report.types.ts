export const ERROR_REPORT_API_PATHS = { create: '/v1/error-reports' } as const;

export const ERROR_SOURCES = ['ipc', 'main', 'renderer'] as const;

export interface ErrorReportRequest {
  reportId: string;
  at: string;
  app: { version: string; electron: string; os: string; uptimeSec: number };
  error: {
    source: (typeof ERROR_SOURCES)[number];
    action: string;
    code: number | null;
    name: string | null;
    stack: string | null;
  };
  shop: {
    marketplace: 'wildberries' | 'ozon';
    localId: number;
    name: string;
    products: number;
  } | null;
  repeats: number;
  log: string[];
}
