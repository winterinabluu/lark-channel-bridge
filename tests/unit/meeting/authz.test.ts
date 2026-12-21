import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, MeetingActor } from '../../../src/meeting/types';

const mocks = vi.hoisted(() => ({ startRunFlow: vi.fn() }));

vi.mock('../../../src/bot/run-flow', () => ({ startRunFlow: mocks.startRunFlow }));

const { attachMeetingAgent } = await import('../../../src/meeting/orchestrator');
const { MEETING_DEFAULTS, createDefaultProfileConfig } = await import(
  '../../../src/config/profile-schema'
);

function fakeRun() {
  return {
    ok: true as const,
    execution: {
      subscribe: () => ({
        async *[Symbol.asyncIterator]() {
          yield { type: 'text', delta: '会议回答' };
          yield { type: 'done' };
        },
      }),
    },
    policy: {},
    cwdRealpath: '/repo',
  };
}

function createHarness() {
  const profileConfig = createDefaultProfileConfig({
    agentKind: 'claude',
    accounts: { app: { id: 'cli_test', secret: '${APP_SECRET}', tenant: 'feishu' } },
  });
  profileConfig.meeting = { ...MEETING_DEFAULTS, enabled: true };
  let chatHandler: ((event: ChatEvent) => void) | undefined;
  const sent: string[] = [];
  const session = {
    meetingId: 'meeting-1',
    meetingNo: '123456789',
    topic: '权限测试',
    originChatId: 'oc_origin',
    on: vi.fn((event: string, handler: (event: ChatEvent) => void) => {
      if (event === 'chat') chatHandler = handler;
    }),
    recentTranscript: vi.fn(() => []),
    sendMessage: vi.fn(async (text: string) => {
      sent.push(text);
      return {};
    }),
  };
  const activeRuns = { interrupt: vi.fn(() => true) };
  attachMeetingAgent({
    session,
    channel: { botIdentity: { openId: 'ou_bot', name: 'Bot' } },
    controls: {
      profile: 'claude',
      profileConfig,
      botOwnerId: 'ou_owner',
      ownerRefreshState: 'ok',
    },
    executor: {},
    activeRuns,
    sessions: {},
    workspaces: {},
  } as never);
  return {
    profileConfig,
    sent,
    activeRuns,
    emit(from: MeetingActor, content: string) {
      chatHandler?.({ kind: 'chat', from, content });
    },
  };
}

beforeEach(() => {
  mocks.startRunFlow.mockReset();
  mocks.startRunFlow.mockResolvedValue(fakeRun());
});

describe('meeting agent authorization', () => {
  it.each([{ id: 'ou_stranger', name: 'Guest' }, { name: 'Unknown' }])(
    'rejects an unauthorized or unidentified question without starting a run',
    async (from) => {
      const h = createHarness();

      h.emit(from, '@bot 修改本机代码');

      await vi.waitFor(() => expect(h.sent).toHaveLength(1));
      expect(h.sent[0]).toContain('没有权限');
      expect(mocks.startRunFlow).not.toHaveBeenCalled();
      expect(h.activeRuns.interrupt).not.toHaveBeenCalled();
    },
  );

  it('runs an allowlisted user with their identity and read-only access', async () => {
    const h = createHarness();
    h.profileConfig.access.allowedUsers = ['ou_user'];

    h.emit({ id: 'ou_user', name: 'User' }, '@bot 总结会议');

    await vi.waitFor(() => expect(mocks.startRunFlow).toHaveBeenCalledTimes(1));
    const input = mocks.startRunFlow.mock.calls[0]?.[0];
    expect(input.scope.actorId).toBe('ou_user');
    expect(input.access).toEqual({ ok: true, reason: 'allowed-user' });
    expect(input.capability.permissions.maxAccess).toBe('read-only');
  });

  it.each([{ id: 'ou_stranger' }, { id: 'ou_user' }])(
    'does not let a non-admin stop another run',
    async (from) => {
      const h = createHarness();
      h.profileConfig.access.allowedUsers = ['ou_user'];

      h.emit(from, '@bot stop');

      await vi.waitFor(() => expect(h.sent).toHaveLength(1));
      expect(h.activeRuns.interrupt).not.toHaveBeenCalled();
      expect(mocks.startRunFlow).not.toHaveBeenCalled();
    },
  );

  it('lets an admin stop the current meeting run', async () => {
    const h = createHarness();
    h.profileConfig.access.admins = ['ou_admin'];

    h.emit({ id: 'ou_admin' }, '@bot stop');

    await vi.waitFor(() => expect(h.sent).toHaveLength(1));
    expect(h.activeRuns.interrupt).toHaveBeenCalledWith('meeting:meeting-1');
    expect(h.sent[0]).toContain('已中断');
    expect(mocks.startRunFlow).not.toHaveBeenCalled();
  });
});