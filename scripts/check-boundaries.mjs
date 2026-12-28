// Enforces the module boundaries described in docs/ARCHITECTURE.md.
// A package may import only the workspace packages listed for it here.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const ALLOWED = {
  'packages/core': [],
  'packages/language': ['@qa/core'],
  'packages/codegen': ['@qa/core'],
  'packages/checks': ['@qa/core'],
  'packages/runner-web': ['@qa/core'],
  'packages/runner-playwright': ['@qa/core', '@qa/checks', '@qa/runner-web'],
  'packages/runner-mobile': ['@qa/core'],
  'packages/provider-openrouter': ['@qa/core'],
  'packages/proof': ['@qa/core'],
  'packages/critic': ['@qa/core', '@qa/language'],
  'packages/personas': ['@qa/core', '@qa/proof'],
  'packages/failures': ['@qa/core', '@qa/personas', '@qa/proof'],
  'packages/explorer': ['@qa/core', '@qa/language'],
  'packages/scenarios': ['@qa/core', '@qa/language'],
  'packages/workspace': ['@qa/core', '@qa/checks', '@qa/proof', '@qa/personas', '@qa/failures', '@qa/language', '@qa/scenarios', '@qa/situations', '@qa/twins'],
  'packages/changes': [],
  'packages/twins': ['@qa/core', '@qa/proof'],
  'packages/situations': ['@qa/core', '@qa/language'],
  'packages/advisor': ['@qa/core', '@qa/twins', '@qa/situations', '@qa/checks', '@qa/failures', '@qa/personas', '@qa/proof', '@qa/workspace'],
  'packages/reports': ['@qa/core', '@qa/twins', '@qa/situations', '@qa/changes', '@qa/advisor', '@qa/personas', '@qa/failures', '@qa/critic', '@qa/checks', '@qa/proof', '@qa/workspace'],
  'packages/authoring': ['@qa/core', '@qa/codegen', '@qa/explorer', '@qa/language', '@qa/workspace'],
  'apps/local': ['@qa/core', '@qa/twins', '@qa/situations', '@qa/changes', '@qa/advisor', '@qa/personas', '@qa/failures', '@qa/critic', '@qa/proof', '@qa/authoring', '@qa/checks', '@qa/explorer', '@qa/language', '@qa/runner-playwright', '@qa/runner-web', '@qa/provider-openrouter', '@qa/workspace', '@qa/reports'],
  'apps/web': ['@qa/core', '@qa/twins', '@qa/situations', '@qa/changes', '@qa/advisor', '@qa/personas', '@qa/failures', '@qa/critic', '@qa/proof', '@qa/authoring', '@qa/checks', '@qa/language', '@qa/codegen', '@qa/runner-web', '@qa/explorer', '@qa/scenarios', '@qa/workspace', '@qa/reports'],
};
// Engine packages must stay free of browser-only or Node-only runtime imports.
const NO_PLATFORM = ['packages/core', 'packages/language', 'packages/codegen', 'packages/explorer', 'packages/scenarios', 'packages/provider-openrouter', 'packages/workspace', 'packages/reports', 'packages/checks', 'packages/authoring', 'packages/proof', 'packages/critic', 'packages/personas', 'packages/failures', 'packages/advisor', 'packages/changes', 'packages/situations', 'packages/twins'];

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (/\.(ts|mts|js|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

const problems = [];
for (const [pkg, allowed] of Object.entries(ALLOWED)) {
  const pkgRoot = join(ROOT, pkg);
  for (const file of files(pkgRoot)) {
    const text = readFileSync(file, 'utf8');
    const where = relative(ROOT, file).split(sep).join('/');
    // A whole import line inside double quotes is text of a generated script, not an import of this file.
    const imports = text.replace(/"import [^"\n]*"/g, '""');
    for (const match of imports.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
      const spec = match[1];
      if (spec.startsWith('@qa/')) {
        const name = spec.split('/').slice(0, 2).join('/');
        if (spec !== name) problems.push(`${where}: deep import "${spec}" (import the package root)`);
        if (!allowed.includes(name)) problems.push(`${where}: "${pkg}" may not import "${name}"`);
      } else if (spec.startsWith('.')) {
        const target = resolve(file, '..', spec);
        if (!target.startsWith(pkgRoot + sep)) problems.push(`${where}: relative import "${spec}" leaves the package`);
      } else if (NO_PLATFORM.includes(pkg) && !file.endsWith('.test.ts') && (spec.startsWith('node:') || spec === 'fs' || spec === 'path')) {
        problems.push(`${where}: engine package imports platform module "${spec}"`);
      }
    }
    // Text inside quotes is not code that runs here: the code generator writes Playwright
    // scripts that mention `document`, but it never touches a browser itself.
    const code = text.replace(/String\.raw`[^`]*`/g, "''").replace(/\/\*[\s\S]*?\*\//g, '').replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");
    if (NO_PLATFORM.includes(pkg) && !file.endsWith('.test.ts') && /\b(?:document|window|localStorage)\./.test(code)) {
      problems.push(`${where}: engine package touches browser globals`);
    }
  }
}

if (problems.length > 0) {
  console.error(`Boundary check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Boundary check passed for ${Object.keys(ALLOWED).length} modules.`);
