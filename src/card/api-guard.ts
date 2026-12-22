import type { LarkChannel } from '@larksuite/channel';

const guardedClients = new WeakSet<object>();

function assertCardApiOk(response: unknown, api: string): void {
  if (!response || typeof response !== 'object') return;
  const { code, msg } = response as { code?: number; msg?: string };
  if (code === undefined || code === 0) return;
  const detail = typeof msg === 'string' && msg.trim() ? `: ${msg}` : '';
  throw new Error(`${api} failed with CardKit business code ${code}${detail}`);
}

export function installCardApiErrorGuard(channel: LarkChannel): void {
  const client = channel.rawClient;
  if (!client || guardedClients.has(client)) return;

  const cardElement = client.cardkit?.v1?.cardElement;
  const card = client.cardkit?.v1?.card;
  if (typeof cardElement?.content !== 'function' || typeof card?.settings !== 'function') return;

  const originalContent = cardElement.content.bind(cardElement);
  cardElement.content = async (...args: Parameters<typeof originalContent>) => {
    const response = await originalContent(...args);
    assertCardApiOk(response, 'cardkit.cardElement.content');
    return response;
  };

  const originalSettings = card.settings.bind(card);
  card.settings = async (...args: Parameters<typeof originalSettings>) => {
    const response = await originalSettings(...args);
    assertCardApiOk(response, 'cardkit.card.settings');
    return response;
  };

  guardedClients.add(client);
}