// Puts one "QA Platform" icon on the desktop. Double-clicking it runs apps/local/start.mjs,
// which opens QA Platform in the browser from this computer. Windows only; on other systems
// run `npm run local` instead. Running this again simply replaces the icon.
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
if (process.platform !== 'win32') {
  console.log('The desktop icon is made on Windows only. Use "npm run local" to open QA Platform.');
  process.exit(0);
}

// Everything the script needs is passed through the environment, so no path is ever pasted into code.
const script = `
$desktop = [Environment]::GetFolderPath('Desktop')
$link = Join-Path $desktop 'QA Platform.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
$shortcut.TargetPath = $env:QA_ICON_NODE
$shortcut.Arguments = '"' + $env:QA_ICON_START + '"'
$shortcut.WorkingDirectory = $env:QA_ICON_ROOT
$shortcut.IconLocation = $env:QA_ICON_ICO
$shortcut.WindowStyle = 7
$shortcut.Description = 'QA Platform on this computer'
$shortcut.Save()
Write-Output $link
`;
const made = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
  encoding: 'utf8',
  env: { ...process.env, QA_ICON_NODE: process.execPath, QA_ICON_START: join(ROOT, 'apps', 'local', 'start.mjs'), QA_ICON_ROOT: ROOT, QA_ICON_ICO: join(ROOT, 'apps', 'local', 'assets', 'icon.ico') },
});
if (made.status !== 0) {
  console.error(`The icon could not be made: ${made.stderr}`);
  process.exit(1);
}
console.log(`Desktop icon ready: ${made.stdout.trim()}`);
