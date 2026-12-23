import { describe, expect, it } from 'vitest';
import { buildCodexArgs } from '../../../src/agent/codex/argv.js';

describe('Codex argv contract', () => {
  it('builds the fresh exec argv without putting the prompt in argv', () => {
    expect(buildCodexArgs({ cwd: '/repo', sandbox: 'read-only' })).toEqual([
      'exec',
      '--json',
      '--sandbox',
      'read-only',
      '-c',
      'approval_policy="never"',
      '-c',
      'shell_environment_policy.inherit="all"',
      '--ignore-rules',
      '--skip-git-repo-check',
      '-C',
      '/repo',
      '-',
    ]);
  });

  it('puts global flags before resume and resume-local flags after resume', () => {
    expect(
      buildCodexArgs({
        cwd: '/repo',
        sandbox: 'workspace-write',
        threadId: 'thread-123',
      }),
    ).toEqual([
      'exec',
      '--sandbox',
      'workspace-write',
      '-c',
      'approval_policy="never"',
      '-c',
      'shell_environment_policy.inherit="all"',
      '--ignore-rules',
      '--skip-git-repo-check',
      '-C',
      '/repo',
      'resume',
      '--json',
      'thread-123',
      '-',
    ]);
  });

  it('allows danger-full-access for Claude bridge parity', () => {
    expect(buildCodexArgs({ cwd: '/repo', sandbox: 'danger-full-access' })).toContain(
      'danger-full-access',
    );
  });

  it('separates image flags from stdin prompt for fresh exec', () => {
    expect(
      buildCodexArgs({
        cwd: '/repo',
        sandbox: 'workspace-write',
        images: ['/tmp/image.png'],
      }),
    ).toEqual([
      'exec',
      '--json',
      '--sandbox',
      'workspace-write',
      '-c',
      'approval_policy="never"',
      '-c',
      'shell_environment_policy.inherit="all"',
      '--ignore-rules',
      '--skip-git-repo-check',
      '-C',
      '/repo',
      '--image',
      '/tmp/image.png',
      '--',
      '-',
    ]);
  });

  it('passes resume image flags after the resume subcommand', () => {
    expect(
      buildCodexArgs({
        cwd: '/repo',
        sandbox: 'workspace-write',
        threadId: 'thread-123',
        images: ['/tmp/image.png'],
      }),
    ).toEqual([
      'exec',
      '--sandbox',
      'workspace-write',
      '-c',
      'approval_policy="never"',
      '-c',
      'shell_environment_policy.inherit="all"',
      '--ignore-rules',
      '--skip-git-repo-check',
      '-C',
      '/repo',
      'resume',
      '--json',
      '--image',
      '/tmp/image.png',
      'thread-123',
      '-',
    ]);
  });

  it('forwards the selected model as a global --model flag before resume', () => {
    const args = buildCodexArgs({
      cwd: '/repo',
      sandbox: 'workspace-write',
      threadId: 'thread-123',
      model: 'gpt-5-codex',
    });
    expect(args).toContain('--model');
    const modelIdx = args.indexOf('--model');
    expect(args[modelIdx + 1]).toBe('gpt-5-codex');
    // Global flag: must come before the `resume` subcommand.
    expect(modelIdx).toBeLessThan(args.indexOf('resume'));
  });

  it('omits --model when no model is selected', () => {
    expect(buildCodexArgs({ cwd: '/repo', sandbox: 'read-only' })).not.toContain('--model');
  });

  it('can explicitly ignore the user config when profile isolation asks for it', () => {
    expect(
      buildCodexArgs({
        cwd: '/repo',
        sandbox: 'read-only',
        ignoreUserConfig: true,
      }),
    ).toContain('--ignore-user-config');
  });

  it('forwards max reasoning and a full 1024K model context for fresh and resumed runs',()=>{
    for(const threadId of [undefined,'existing-thread']) {
      const args=buildCodexArgs({cwd:'/repo',sandbox:'workspace-write',model:'deepseek-v4.1-flash',reasoningEffort:'max',contextWindow:1048576,threadId});
      expect(args).toContain('model_reasoning_effort="max"');expect(args).toContain('model_context_window=1048576');
      if(threadId){expect(args.indexOf('model_reasoning_effort="max"')).toBeLessThan(args.indexOf('resume'));}
    }
    const defaults=buildCodexArgs({cwd:'/repo',sandbox:'workspace-write'});expect(defaults.some(arg=>arg.startsWith('model_reasoning_effort='))).toBe(false);
  });

  it('forces static debug runs to read-only even when full access is requested',()=>{
    const args=buildCodexArgs({cwd:'/repo',sandbox:'danger-full-access',executionPolicy:'static-debug',staticToolCommand:'node',staticToolScript:'static-tools.mjs',staticToolRoots:['/repo'],staticToolRg:'/rg'});
    const sandboxIndex=args.indexOf('--sandbox');
    expect(args[sandboxIndex+1]).toBe('read-only');
    expect(args).not.toContain('danger-full-access');
    expect(args).not.toContain('--trust');
  });

  it('removes arbitrary execution and adds bounded evidence tools only for static debug runs',()=>{
    const args=buildCodexArgs({cwd:'/repo',sandbox:'workspace-write',executionPolicy:'static-debug',staticToolCommand:'node',staticToolScript:'static-tools.mjs',staticToolRoots:['/repo'],staticToolRg:'/rg'});
    expect(args).toContain('features.shell_tool=false');expect(args).toContain('features.plugins=false');expect(args.some(a=>a.startsWith('mcp_servers={ static_debug_files = '))).toBe(true);expect(args).not.toContain('--dangerously-bypass-hook-trust');
    const standard=buildCodexArgs({cwd:'/repo',sandbox:'workspace-write'});expect(standard).not.toContain('--dangerously-bypass-hook-trust');
  });

});
