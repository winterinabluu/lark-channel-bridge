import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { codexCapability } from '../../../src/agent/capability.js';
import { ActiveRuns } from '../../../src/bot/active-runs.js';
import { ProcessPool } from '../../../src/bot/process-pool.js';
import { startRunFlow } from '../../../src/bot/run-flow.js';
import { createDefaultProfileConfig } from '../../../src/config/profile-schema.js';
import { RunExecutor } from '../../../src/runtime/run-executor.js';
import { SessionStore } from '../../../src/session/store.js';
import { WorkspaceStore } from '../../../src/workspace/store.js';
import { FakeAgentAdapter } from '../../helpers/fake-agent.js';
import { createTmpProfile, type TmpProfile } from '../../helpers/tmp-profile.js';

const cleanups: Array<() => Promise<void>> = [];

describe('attachment run flow', () => {
  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
  });

  it('passes accepted image attachment paths to Codex adapter image args only', async () => {
    const h = await createHarness();

    const result = await startRunFlow({
      scopeId: 'chat-1',
      scope: { source: 'im', chatId: 'chat-1', actorId: 'ou_user' },
      prompt: 'inspect attachments',
      attachments: [
        {
          kind: 'image',
          path: '/media/image.png',
          requiredness: 'optional',
          decision: 'accepted',
        },
        {
          kind: 'file',
          path: '/media/file.txt',
          requiredness: 'optional',
          decision: 'accepted',
        },
        {
          kind: 'image',
          path: '/media/rejected.svg',
          requiredness: 'optional',
          decision: 'rejected',
          rejectionReason: 'unsupported-image-mime',
        },
      ],
      access: { ok: true, reason: 'allowed-user' },
      capability: codexCapability(h.profileConfig),
      profileConfig: h.profileConfig,
      sessions: h.sessions,
      workspaces: h.workspaces,
      executor: h.executor,
      now: 1000,
    });

    expect(result.ok).toBe(true);
    expect(h.agent.runOptions[0]).toMatchObject({
      images: ['/media/image.png'],
    });
  });
  it('forwards the chat override into the real executor and separates model session fingerprints', async () => {
    const h = await createHarness();
    h.profileConfig.preferences.model = 'gpt-6.1-sol';
    h.profileConfig.preferences.chatModels = {oc_debug:'deepseek-v4.1-flash'};
    h.profileConfig.preferences.chatModelOptions = {oc_debug:{reasoningEffort:'max',contextWindow:1048576}};
    const run = (chatId:string) => startRunFlow({scopeId:chatId,scope:{source:'im',chatId,actorId:'ou_user'},prompt:'inspect evidence',attachments:[],access:{ok:true,reason:'allowed-user'},capability:codexCapability(h.profileConfig),profileConfig:h.profileConfig,sessions:h.sessions,workspaces:h.workspaces,executor:h.executor,now:1000});
    const gpt = await run('oc_normal');
    expect(gpt.ok).toBe(true); expect(h.agent.runOptions[0]?.model).toBe('gpt-6.1-sol');
    if(gpt.ok)for await(const _event of gpt.execution.subscribe()) { /* drain the fake CLI */ }
    const deepseek = await run('oc_debug');
    expect(deepseek.ok).toBe(true); expect(h.agent.runOptions[1]?.model).toBe('deepseek-v4.1-flash');
    expect(h.agent.runOptions[1]).toMatchObject({reasoningEffort:'max',contextWindow:1048576});
    expect(h.agent.runOptions[0]?.reasoningEffort).toBeUndefined();
    if(deepseek.ok&&gpt.ok){expect(deepseek.policy.policyFingerprint).not.toBe(gpt.policy.policyFingerprint);for await(const _event of deepseek.execution.subscribe()) { /* drain the fake CLI */ }}
    h.profileConfig.preferences.chatModels.oc_debug = 'gpt-6.1-sol';
    const switched = await run('oc_debug');
    if(switched.ok&&deepseek.ok){expect(switched.policy.policyFingerprint).not.toBe(deepseek.policy.policyFingerprint);for await(const _event of switched.execution.subscribe()) { /* drain */ }}

  });

});

async function createHarness(): Promise<{
  tmp: TmpProfile;
  agent: FakeAgentAdapter;
  executor: RunExecutor;
  sessions: SessionStore;
  workspaces: WorkspaceStore;
  profileConfig: ReturnType<typeof createDefaultProfileConfig>;
}> {
  const tmp = await createTmpProfile('attachment-run-flow-');
  const agent = new FakeAgentAdapter({
    id: 'codex',
    displayName: 'Codex',
    events: [{ type: 'done', terminationReason: 'normal' }],
  });
  const executor = new RunExecutor({
    agent,
    pool: new ProcessPool(() => 1),
    activeRuns: new ActiveRuns(),
    createRunId: () => 'run-1',
    now: () => 1000,
  });
  const profileConfig = createDefaultProfileConfig({
    agentKind: 'codex',
    accounts: {
      app: {
        id: 'cli_test',
        secret: '${APP_SECRET}',
        tenant: 'feishu',
      },
    },
    codex: {
      binaryPath: '/usr/local/bin/codex',
    },
  });
  const workspaces = new WorkspaceStore(join(tmp.profile, 'workspaces.json'));
  workspaces.setCwd('chat-1', tmp.workspace);
  const sessions = new SessionStore(join(tmp.profile, 'sessions.json'));
  cleanups.push(async () => {
    await Promise.all([sessions.flush(), workspaces.flush()]);
    await tmp.cleanup();
  });
  const workspaceRealpath = await realpath(tmp.workspace);
  return {
    tmp,
    agent,
    executor,
    sessions,
    workspaces,
    profileConfig: {
      ...profileConfig,
      workspaces: {
        ...profileConfig.workspaces,
        default: workspaceRealpath,
      },
    },
  };
}
