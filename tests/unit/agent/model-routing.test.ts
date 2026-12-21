import { describe, expect, it } from 'vitest';
import { normalizeModelSelection, resolveModelArg } from '../../../src/agent/models';
import { resolveModelRoute } from '../../../src/agent/model-routing';
import { normalizeProfileConfig } from '../../../src/config/profile-schema';
function profile(){return normalizeProfileConfig({schemaVersion:2,agentKind:'codex',accounts:{app:{id:'cli_test',secret:'fake',tenant:'feishu'}},codex:{binaryPath:'codex'},workspaces:{default:'/workspace'},preferences:{model:'gpt-6.1-sol',chatModels:{oc_debug:'deepseek-v4.1-flash'}}});}
describe('explicit chat model routing',()=>{
 it('does not silently replace a valid custom Codex model with default',()=>{expect(normalizeModelSelection('codex','deepseek-v4.1-flash')).toBe('deepseek-v4.1-flash');expect(resolveModelArg('codex','provider/custom-model')).toBe('provider/custom-model');});
 it('uses GPT for private/default chats and DeepSeek only for the selected chat',()=>{expect(resolveModelRoute(profile()).model).toBe('gpt-6.1-sol');expect(resolveModelRoute(profile(),'oc_other').source).toBe('default');expect(resolveModelRoute(profile(),'oc_debug')).toMatchObject({model:'deepseek-v4.1-flash',selection:'deepseek-v4.1-flash',source:'chat'});});
 it('rejects malformed model IDs rather than downgrading to account defaults',()=>{expect(()=>normalizeModelSelection('codex','--help')).toThrow();expect(()=>normalizeModelSelection('codex','gpt model')).toThrow();});
 it('rejects malformed chat routing config at startup',()=>{expect(()=>normalizeProfileConfig({...profile(),preferences:{model:'gpt-6.1-sol',chatModels:{'wrong-id':'deepseek-v4.1-flash'}}})).toThrow();});
});

describe('per-chat reasoning and context options',()=>{
 it('resolves max and 1024K only for the configured group',()=>{const p=profile();p.preferences.chatModelOptions={oc_debug:{reasoningEffort:'max',contextWindow:1048576}};expect(resolveModelRoute(p,'oc_debug')).toMatchObject({model:'deepseek-v4.1-flash',reasoningEffort:'max',contextWindow:1048576});expect(resolveModelRoute(p,'oc_other').reasoningEffort).toBeUndefined();expect(resolveModelRoute(p,'oc_other').contextWindow).toBeUndefined();});
 it('fails closed on malformed effort/context override fields',()=>{for(const option of [{reasoningEffort:'extreme'},{contextWindow:-1},{contextWindow:1.5},{contextWindow:'1048576'}])expect(()=>normalizeProfileConfig({...profile(),preferences:{...profile().preferences,chatModelOptions:{oc_debug:option}}})).toThrow();});
});

describe('static debug roots',()=>{
 it('passes absolute roots through routing and rejects relative paths',()=>{
  const p=profile();
  p.preferences.chatModelOptions={oc_debug:{executionPolicy:'static-debug',staticDebugRoots:['/evidence']}};
  expect(resolveModelRoute(p,'oc_debug').staticDebugRoots).toEqual(['/evidence']);
  expect(()=>normalizeProfileConfig({...p,preferences:{...p.preferences,chatModelOptions:{oc_debug:{staticDebugRoots:['relative/path']}}}})).toThrow('absolute paths');
 });
});

describe('bot-scoped default reasoning', () => {
  it('pins default chats without changing another chat model or its execution policy', () => {
    const p = profile();
    p.preferences.model = 'glm-5.4';
    p.preferences.defaultReasoningEffort = 'max';
    p.preferences.chatModelOptions = { oc_debug: { executionPolicy: 'static-debug' }, oc_low: { reasoningEffort: 'low' } };
    expect(resolveModelRoute(p)).toMatchObject({ model: 'glm-5.4', reasoningEffort: 'max' });
    expect(resolveModelRoute(p, 'oc_new').reasoningEffort).toBe('max');
    expect(resolveModelRoute(p, 'oc_low').reasoningEffort).toBe('low');
    const debug = resolveModelRoute(p, 'oc_debug');
    expect(debug).toMatchObject({ model: 'deepseek-v4.1-flash', executionPolicy: 'static-debug' });
    expect(debug.reasoningEffort).toBeUndefined();
  });
  it('rejects an invalid profile reasoning effort at load time', () => {
    const p = profile();
    expect(() => normalizeProfileConfig({ ...p, preferences: { ...p.preferences, defaultReasoningEffort: 'invalid' as never } })).toThrow();
  });
});
