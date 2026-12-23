import { spawn } from 'node:child_process';
import type { KeyVault } from '@qa/provider-openrouter';

/**
 * Where an AI key would live once AI is switched on: the Windows credential store, the same
 * place Windows keeps saved passwords, tied to the user's Windows account. The key is never
 * written to a file, never logged, and never put on a command line: it travels to the store
 * through the helper's standard input only.
 *
 * AI is switched OFF in this release. Nothing constructs this vault yet; docs/LATER.md says
 * exactly what turns it on.
 */

const RESOURCE = 'QA Platform';
const USER = 'openrouter';

const SCRIPT = `
$ErrorActionPreference = 'Stop'
[void][Windows.Security.Credentials.PasswordVault, Windows.Security.Credentials, ContentType = WindowsRuntime]
$vault = New-Object Windows.Security.Credentials.PasswordVault
$action = $args[0]
function Find { try { $vault.Retrieve('${RESOURCE}', '${USER}') } catch { $null } }
if ($action -eq 'get') { $found = Find; if ($found) { $found.RetrievePassword(); [Console]::Out.Write($found.Password) } }
elseif ($action -eq 'set') { $secret = [Console]::In.ReadToEnd(); $old = Find; if ($old) { $vault.Remove($old) }; $vault.Add((New-Object Windows.Security.Credentials.PasswordCredential('${RESOURCE}', '${USER}', $secret))) }
elseif ($action -eq 'delete') { $old = Find; if ($old) { $vault.Remove($old) } }
`;

function helper(action: 'get' | 'set' | 'delete', input = ''): Promise<string> {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('The credential store is only available on Windows'));
      return;
    }
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `& { ${SCRIPT} } ${action}`], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => (out += chunk));
    child.on('error', reject);
    // The helper's own messages are dropped on purpose: an error text must never carry the key into a log.
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`The credential store refused (${action})`))));
    child.stdin.end(input);
  });
}

export class WindowsVault implements KeyVault {
  async get(): Promise<string | null> {
    const value = await helper('get');
    return value.length > 0 ? value : null;
  }
  async set(key: string): Promise<void> {
    await helper('set', key);
  }
  async delete(): Promise<void> {
    await helper('delete');
  }
}
