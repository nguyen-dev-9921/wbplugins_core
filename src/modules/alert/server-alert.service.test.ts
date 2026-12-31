import { describe, expect, it, vi } from 'vitest';
import { MAX_ALERTS_PER_HOUR, REPEAT_WINDOW_MS, ServerAlertService } from './server-alert.service';

function setup() {
  const clock = { now: Date.parse('2026-12-31T07:05:00Z') };
  const send = vi.fn<(text: string) => Promise<boolean>>().mockResolvedValue(true);
  const alerts = new ServerAlertService({ send, now: () => new Date(clock.now) });
  const texts = () => send.mock.calls.map(([text]) => text);
  return { clock, send, alerts, texts };
}

const failure = { where: 'POST /v1/license/validate', status: 500, error: new Error('db down') };

describe('ServerAlertService', () => {
  it('says what failed and where', async () => {
    const { alerts, texts } = setup();
    await alerts.report(failure);

    expect(texts()).toEqual([
      '🔴 Server lỗi · 14:05 31/12\nPOST /v1/license/validate → 500\nError · db down',
    ]);
  });

  it('sends one message per error per window, then says how often it repeated', async () => {
    const { clock, alerts, texts } = setup();
    await alerts.report(failure);
    await alerts.report(failure);
    await alerts.report(failure);
    clock.now += REPEAT_WINDOW_MS;
    await alerts.report(failure);

    expect(texts()).toHaveLength(2);
    expect(texts()[1]).toContain('Lặp 3 lần');
  });

  it('stops at the hourly limit', async () => {
    const { alerts, send } = setup();
    for (let index = 0; index <= MAX_ALERTS_PER_HOUR; index += 1) {
      await alerts.report({ ...failure, where: `route ${String(index)}` });
    }

    expect(send).toHaveBeenCalledTimes(MAX_ALERTS_PER_HOUR);
  });
});
