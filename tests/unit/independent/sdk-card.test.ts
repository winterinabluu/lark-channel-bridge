import { describe, expect, it, vi } from 'vitest';
import type { LarkChannel } from '@larksuite/channel';
import { installCardApiErrorGuard } from '../../../src/card/api-guard';

function harness(contentResponse: unknown, settingsResponse: unknown) {
  const content = vi.fn(async () => contentResponse);
  const settings = vi.fn(async () => settingsResponse);
  const channel = {
    rawClient: {
      cardkit: {
        v1: {
          cardElement: { content },
          card: { settings },
        },
      },
    },
  } as unknown as LarkChannel;
  return {
    channel,
    content: (args: unknown) => channel.rawClient.cardkit.v1.cardElement.content(args as never),
    settings: (args: unknown) => channel.rawClient.cardkit.v1.card.settings(args as never),
  };
}

describe('card API response guard', () => {
  it('rejects nonzero business codes from both streaming endpoints', async () => {
    const contentHarness = harness({ code: 200850, msg: 'sequence rejected' }, { code: 0 });
    installCardApiErrorGuard(contentHarness.channel);
    await expect(contentHarness.content({})).rejects.toThrow('200850');

    const settingsHarness = harness({ code: 0 }, { code: 300309, msg: 'card rejected' });
    installCardApiErrorGuard(settingsHarness.channel);
    await expect(settingsHarness.settings({})).rejects.toThrow('300309');
  });

  it('ignores compatible clients without the CardKit API surface', () => {
    for (const rawClient of [undefined, {}, { cardkit: {} }]) {
      expect(() => installCardApiErrorGuard({ rawClient } as unknown as LarkChannel)).not.toThrow();
    }
  });
  it('preserves successful responses and installs only once per client', async () => {
    const h = harness({ code: 0, data: { ok: true } }, { data: { ok: true } });
    installCardApiErrorGuard(h.channel);
    const guardedContent = h.channel.rawClient.cardkit.v1.cardElement.content;
    installCardApiErrorGuard(h.channel);

    expect(h.channel.rawClient.cardkit.v1.cardElement.content).toBe(guardedContent);
    await expect(h.content({})).resolves.toEqual({ code: 0, data: { ok: true } });
    await expect(h.settings({})).resolves.toEqual({ data: { ok: true } });
  });
});