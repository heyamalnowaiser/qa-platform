// Runs a local tool with extra environment variables, the same way on every operating system.
// Usage: node scripts/run-with-env.mjs NAME=value [NAME=value ...] <tool> [args...]
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const env = { ...process.env };
while (args.length > 0 && /^[A-Z_][A-Z0-9_]*=/.test(args[0])) {
  const [name, ...rest] = args.shift().split('=');
  env[name] = rest.join('=');
}
const result = spawnSync('npx', args, { stdio: 'inherit', env, shell: true });
process.exit(result.status ?? 1);
