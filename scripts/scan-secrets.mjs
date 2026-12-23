// A small, dependency-free secret scan over tracked and untracked (non-ignored) files.
// It complements GitHub secret scanning; it does not replace it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const RULES = [
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['Anthropic or OpenAI style key', /\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
  ['Password assignment', /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"][^'"\s]{12,}['"]/i],
];
// Demo-only values that are meant to be public. Keep this list tiny and explicit.
const ALLOW = [/demo1234/, /hunter2-demo/];

const list = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8' });
const hits = [];
let scanned = 0;
for (const file of list.split('\0').filter(Boolean)) {
  if (/\.(png|jpg|jpeg|gif|webp|ico|woff2?|zip|pdf)$/i.test(file) || file === 'package-lock.json') continue;
  let text;
  try {
    text = readFileSync(resolve(ROOT, file), 'utf8');
  } catch {
    continue;
  }
  scanned++;
  text.split('\n').forEach((line, index) => {
    if (ALLOW.some((re) => re.test(line))) return;
    for (const [name, re] of RULES) {
      if (re.test(line)) hits.push(`${file}:${index + 1}: ${name}`);
    }
  });
}

if (hits.length > 0) {
  console.error(`Secret scan failed (values are not printed):\n- ${hits.join('\n- ')}`);
  process.exit(1);
}
console.log(`Secret scan passed: ${scanned} files, 0 findings.`);
