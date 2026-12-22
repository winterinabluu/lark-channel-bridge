import type { ProfileConfig } from '../src/config/profile-schema';
export interface DeploymentOptions {appId:string;binaryPath:string;workspace?:string;defaultModel?:string;modelProvider?:string}
export function deploymentPaths(root:string):{root:string;home:string;configFile:string;profileDir:string;entry:string;pidFile:string;stopFile:string};
export function buildBotConfig(root:string,options:DeploymentOptions):{schemaVersion:2;activeProfile:string;profiles:{codex:ProfileConfig}};
export function findCodexBinary():string;
export function rejectOldAppId(appId:string):void;
