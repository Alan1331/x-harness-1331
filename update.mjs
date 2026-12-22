#!/usr/bin/env node
// Usage: node update.mjs <project-dir> [--apply] [--no-pull]
// Fetches the latest harness from its remote repo, then updates a project that already has the harness.
// Default is a dry run: it lists what would change. Add --apply to write the files.
// Run it yourself in a terminal. The hooks block the model from changing guard files.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, 'template');
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const dst = path.resolve(args.find((a) => !a.startsWith('--')) || '.');
const die = (m) => { console.error('update: ' + m); process.exit(1); };
const git = (a, cwd) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

if (!fs.existsSync(path.join(dst, 'harness', 'bin', 'harness.mjs'))) die('the project has no harness. Run install.mjs first.');

// Files that belong to the project, not to the harness. The update never touches them.
const KEEP = ['harness/backlog/', 'harness/config.json', 'harness/audit/', 'harness/standards/design.md'];
// Files from the template that are not copied as they are.
const SKIP = new Set(['CLAUDE.harness.md']);

// 1. Fetch the latest harness.
if (!flag('--no-pull')) {
  try { console.log('pulling harness: ' + (git(['pull', '--ff-only'], here).split('\n').pop())); }
  catch (e) { die('git pull failed in ' + here + '. Fix it or use --no-pull. ' + (e.stderr || '')); }
}
let version = 'unknown';
try { version = git(['rev-parse', '--short', 'HEAD'], here); } catch {}
const vfile = path.join(dst, 'harness', '.harness-version');
const current = fs.existsSync(vfile) ? fs.readFileSync(vfile, 'utf8').trim() : 'unknown';
console.log(`project harness: ${current} -> latest: ${version}`);

// 2. Compare.
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const same = (a, b) => fs.readFileSync(a, 'utf8').replace(/\r\n/g, '\n') === fs.readFileSync(b, 'utf8').replace(/\r\n/g, '\n');
const merge = (a, b) => Array.isArray(a) ? [...new Set([...a, ...b].map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x))
  : a && typeof a === 'object' ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, k in a && k in b ? merge(a[k], b[k]) : a[k] ?? b[k]]))
  : a;

const todo = [];
for (const f of walk(src)) {
  const rel = path.relative(src, f).split(path.sep).join("/");
  if (SKIP.has(rel) || (KEEP.some((k) => rel.startsWith(k)) && rel !== 'harness/backlog/TEMPLATE.md')) continue; // the template of new backlogs is harness-owned
  const out = path.join(dst, rel);
  if (!fs.existsSync(out)) { todo.push({ rel, out, f, kind: 'add' }); continue; }
  if (rel === '.claude/settings.json') {
    const cur = JSON.parse(fs.readFileSync(out, 'utf8')), m = merge(cur, JSON.parse(fs.readFileSync(f, 'utf8')));
    if (JSON.stringify(m) !== JSON.stringify(cur)) todo.push({ rel, out, f, kind: 'merge', merged: JSON.stringify(m, null, 2) + '\n' });
  } else if (!same(f, out)) todo.push({ rel, out, f, kind: 'update' });
}
const cl = path.join(dst, 'harness', 'CLAUDE.harness.md');
if (!fs.existsSync(cl) || !same(path.join(src, 'CLAUDE.harness.md'), cl)) todo.push({ rel: 'harness/CLAUDE.harness.md', out: cl, f: path.join(src, 'CLAUDE.harness.md'), kind: 'update' });

if (!todo.length) { console.log('Already up to date.'); if (flag('--apply') && current !== version) fs.writeFileSync(vfile, version + '\n'); process.exit(0); }
for (const t of todo) console.log(`${flag('--apply') ? t.kind.padEnd(7) : 'would ' + t.kind}  ${t.rel}`);

// 3. Apply.
if (!flag('--apply')) { console.log('\nDry run. Run again with --apply to write these files.'); process.exit(0); }
for (const t of todo) {
  fs.mkdirSync(path.dirname(t.out), { recursive: true });
  if (t.merged) fs.writeFileSync(t.out, t.merged); else fs.copyFileSync(t.f, t.out);
}
fs.writeFileSync(vfile, version + '\n');
if (!fs.existsSync(path.join(dst, 'graphify-out', 'graph.json'))) {
  console.log('\nWARNING: graphify is required now. Glob and Grep are blocked until the graph exists.');
  console.log('In the project run: uv tool install graphifyy, then: graphify install --project');
  console.log('Then in Claude Code: node harness/bin/harness.mjs graph-build start, then /graphify ., then node harness/bin/harness.mjs graph-build stop.');
}
console.log(`\nDone. ${todo.length} file(s) changed. Review with "git diff" in the project, then commit.`);
if (todo.some((t) => t.rel === 'harness/CLAUDE.harness.md')) console.log('CLAUDE.harness.md changed. Update the harness section in the project CLAUDE.md to match.');
