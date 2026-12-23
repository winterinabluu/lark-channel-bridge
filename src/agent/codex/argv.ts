import type { ChatModelOptions } from '../../config/schema';
import type { SandboxMode } from '../../config/profile-schema';

export interface BuildCodexArgsInput extends ChatModelOptions {
  cwd: string;
  sandbox: SandboxMode;
  threadId?: string;
  images?: readonly string[];
  ignoreUserConfig?: boolean;
  ignoreRules?: boolean;
  /** Forwarded to `codex exec --model`. Omitted uses the Codex default. */
  model?: string;
  modelProvider?: string;
  staticToolCommand?: string;
  staticToolScript?: string;
  staticToolRoots?: string[];
  staticToolRg?: string;
  disabledMcpServers?: string[];
}

export function buildCodexArgs(input: BuildCodexArgsInput): string[] {
  if (
    input.sandbox !== 'read-only' &&
    input.sandbox !== 'workspace-write' &&
    input.sandbox !== 'danger-full-access'
  ) {
    throw new Error(`unsafe sandbox mode: ${input.sandbox}`);
  }

  const guardFlags: string[] = [];
  if (input.executionPolicy === 'static-debug') {

    if (!input.staticToolCommand || !input.staticToolScript || !input.staticToolRg) throw new Error('Static debug evidence tools are required');
    guardFlags.push('-c','features.shell_tool=false','-c','features.unified_exec=false','-c','features.plugins=false','-c','features.apps=false','-c','features.multi_agent=false');
    guardFlags.push('-c', 'plugins={}');
    const config = '{ command = '+JSON.stringify(input.staticToolCommand)+', args = ['+JSON.stringify(input.staticToolScript)+'], enabled = true, env = { STATIC_DEBUG_ROOTS = '+JSON.stringify(JSON.stringify(input.staticToolRoots??[]))+', STATIC_DEBUG_RG = '+JSON.stringify(input.staticToolRg)+' } }';
    guardFlags.push('-c','mcp_servers={ static_debug_files = '+config+' }');

  }
  const sandbox = input.executionPolicy === 'static-debug' ? 'read-only' : input.sandbox;
  const globalFlags = [
    ...guardFlags,
    '--sandbox',
    sandbox,
    ...(input.model ? ['--model', input.model] : []),
    ...(input.modelProvider ? ['-c', 'model_provider='+JSON.stringify(input.modelProvider)] : []),
    ...(input.reasoningEffort ? ['-c', 'model_reasoning_effort=' + JSON.stringify(input.reasoningEffort)] : []),
    ...(input.contextWindow !== undefined ? ['-c', 'model_context_window=' + input.contextWindow] : []),
    '-c',
    'approval_policy="never"',
    '-c',
    'shell_environment_policy.inherit="all"',
    ...(input.ignoreUserConfig === true ? ['--ignore-user-config'] : []),
    ...(input.ignoreRules === false ? [] : ['--ignore-rules']),
    '--skip-git-repo-check',
    '-C',
    input.cwd,
  ];

  const imageFlags = (input.images ?? []).flatMap((path) => ['--image', path]);

  if (input.threadId) {
    return [
      'exec',
      ...globalFlags,
      'resume',
      '--json',
      ...imageFlags,
      input.threadId,
      '-',
    ];
  }

  return [
    'exec',
    '--json',
    ...globalFlags,
    ...imageFlags,
    ...(imageFlags.length > 0 ? ['--'] : []),
    '-',
  ];
}
