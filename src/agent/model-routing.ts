import type { ChatModelOptions } from '../config/schema';
import type { ProfileConfig } from '../config/profile-schema';
import { normalizeModelSelection, resolveModelArg } from './models';
export interface ModelRoute extends ChatModelOptions {
  selection: string;
  model?: string;
  source: 'chat' | 'default';
  provider?: string;
}
export function resolveModelRoute(profile: ProfileConfig, chatId?: string): ModelRoute {
  const override = chatId ? profile.preferences.chatModels?.[chatId] : undefined;
  const selection = normalizeModelSelection(profile.agentKind, override ?? profile.preferences.model);
  const options = chatId ? profile.preferences.chatModelOptions?.[chatId] : undefined;
  const defaultEffort = profile.agentKind === 'codex' && (override === undefined || override === profile.preferences.model)
    ? profile.preferences.defaultReasoningEffort : undefined;
  return { ...(defaultEffort ? { reasoningEffort: defaultEffort } : {}), ...options, selection, model: resolveModelArg(profile.agentKind, selection), source: override !== undefined ? 'chat' : 'default', provider: profile.codex?.modelProvider };
}
