#!/usr/bin/env node
// Usage: node install.mjs <project-dir>
// Copies the harness into a project. It never overwrites a file that exists, except it merges .claude/settings.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), 'template');
const dst = path.resolve(process.argv[2] || '.');
if (!fs.existsSync(path.join(dst, '.git'))) { console.error('Target is not a git repository. Run "git init" first.'); process.exit(1); }

const merge = (a, b) => Array.isArray(a) ? [...new Set([...a, ...b].map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x))
  : a && typeof a === 'object' ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, k in a && k in b ? merge(a[k], b[k]) : a[k] ?? b[k]]))
  : a;

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

for (const f of walk(src)) {
  const rel = path.relative(src, f), out = path.join(dst, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (rel === 'CLAUDE.harness.md') continue; // init-harness appends it to CLAUDE.md
  if (rel === path.join('.claude', 'settings.json') && fs.existsSync(out)) {
    const merged = merge(JSON.parse(fs.readFileSync(out, 'utf8')), JSON.parse(fs.readFileSync(f, 'utf8')));
    fs.writeFileSync(out, JSON.stringify(merged, null, 2) + '\n');
    console.log('merged  ' + rel);
  } else if (fs.existsSync(out)) console.log('kept    ' + rel);
  else { fs.copyFileSync(f, out); console.log('added   ' + rel); }
}
fs.copyFileSync(path.join(src, 'CLAUDE.harness.md'), path.join(dst, 'harness', 'CLAUDE.harness.md'));
// Remember where the harness came from, so /harness-update can fetch updates. Only a git URL is saved: a local path differs on each machine.
try {
  const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: path.dirname(src), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  if (/^https:\/\//.test(url)) fs.writeFileSync(path.join(dst, 'harness', '.harness-source'), url + '\n');
} catch {}
console.log('\nDone. Open Claude Code in the project and run /init-harness.');
