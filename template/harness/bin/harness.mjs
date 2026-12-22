#!/usr/bin/env node
// Harness CLI. One file. No dependencies. Needs Node 18+ and git.
// It does two jobs: backlog commands, and security hooks for Claude Code.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (args, cwd) => { try { return git(args, cwd); } catch { return null; } };
const die = (m) => { console.error('harness: ' + m); process.exit(1); };
// ---- hook events ---------------------------------------------------------
// Each block and each crash of a hook is written to harness/.state/hook-events.jsonl. "hook-report" reads it.
// The file stays on this machine (harness/.state is not in git). It holds no prompt text. Paths, emails and long tokens are redacted.
let HOOK = null, INPUT = {}, ROOT_FOR_LOG = null;
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n);
const redact = (s) => {
  let t = String(s);
  for (const p of [ROOT_FOR_LOG, ROOT_FOR_LOG && ROOT_FOR_LOG.split(path.sep).join('/'), INPUT.cwd, INPUT.cwd && INPUT.cwd.replaceAll('\\', '/')].filter(Boolean)) t = t.split(p).join('<root>');
  return t.split(os.homedir()).join('~').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>').replace(/\b[A-Za-z0-9_-]{24,}\b/g, '<long-token>');
};
const logHook = (kind, rule) => {
  if (!HOOK || !ROOT_FOR_LOG || process.env.HARNESS_NO_LOG) return;
  try {
    const ti = INPUT.tool_input || {};
    const target = ti.command || ti.file_path || ti.notebook_path || ti.pattern || '';
    const dir = path.join(ROOT_FOR_LOG, 'harness', '.state');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'hook-events.jsonl'), JSON.stringify({ ts: new Date().toISOString(), hook: HOOK, kind, rule: redact(clip(rule, 200)), tool: INPUT.tool_name || '', target: redact(clip(target, 160)), node: process.version, os: process.platform }) + '\n');
  } catch {}
};
const deny = (m) => { logHook('block', m); console.error('BLOCKED by harness: ' + m); process.exit(2); };

// If git cannot find the project, a hook must block. A crash would exit with code 1, and Claude Code would let the tool run.
const ROOT = (() => {
  try { return path.dirname(path.resolve(git(['rev-parse', '--path-format=absolute', '--git-common-dir']))); }
  catch (e) {
    if ((process.argv[2] || '').startsWith('hook-')) { console.error('BLOCKED by harness: cannot find the git project (' + clip(e.message, 120) + ')'); process.exit(2); }
    throw e;
  }
})();
ROOT_FOR_LOG = ROOT;
const BL = path.join(ROOT, 'harness', 'backlog');
const STATE = path.join(ROOT, 'harness', '.state');
const AUDIT = path.join(ROOT, 'harness', 'audit', 'packages.json');
const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'harness', 'config.json'), 'utf8'));
const me = () => git(['config', 'user.email']);
const today = () => new Date().toISOString().slice(0, 10);
const read = (p) => fs.readFileSync(p, 'utf8');

// ---- model settings and graphify -----------------------------------------
const CFG = path.join(ROOT, 'harness', 'config.json');
const ROLES = ['planner', 'executor', 'tester', 'reviewer', 'adversary'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL_DEFAULTS = {
  planner: { model: 'claude-opus-5-6', effort: 'medium' },
  executor: { model: 'claude-sonnet-5-6', effort: 'high' },
  tester: { model: 'claude-sonnet-5-6', effort: 'high' },
  reviewer: { model: 'claude-opus-5-6', effort: 'medium' },
  adversary: { model: 'claude-opus-5-6', effort: 'high' }, // optional. Opus, not Fable: Fable needs a Max plan, and the default must work on Pro.
};
// Settings in config.json override the defaults. Old projects with no "models" key use the defaults.
const models = () => {
  const set = fs.existsSync(CFG) ? JSON.parse(read(CFG)).models || {} : {};
  return Object.fromEntries(ROLES.map((r) => [r, { ...MODEL_DEFAULTS[r], ...set[r] }]));
};
const BUILD = path.join(STATE, 'graph-building'); // marker: graphify is building the graph. The search hook allows Glob and Grep for 30 minutes.
// The graph is in the checkout of the caller, or in the main checkout (worktrees may not have it).
const graphFile = (cwd) => [cwd, ROOT].filter(Boolean).map((d) => path.join(d, 'graphify-out', 'graph.json')).find((p) => fs.existsSync(p));

// ---- backlog files -------------------------------------------------------
const FLOW = {
  draft: ['ready'],
  ready: ['in-progress', 'draft'],
  'in-progress': ['needs-review'],
  'needs-review': ['done', 'in-progress'],
  done: [],
};
const GATED = new Set(['draft>ready', 'needs-review>done']); // only the developer may do these

const files = () => fs.readdirSync(BL).filter((f) => /^\d+-.+\.md$/.test(f));
const find = (n) => {
  const f = files().find((x) => parseInt(x, 10) === Number(n));
  return f ? path.join(BL, f) : die(`backlog ${n} not found`);
};
const field = (t, k) => ((t.match(new RegExp(`^${k}:[ \\t]*(.*)$`, 'm')) || [])[1] || '').trim();
const section = (t, name) => (t.match(new RegExp('^## ' + name + '[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))', 'm')) || [])[1] || '';
const setField = (t, k, v) => t.replace(new RegExp(`^${k}:.*$`, 'm'), `${k}: ${v}`);

// ---- git sync ------------------------------------------------------------
const hasRemote = () => !!tryGit(['remote'], ROOT);
const sync = () => {
  if (!hasRemote()) return;
  try { git(['pull', '--ff-only'], ROOT); } catch (e) { die('pull failed. Fix it first. ' + (e.stderr || '')); }
};
const onDev = () => {
  const b = git(['branch', '--show-current'], ROOT);
  if (b !== cfg().branches.dev) die(`main checkout is on "${b}". Switch it to "${cfg().branches.dev}".`);
};
const commitPush = (file, msg) => {
  git(['add', file], ROOT);
  git(['commit', '-m', msg, '--', file], ROOT);
  if (hasRemote()) { try { git(['push'], ROOT); } catch { console.error('warning: push failed. Run engineer-sync.'); } }
};
const outbox = (rec) => {
  fs.mkdirSync(STATE, { recursive: true });
  fs.appendFileSync(path.join(STATE, 'outbox.jsonl'), JSON.stringify({ ...rec, ts: new Date().toISOString() }) + '\n');
};

// ---- developer approval tokens ------------------------------------------
// A token is written only by the UserPromptSubmit hook, when the developer types /approve.
const tokenFile = (k) => path.join(STATE, 'approvals', k);
const useToken = (k, hint) => {
  const p = tokenFile(k);
  if (!fs.existsSync(p)) die(`developer approval is needed. The developer must type: ${hint}`);
  const t = JSON.parse(read(p));
  fs.unlinkSync(p);
  if (t.email !== me() || Date.now() - t.ts > 7 * 864e5) die('approval is old or from another developer');
};

// Settings commands need the developer to type /harness-settings first. The hook writes the token. It lasts 1 hour and can be used many times.
const needSettings = (slash = 'harness-settings') => {
  const p = tokenFile(slash);
  const t = fs.existsSync(p) ? JSON.parse(read(p)) : null;
  if (!t || t.email !== me() || Date.now() - t.ts > 36e5) die(`the developer must type /${slash} first. Only the developer can do this.`);
};

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const remoteMax = () => {
  const out = tryGit(['ls-remote', '--heads', 'origin', 'backlog/*'], ROOT) || '';
  return Math.max(0, ...[...out.matchAll(/backlog\/(\d+)-/g)].map((m) => +m[1]));
};

const dupes = () => {
  const by = {};
  for (const f of files().sort()) (by[parseInt(f, 10)] ||= []).push(f);
  return Object.values(by).filter((a) => a.length > 1);
};
// Move a backlog to the next free number. Updates the file name, id, heading, and branch.
const renumber = (file) => {
  const old = parseInt(file, 10), slug = file.replace(/^\d+-/, '').replace(/\.md$/, '');
  const n = Math.max(0, ...files().map((x) => parseInt(x, 10)), remoteMax()) + 1;
  const t = setField(setField(read(path.join(BL, file)), 'id', n), 'branch', `backlog/${n}-${slug}`).replace(/^# \d+\./m, `# ${n}.`);
  fs.rmSync(path.join(BL, file));
  fs.writeFileSync(path.join(BL, `${String(n).padStart(4, '0')}-${slug}.md`), t.trimEnd() + `
- ${today()} | ${me()} | renumbered ${old} -> ${n}
`);
  return n;
};

// ---- merge after approval ------------------------------------------------
// config.json: "merge": { "mode": "direct" | "pr" }. Default is "direct".
const mergeMode = () => (fs.existsSync(CFG) && JSON.parse(read(CFG)).merge?.mode) || 'direct';
// Runs when the developer approves needs-review -> done. Returns a one-line result.
const fail = (m) => { throw new Error(m); }; // not die(): the caller must restore the approval
const integrate = (n, branch, t) => {
  const dev = cfg().branches.dev;
  if (!branch || tryGit(['rev-parse', '--verify', branch], ROOT) === null) fail(`branch "${branch}" not found. Nothing to merge.`);
  if (mergeMode() === 'pr') {
    if (!hasRemote()) return 'warning: no remote. PR not created.';
    try {
      git(['push', '-u', 'origin', branch], ROOT);
      const pr = prText(n, t, branch);
      const url = execFileSync('gh', ['pr', 'create', '--base', dev, '--head', branch, '--title', pr.title, '--body', pr.body], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      return `pull request: ${url}`;
    } catch (e) { return `warning: PR not created (${(e.stderr || e.message).toString().trim()}). Run: gh pr create --base ${dev} --head ${branch}`; }
  }
  if (git(['status', '--porcelain', '--untracked-files=no'], ROOT)) fail('the main checkout has uncommitted changes. Commit or stash them, then approve again.');
  try { git(['merge', '--no-ff', '-m', `backlog ${n}: merge ${branch}`, branch], ROOT); }
  catch (e) { tryGit(['merge', '--abort'], ROOT); fail(`merge conflict. Merge "${dev}" into "${branch}" in the worktree, fix it, then approve again. ${(e.stderr || '').toString().trim()}`); }
  tryGit(['worktree', 'remove', path.join(path.dirname(ROOT), `${path.basename(ROOT)}.worktrees`, `backlog-${n}`)], ROOT);
  return `merged ${branch} into ${dev}`;
};

// ---- commands ------------------------------------------------------------
// ---- decision log, verdicts, backlog type, lint, PR text -------------------
// Logs are append-only. Only the "log" and "verdict" commands write them. hook-edit and hook-bash block hand edits.
const LOGS = path.join(ROOT, 'harness', 'logs');
const TYPES = ['feature', 'bug', 'refactor'];
const VERDICTS = ['VERIFIED', 'NOT_VERIFIED', 'INCONCLUSIVE'];
const LOG_HEAD = ['ts', 'phase', 'decision', 'why', 'evidence', 'result'];
const VERDICT_HEAD = ['ts', 'test', 'verdict', 'surface', 'note'];
const cell = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim() || '-';
const appendRow = (file, header, cols) => {
  fs.mkdirSync(LOGS, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, header.join('\t') + '\n');
  fs.appendFileSync(file, cols.map(cell).join('\t') + '\n');
};
const rows = (file) => (fs.existsSync(file) ? read(file).split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split('\t')) : []);
const logFile = (n) => path.join(LOGS, `${n}.tsv`);
const verdictFile = (n) => path.join(LOGS, `${n}.verdicts.tsv`);
const typeOf = (t) => field(t, 'type') || 'feature';
const lines = (t, name) => section(t, name).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('<!--'));
const testIds = (t) => [...new Set((section(t, 'Test cases').match(/^\s*\|?\s*[A-Za-z]+-?\d+\b/gm) || []).map((x) => x.replace(/^[\s|]+/, '').trim()))];
// The newest row for a test wins. A wrong verdict gets a new row that replaces it. Old rows stay.
const latestVerdicts = (n) => { const m = {}; for (const r of rows(verdictFile(n))) m[r[1]] = { verdict: r[2], surface: r[3], note: r[4] }; return m; };
const verdictState = (n, t) => {
  const lv = latestVerdicts(n);
  const list = testIds(t).map((id) => ({ id, ...(lv[id] || { verdict: 'NO_VERDICT', surface: '-', note: '' }) }));
  return { list, bad: list.filter((x) => x.verdict !== 'VERIFIED') };
};
const wtDir = (n) => path.join(path.dirname(ROOT), `${path.basename(ROOT)}.worktrees`, `backlog-${n}`);

const DECOMP = ['Blocking first steps', 'Independent workstreams', 'Shared mutable state', 'Smallest safe decomposition'];
const lintBacklog = (t) => {
  const out = [];
  if (!/^## Decomposition check/m.test(t)) out.push('missing section "Decomposition check"');
  else for (const k of DECOMP) {
    const l = lines(t, 'Decomposition check').find((x) => x.replace(/^[-*]\s*/, '').toLowerCase().startsWith(k.toLowerCase() + ':'));
    const v = l ? l.slice(l.indexOf(':') + 1).trim() : null;
    if (v === null) out.push(`decomposition: line "${k}" is missing`);
    else if (!v) out.push(`decomposition: "${k}" is empty. Write the answer, or "n/a: <reason>"`);
    else if (/^n\/a\s*:?\s*$/i.test(v)) out.push(`decomposition: "${k}" says n/a with no reason`);
  }
  if (lines(t, 'Open assumptions').some((l) => !/^[-*]?\s*none\b/i.test(l))) out.push('open assumptions are not "None"');
  if (!testIds(t).length) out.push('no test cases');
  if (!TYPES.includes(field(t, 'type'))) out.push(`type is "${field(t, 'type')}". Use: ${TYPES.join(', ')}`);
  return out;
};

// PR title and body: type(scope): subject, then sections Why, What changed, Scope, Tradeoffs, Blast Radius, Verification. Maximum 40 lines.
const PRTYPE = { feature: 'feat', bug: 'fix', refactor: 'refactor' };
const bullets = (t, name, max) => lines(t, name).filter((l) => !/^[-*]?\s*none\s*$/i.test(l)).slice(0, max);
const prText = (n, t, branch) => {
  const dev = cfg().branches.dev, type = typeOf(t);
  const stat = tryGit(['diff', '--shortstat', `${dev}...${branch}`], ROOT) || 'no diff';
  const dirs = [...new Set((tryGit(['diff', '--name-only', `${dev}...${branch}`], ROOT) || '').split('\n').filter(Boolean).map((f) => f.split('/')[0]))].slice(0, 8);
  const vs = Object.values(latestVerdicts(n)), count = (v) => vs.filter((x) => x.verdict === v).length;
  const verif = [
    vs.length ? `Test verdicts: ${count('VERIFIED')} verified, ${count('NOT_VERIFIED')} not verified, ${count('INCONCLUSIVE')} inconclusive.` : 'No test verdicts are recorded.',
    field(t, 'review') ? `Review: ${field(t, 'review')}` : '',
    `Test command: ${(cfg().tests || {}).command || 'not set'}`,
  ].filter(Boolean);
  const secs = [
    ['Why', bullets(t, 'Requirements', 4)],
    ['What changed', bullets(t, 'Implementation plan', 6)],
    ['Scope', [`Backlog ${n}, type ${type}.`, stat]],
    ['Tradeoffs', bullets(t, 'Decisions', 3)],
    ['Blast Radius', dirs.length ? [`Top-level paths changed: ${dirs.join(', ')}.`] : []],
    ['Verification', verif],
  ].filter(([, b]) => b.length);
  let body = secs.map(([h, b]) => `## ${h}\n${b.join('\n')}`).join('\n\n').split('\n');
  if (body.length > 40) body = [...body.slice(0, 39), `(Cut at 40 lines. See backlog ${n}.)`];
  return { title: `${PRTYPE[type] || 'feat'}(backlog-${n}): ${field(t, 'title')}`, body: body.join('\n') };
};

const cmd = {
  next() { console.log(Math.max(0, ...files().map((f) => parseInt(f, 10)), remoteMax()) + 1); },

  new(title, ...rest) {
    if (!title) die('usage: new "<title>" [--type feature|bug|refactor]');
    const ti = rest.indexOf('--type'), type = ti >= 0 ? rest[ti + 1] : 'feature';
    if (!TYPES.includes(type)) die(`type must be one of: ${TYPES.join(', ')}`);
    onDev(); sync();
    const n = Math.max(0, ...files().map((f) => parseInt(f, 10)), remoteMax()) + 1;
    const slug = slugify(title);
    const t = read(path.join(BL, 'TEMPLATE.md'))
      .replaceAll('{{id}}', n).replaceAll('{{title}}', title).replaceAll('{{owner}}', me())
      .replaceAll('{{date}}', today()).replaceAll('{{branch}}', `backlog/${n}-${slug}`).replaceAll('{{type}}', type);
    const f = path.join(BL, `${String(n).padStart(4, '0')}-${slug}.md`);
    fs.writeFileSync(f, t);
    git(['add', f], ROOT);
    git(['commit', '-m', `backlog ${n}: create`], ROOT);
    let last = path.basename(f);
    if (hasRemote()) {
      try { git(['push'], ROOT); } catch {
        // Another engineer pushed first. Rebase, and shift our number if it is now taken.
        try { git(['pull', '--rebase'], ROOT); } catch { die('rebase conflict. Run: git rebase --abort, then use engineer-sync.'); }
        if (dupes().some((a) => a.includes(last))) {
          const m = renumber(last);
          git(['add', '-A', '--', BL], ROOT);
          git(['commit', '-m', `backlog ${m}: renumber from ${n}`], ROOT);
          console.error(`number ${n} was taken. The backlog is now number ${m}.`);
          last = files().find((x) => parseInt(x, 10) === m);
        }
        try { git(['push'], ROOT); } catch { console.error('warning: push failed. Run engineer-sync.'); }
      }
    }
    outbox({ id: parseInt(last, 10), title, status: 'draft', owner: me() });
    console.log(path.join(BL, last));
  },

  // Show backlog numbers that are used twice. The older backlog keeps the number.
  check() {
    try { git(['fetch','--all','--prune'], ROOT); git(['pull','--rebase'], ROOT); } catch (e) { die('pull failed: ' + (e.stderr || e.message)); }
    for (const group of dupes()) for (const f of group) {
      const t = read(path.join(BL, f)), b = field(t, 'branch');
      const remote = !!tryGit(['ls-remote', '--exit-code', '--heads', 'origin', b], ROOT);
      console.log([f, field(t, 'owner'), field(t, 'created'), remote ? 'branch-pushed' : 'no-branch'].join(' | '));
    }
  },

  renumber(file) {
    onDev();
    const t = read(path.join(BL, file));
    if (field(t, 'owner') !== me()) die('only the owner can renumber a backlog');
    if (!dupes().some((a) => a.includes(file))) die('this number is not used twice');
    const m = renumber(file);
    git(['add', '-A', '--', BL], ROOT);
    git(['commit', '-m', `backlog ${m}: renumber`], ROOT);
    if (hasRemote()) git(['push'], ROOT);
    outbox({ id: m, renumbered: true });
    console.log(`now number ${m}`);
  },

  // list [status] [--detail]. With --detail, print the main facts of each backlog.
  list(...args) {
    const detail = args.includes('--detail'), status = args.find((a) => !a.startsWith('--'));
    for (const f of files().sort()) {
      const t = read(path.join(BL, f));
      if (status && field(t, 'status') !== status) continue;
      const head = [field(t, 'id'), field(t, 'status'), field(t, 'owner') || '-', field(t, 'title')].join(' | ');
      if (!detail) { console.log(head); continue; }
      const items = (name) => (section(t, name).match(/^\s*(?:[-*]|\d+\.)\s+\S.*$/gm) || []).filter((l) => !/^\s*-\s+None\s*$/i.test(l));
      const rows = (section(t, 'Test cases').match(/^\s*\|?\s*[A-Za-z]+-?\d+/gm) || []).length;
      const reqs = section(t, 'Requirements').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('<!--'));
      console.log(head);
      console.log(`  type: ${typeOf(t)} | branch: ${field(t, 'branch')} | created: ${field(t, 'created')} | updated: ${field(t, 'updated')}`);
      console.log(`  review: ${field(t, 'review') || '-'} | tracker_row: ${field(t, 'tracker_row') || '-'}`);
      console.log(`  requirements: ${reqs.length} | open assumptions: ${items('Open assumptions').length} | test cases: ${rows}`);
      reqs.forEach((r) => console.log(`    - ${r.replace(/^[-*]\s*/, '')}`));
      console.log('');
    }
  },

  status(n, to) {
    onDev(); sync();
    const f = find(n); let t = read(f);
    const from = field(t, 'status'), owner = field(t, 'owner');
    if (!FLOW[from]?.includes(to)) die(`cannot move "${from}" to "${to}". Allowed: ${(FLOW[from] || []).join(', ') || 'none'}`);
    if (owner && owner !== me()) die(`backlog ${n} belongs to ${owner}. Use engineer-sync to take it over.`);
    if (GATED.has(`${from}>${to}`)) useToken(`${n}.${to}`, `/approve ${n}`);
    let merged = '';
    if (to === 'done') {
      const bad = verdictState(n, t).bad, withVerdicts = rows(verdictFile(n)).length > 0;
      if (withVerdicts && bad.length) console.error(`warning: ${bad.length} test case(s) are not VERIFIED: ${bad.map((x) => `${x.id} ${x.verdict}`).join(', ')}. The approval stands. It is your decision.`);
      try { merged = integrate(n, field(t, 'branch'), t); }
      catch (e) { fs.writeFileSync(tokenFile(`${n}.${to}`), JSON.stringify({ email: me(), ts: Date.now() })); throw e; } // keep the approval so the developer does not type it again
    }
    if (to === 'in-progress' && !owner) t = setField(t, 'owner', me());
    t = setField(setField(t, 'status', to), 'updated', today());
    fs.writeFileSync(f, t.trimEnd() + `\n- ${today()} | ${me()} | ${from} -> ${to}\n`);
    commitPush(f, `backlog ${n}: ${from} -> ${to}`);
    if (['needs-review', 'done'].includes(to)) for (const lf of [logFile(n), verdictFile(n)]) if (fs.existsSync(lf) && tryGit(['status', '--porcelain', '--', lf], ROOT)) commitPush(lf, `backlog ${n}: ${path.basename(lf)}`);
    outbox({ id: Number(n), status: to, owner: field(t, 'owner') });
    console.log(`backlog ${n}: ${from} -> ${to}`);
    if (merged) console.log(merged);
  },

  note(n, text) {
    onDev(); sync();
    const f = find(n), t = read(f), owner = field(t, 'owner');
    if (owner && owner !== me()) die(`backlog ${n} belongs to ${owner}`);
    fs.writeFileSync(f, t.trimEnd() + `\n- ${today()} | ${me()} | ${text}\n`);
    commitPush(f, `backlog ${n}: note`);
  },

  set(n, key, value) { // set a safe field: review, tracker-row. Never status or owner.
    if (!['review', 'tracker_row'].includes(key)) die('allowed keys: review, tracker_row');
    onDev(); sync();
    const f = find(n), t = read(f);
    fs.writeFileSync(f, setField(t, key, value));
    commitPush(f, `backlog ${n}: set ${key}`);
  },

  claim(n) {
    onDev(); sync();
    const f = find(n), t = read(f);
    if (field(t, 'owner') && field(t, 'owner') !== me()) die(`already owned by ${field(t, 'owner')}`);
    fs.writeFileSync(f, setField(t, 'owner', me()).trimEnd() + `\n- ${today()} | ${me()} | claimed\n`);
    commitPush(f, `backlog ${n}: claim`);
    outbox({ id: Number(n), owner: me() });
  },

  takeover(n) {
    onDev(); sync();
    const f = find(n), t = read(f), old = field(t, 'owner');
    if (old === me()) die('you already own this backlog');
    useToken(`${n}.takeover`, `/approve ${n} takeover`);
    fs.writeFileSync(f, setField(t, 'owner', me()).trimEnd() + `\n- ${today()} | ${me()} | takeover from ${old || 'nobody'}\n`);
    commitPush(f, `backlog ${n}: takeover from ${old}`);
    outbox({ id: Number(n), owner: me() });
  },

  worktree(n) {
    const f = find(n), branch = field(read(f), 'branch'), base = cfg().branches.dev;
    const dir = path.join(path.dirname(ROOT), `${path.basename(ROOT)}.worktrees`, `backlog-${n}`);
    const exists = tryGit(['rev-parse', '--verify', branch], ROOT) !== null;
    git(exists ? ['worktree', 'add', dir, branch] : ['worktree', 'add', '-b', branch, dir, base], ROOT);
    console.log(dir);
  },

  'worktree-remove'(n) {
    const dir = path.join(path.dirname(ROOT), `${path.basename(ROOT)}.worktrees`, `backlog-${n}`);
    git(['worktree', 'remove', dir], ROOT);
  },

  'audit-add'(eco, name, version, ...evidence) {
    if (!eco || !name || !version || !evidence.length) die('usage: audit-add <eco> <name> <version> <evidence...>');
    const db = fs.existsSync(AUDIT) ? JSON.parse(read(AUDIT)) : {};
    (db[eco] ||= {})[name] = { version, audited: today(), by: me(), evidence: evidence.join(' ') };
    fs.mkdirSync(path.dirname(AUDIT), { recursive: true });
    fs.writeFileSync(AUDIT, JSON.stringify(db, null, 2) + '\n');
  },

  // Show all model settings, or print one role as "<model> <effort>".
  models() { for (const [r, v] of Object.entries(models())) console.log(`${r.padEnd(9)} ${v.model} | ${v.effort}`); },
  model(role) {
    if (!ROLES.includes(role)) die(`usage: model <${ROLES.join('|')}>`);
    const v = models()[role]; console.log(`${v.model} ${v.effort}`);
  },
  'models-set'(role, model, effort) {
    if (!ROLES.includes(role) || !model || !EFFORTS.includes(effort)) die(`usage: models-set <${ROLES.join('|')}> <model> <${EFFORTS.join('|')}>`);
    needSettings(); onDev(); sync();
    const c = JSON.parse(read(CFG));
    (c.models ||= {})[role] = { model, effort };
    fs.writeFileSync(CFG, JSON.stringify(c, null, 2) + '\n');
    commitPush(CFG, `harness: ${role} model -> ${model} (${effort})`);
    console.log(`${role}: ${model} | ${effort}`);
  },

  'merge-set'(mode) {
    if (!['direct', 'pr'].includes(mode)) die('usage: merge-set <direct|pr>');
    needSettings(); onDev(); sync();
    const c = JSON.parse(read(CFG));
    c.merge = { mode };
    fs.writeFileSync(CFG, JSON.stringify(c, null, 2) + '\n');
    commitPush(CFG, `harness: merge mode -> ${mode}`);
    console.log(`merge mode: ${mode}`);
  },
  // Show config.json.
  config() { console.log(JSON.stringify(JSON.parse(read(CFG)), null, 2)); },
  // Change a choice that /init-harness made. Models and merge mode have their own commands.
  'config-set'(key, ...rest) {
    const value = rest.join(' ');
    const KEYS = ['tests.command', 'tests.coverage', 'graphify.required', 'adversary.enabled', 'exclude', 'branches.dev', 'branches.staging', 'branches.prod'];
    if (!KEYS.includes(key) || !value) die(`usage: config-set <${KEYS.join('|')}> <value>. For exclude, give a comma list.`);
    needSettings(); onDev(); sync();
    const c = JSON.parse(read(CFG));
    if (key === 'tests.command') (c.tests ||= {}).command = value;
    else if (key === 'tests.coverage') {
      const n = Number(value); if (!(n >= 0 && n <= 100)) die('coverage must be a number from 0 to 100');
      (c.tests ||= {}).coverage = n;
    } else if (key === 'graphify.required') {
      if (!['true', 'false'].includes(value)) die('value must be true or false');
      (c.graphify ||= {}).required = value === 'true';
    } else if (key === 'adversary.enabled') {
      if (!['true', 'false'].includes(value)) die('value must be true or false');
      (c.adversary ||= {}).enabled = value === 'true';
    } else if (key === 'exclude') c.exclude = value.split(',').map((x) => x.trim()).filter(Boolean);
    else {
      if (tryGit(['rev-parse', '--verify', value], ROOT) === null) die(`git branch "${value}" does not exist. Make or rename the git branch first.`);
      c.branches[key.split('.')[1]] = value;
    }
    fs.writeFileSync(CFG, JSON.stringify(c, null, 2) + '\n');
    commitPush(CFG, `harness: set ${key}`);
    console.log(`${key} = ${value}`);
  },
  'merge-mode'() { console.log(mergeMode()); },

  // Update the harness files of this project from the harness repo. Dry run unless --apply.
  // The source is a git URL or a local clone. It is saved in harness/.harness-source.
  update(...a) {
    needSettings('harness-update');
    const apply = a.includes('--apply'), si = a.indexOf('--source');
    const SRC = path.join(ROOT, 'harness', '.harness-source');
    const saved = fs.existsSync(SRC) ? read(SRC).trim() : '';
    const source = (si >= 0 ? a[si + 1] : saved) || die('no harness source is saved. The developer must give one: update --source <git-url-or-local-clone-path>');
    if (si >= 0 && saved && saved !== source) die(`the saved source is ${saved}. To change it, the developer edits harness/.harness-source by hand.`);
    if (!/^https:\/\//.test(source) && !fs.existsSync(path.join(source, 'update.mjs'))) die('the source must be an https git URL or a local clone that has update.mjs');
    onDev();
    if (apply && git(['status', '--porcelain', '--untracked-files=no'], ROOT)) die('the main checkout has uncommitted changes. Commit or stash them first.');
    let dir = source, tmp = null;
    if (/^https:\/\//.test(source)) { // fresh shallow clone, so there is no local clone to keep current
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-src-'));
      git(['clone', '--depth', '1', source, tmp]);
      dir = tmp;
    }
    try {
      const flags = [...(apply ? ['--apply'] : []), ...(tmp ? ['--no-pull'] : [])];
      execFileSync(process.execPath, [path.join(dir, 'update.mjs'), ROOT, ...flags], { stdio: 'inherit' });
    } finally { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
    if (!apply) return;
    if (!saved && /^https:\/\//.test(source)) fs.writeFileSync(SRC, source + '\n'); // a local path differs on each machine, so do not save it
    git(['add', '-A', '--', '.claude', 'harness'], ROOT);
    if (git(['status', '--porcelain', '--untracked-files=no'], ROOT)) {
      git(['commit', '-m', 'chore: update harness'], ROOT);
      if (hasRemote()) { try { git(['push'], ROOT); } catch { console.error('warning: push failed. Run engineer-sync.'); } }
      console.log('committed: chore: update harness');
    }
  },

  // Wrap the first /graphify run: the graph builder may need Glob and Grep before the graph exists.
  'graph-build'(what) {
    if (what === 'start') { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(BUILD, String(Date.now())); console.log('graph build started. Search hook is open for 30 minutes.'); }
    else if (what === 'stop') { fs.rmSync(BUILD, { force: true }); console.log('graph build stopped.'); }
    else die('usage: graph-build <start|stop>');
  },

  // Prints "ok", "stale", or "missing" for the graphify graph.
  'graph-check'() {
    const g = graphFile(process.cwd());
    if (!g) { console.log('missing: run /graphify . and then read graphify-out/GRAPH_REPORT.md'); return; }
    const commit = Number(tryGit(['log', '-1', '--format=%ct'], ROOT) || 0) * 1000;
    console.log(fs.statSync(g).mtimeMs < commit ? `stale: ${g} is older than the last commit. Run /graphify . again.` : `ok: ${g}`);
  },

  // ---- decision log (append-only) ----
  log(n, phase, decision, why, evidence, result) {
    if (!n || !phase || !decision || !why) die('usage: log <n> <phase> <decision> <why> [evidence] [result]');
    find(n);
    appendRow(logFile(n), LOG_HEAD, [new Date().toISOString(), phase, decision, why, evidence, result]);
    console.log(`logged: backlog ${n} | ${phase}`);
  },
  'log-show'(n) {
    const f = logFile(n);
    if (!fs.existsSync(f)) { console.log('no decision log for backlog ' + n); return; }
    process.stdout.write(read(f));
  },

  // ---- test verdicts: VERIFIED, NOT_VERIFIED, INCONCLUSIVE. Only VERIFIED passes. ----
  verdict(n, test, verdict, surface, ...note) {
    if (!n || !test || !VERDICTS.includes(verdict) || !surface) die(`usage: verdict <n> <test-id> <${VERDICTS.join('|')}> <surface> [note]. The surface is where the test ran (for example: real app, unit, api).`);
    const ids = testIds(read(find(n)));
    if (!ids.includes(test)) die(`"${test}" is not a test case of backlog ${n}. Test cases: ${ids.join(', ') || 'none'}`);
    appendRow(verdictFile(n), VERDICT_HEAD, [new Date().toISOString(), test, verdict, surface, note.join(' ')]);
    console.log(`${test}: ${verdict} (${surface})`);
  },
  verdicts(n) {
    const { list } = verdictState(n, read(find(n)));
    for (const x of list) console.log([x.id, x.verdict, x.surface, x.note || ''].join(' | '));
  },
  // Exit code 1 if any test case is not VERIFIED. INCONCLUSIVE and a missing verdict count as a failure.
  'verdict-check'(n) {
    const { list, bad } = verdictState(n, read(find(n)));
    if (!list.length) die(`backlog ${n} has no test cases`);
    for (const x of list) console.log([x.id, x.verdict, x.surface].join(' | '));
    if (bad.length) die(`${bad.length} of ${list.length} test cases are not VERIFIED: ${bad.map((x) => `${x.id} ${x.verdict}`).join(', ')}. Do not propose "done".`);
    console.log(`all ${list.length} test cases are VERIFIED`);
  },

  // ---- playbook for the backlog type ----
  playbook(n) {
    const t = read(find(n)), type = typeOf(t);
    if (!TYPES.includes(type)) die(`unknown type "${type}". Use: ${TYPES.join(', ')}`);
    const p = path.join(ROOT, 'harness', 'playbooks', `${type}.md`);
    if (!fs.existsSync(p)) die(`playbook file is missing: harness/playbooks/${type}.md. Run /harness-update.`);
    console.log(`# Playbook for backlog ${n} (type: ${type})\n`);
    process.stdout.write(read(p));
  },

  // ---- readiness check used by /groom and /approve ----
  lint(n) {
    const out = lintBacklog(read(find(n)));
    if (!out.length) { console.log(`backlog ${n}: ready to approve`); return; }
    out.forEach((x) => console.log('- ' + x));
    die(`backlog ${n} has ${out.length} problem(s)`);
  },

  // ---- upgrade old backlogs: add "type" and the "Decomposition check" section ----
  'upgrade-list'() {
    for (const f of files().sort()) {
      const t = read(path.join(BL, f)), miss = [];
      if (!field(t, 'type')) miss.push('type');
      if (field(t, 'status') !== 'done' && !/^## Decomposition check/m.test(t)) miss.push('decomposition');
      if (miss.length) console.log([field(t, 'id'), field(t, 'status'), field(t, 'owner') || '-', field(t, 'title'), 'missing: ' + miss.join(', ')].join(' | '));
    }
  },
  'upgrade-backlog'(n, type) {
    if (!n || !TYPES.includes(type)) die(`usage: upgrade-backlog <n> <${TYPES.join('|')}>`);
    onDev(); sync();
    const f = find(n); let t = read(f);
    const owner = field(t, 'owner'), did = [];
    if (owner && owner !== me()) die(`backlog ${n} belongs to ${owner}`);
    if (!field(t, 'type')) { t = /^type:/m.test(t) ? setField(t, 'type', type) : t.replace(/^(title:.*)$/m, `$1\ntype: ${type}`); did.push(`type ${type}`); }
    else if (field(t, 'type') !== type) die(`backlog ${n} already has type "${field(t, 'type')}". Change it by hand in the backlog if it is wrong.`);
    if (field(t, 'status') !== 'done' && !/^## Decomposition check/m.test(t)) {
      const block = '## Decomposition check\n<!-- One answer for each line. Write "n/a: <reason>" only with a reason. /groom fails an empty line. -->\n- Blocking first steps:\n- Independent workstreams:\n- Shared mutable state:\n- Smallest safe decomposition:\n\n';
      const at = t.search(/^## Threat note/m);
      const hist = t.search(/^## History/m);
      t = at >= 0 ? t.slice(0, at) + block + t.slice(at) : hist >= 0 ? t.slice(0, hist) + block + t.slice(hist) : t.trimEnd() + '\n\n' + block;
      did.push('decomposition section');
    }
    if (!did.length) { console.log(`backlog ${n}: nothing to add`); return; }
    fs.writeFileSync(f, t.trimEnd() + `\n- ${today()} | ${me()} | upgraded: ${did.join(', ')}\n`);
    commitPush(f, `backlog ${n}: upgrade (${did.join(', ')})`);
    console.log(`backlog ${n}: added ${did.join(', ')}`);
  },

  // ---- pause and resume ----
  pause(n, ...text) {
    onDev();
    const f = find(n), t = read(f), why = text.join(' ') || 'no reason given';
    if (field(t, 'owner') && field(t, 'owner') !== me()) die(`backlog ${n} belongs to ${field(t, 'owner')}`);
    if (field(t, 'status') !== 'in-progress') die('only an in-progress backlog can be paused');
    const dir = wtDir(n);
    let head = 'none';
    if (fs.existsSync(dir)) { // one wip commit. Nothing is pushed.
      if (git(['status', '--porcelain'], dir)) { git(['add', '-A'], dir); git(['commit', '-m', `wip: pause backlog ${n}`], dir); }
      head = git(['rev-parse', '--short', 'HEAD'], dir);
    }
    appendRow(logFile(n), LOG_HEAD, [new Date().toISOString(), 'pause', 'pause the run', why, `worktree head ${head}`, 'paused']);
    cmd.note(n, `paused: ${why}. Worktree head ${head}. Resume with /run-backlog ${n}.`);
  },
  'resume-info'(n) {
    const last = read(find(n)).trimEnd().split(/\r?\n/).pop() || '';
    console.log(/\| paused:/.test(last) ? `PAUSED: ${last}` : 'not paused');
  },

  'pr-preview'(n) {
    const t = read(find(n)), { title, body } = prText(n, t, field(t, 'branch'));
    console.log(`TITLE: ${title}\n\n${body}\n\n(${body.split('\n').length} lines)`);
  },

  'adversary-enabled'() { console.log(String(!!(fs.existsSync(CFG) && JSON.parse(read(CFG)).adversary?.enabled))); },

  // ---- arena: N candidate worktrees for one backlog ----
  'arena-worktree'(n, k) {
    if (!n || !k) die('usage: arena-worktree <n> <k>');
    const branch = field(read(find(n)), 'branch');
    const base = tryGit(['rev-parse', '--verify', branch], ROOT) !== null ? branch : cfg().branches.dev;
    const dir = path.join(path.dirname(ROOT), `${path.basename(ROOT)}.worktrees`, `arena-${n}-${k}`);
    git(['worktree', 'add', '-b', `arena/${n}-${k}`, dir, base], ROOT);
    console.log(dir);
  },
  'arena-clean'(n) {
    if (!n) die('usage: arena-clean <n>');
    const out = git(['worktree', 'list', '--porcelain'], ROOT).split(/\r?\n/).filter((l) => l.startsWith('worktree '));
    for (const l of out) { const d = l.slice(9); if (d.replaceAll('\\', '/').includes(`.worktrees/arena-${n}-`)) git(['worktree', 'remove', '--force', d], ROOT); }
    for (const b of (tryGit(['branch', '--list', `arena/${n}-*`, '--format=%(refname:short)'], ROOT) || '').split(/\r?\n/).filter(Boolean)) git(['branch', '-D', b], ROOT);
    console.log(`arena for backlog ${n} removed`);
  },

  // ---- hook health ----
  // Summarize hook-events.jsonl. "error" = a hook crashed. "block" = a hook did its job. Safe to paste into a harness issue.
  'hooks-report'(...a) {
    const di = a.indexOf('--days'), days = di >= 0 ? Number(a[di + 1]) || 30 : 30;
    const p = path.join(STATE, 'hook-events.jsonl');
    const all = fs.existsSync(p) ? read(p).split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
    const ev = all.filter((e) => Date.parse(e.ts) >= Date.now() - days * 864e5);
    const g = {};
    for (const e of ev) {
      const k = [e.kind, e.hook, e.rule].join('\u0001');
      const x = (g[k] ||= { kind: e.kind, hook: e.hook, rule: e.rule, n: 0, first: e.ts, last: e.ts, targets: {} });
      x.n++; x.last = e.ts; x.targets[e.target] = (x.targets[e.target] || 0) + 1;
    }
    const groups = Object.values(g).sort((x, y) => y.n - x.n);
    if (a.includes('--json')) { console.log(JSON.stringify(groups, null, 2)); return; }
    const vf = path.join(ROOT, 'harness', '.harness-version');
    const doc = path.join(STATE, 'doctor.json');
    const fmt = (x) => {
      const top = Object.entries(x.targets).sort((u, v) => v[1] - u[1])[0] || ['', 0];
      return `- ${x.n}x \`${x.hook}\` ${x.rule}\n  first ${x.first.slice(0, 10)}, last ${x.last.slice(0, 10)}. Most common input: \`${top[0] || '(none)'}\`${top[1] > 2 ? ` (repeated ${top[1]}x: the agent retried it, or the rule is too strict)` : ''}`;
    };
    const errs = groups.filter((x) => x.kind === 'error' || x.kind === 'doctor-fail'), blocks = groups.filter((x) => x.kind === 'block');
    console.log([
      '## Harness hook report',
      `harness ${fs.existsSync(vf) ? read(vf).trim() : 'unknown'} | node ${process.version} | ${process.platform} | git ${(tryGit(['--version']) || '').replace('git version ', '')} | last ${days} days | ${ev.length} events`,
      '',
      '### Hook failures (a hook crashed or a self-test failed)',
      errs.length ? errs.map(fmt).join('\n') : '- none',
      '',
      '### Blocks by rule (the hook worked. Check the repeated ones for false positives)',
      blocks.length ? blocks.map(fmt).join('\n') : '- none',
      '',
      fs.existsSync(doc) ? `### Last doctor run\n${read(doc).trim()}` : '### Last doctor run\n- never run. Run: node harness/bin/harness.mjs doctor',
      '',
      'Paths, emails, and long tokens are redacted. Prompt text is never stored.',
    ].join('\n'));
  },

  // Self-test: are the hooks registered, can they run, and do they block what they must block?
  doctor() {
    const self = path.join(ROOT, 'harness', 'bin', 'harness.mjs');
    const checks = [];
    const add = (name, fn) => { let r; try { r = fn(); } catch (e) { r = clip(e.message, 160); } checks.push({ name, ok: r === true, why: r === true ? '' : String(r) }); };
    add('node 18 or newer', () => Number(process.versions.node.split('.')[0]) >= 18 || `node ${process.version}`);
    add('git runs', () => !!tryGit(['--version']) || 'git not found');
    add('config.json parses', () => { cfg(); return true; });
    add('state folder is writable', () => { fs.mkdirSync(STATE, { recursive: true }); const t = path.join(STATE, '.w'); fs.writeFileSync(t, '1'); fs.rmSync(t); return true; });
    add('hooks are registered in .claude/settings.json', () => {
      const h = JSON.stringify(JSON.parse(read(path.join(ROOT, '.claude', 'settings.json'))).hooks || {});
      const miss = ['hook-prompt', 'hook-bash', 'hook-search', 'hook-edit'].filter((x) => !h.includes(x));
      return miss.length ? `not registered: ${miss.join(', ')}. Run /harness-update.` : true;
    });
    const run = (hook, input) => {
      try { execFileSync(process.execPath, [self, hook], { cwd: ROOT, input: JSON.stringify(input), stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, HARNESS_NO_LOG: '1' } }); return 0; }
      catch (e) { return e.status ?? -1; }
    };
    const expect = (name, hook, input, ok) => add(name, () => { const c = run(hook, input); return ok.includes(c) || `exit code ${c}, expected ${ok.join(' or ')}`; });
    expect('hook-bash blocks a force push', 'hook-bash', { tool_name: 'Bash', tool_input: { command: 'git push --force' } }, [2]);
    expect('hook-bash allows git status', 'hook-bash', { tool_name: 'Bash', tool_input: { command: 'git status' } }, [0]);
    expect('hook-edit blocks a write outside the project', 'hook-edit', { cwd: ROOT, tool_name: 'Write', tool_input: { file_path: path.join(path.parse(ROOT).root, 'outside-harness-test.txt') } }, [2]);
    expect('hook-search runs (allow or block, never crash)', 'hook-search', { cwd: ROOT, tool_name: 'Grep', tool_input: { pattern: 'x' } }, [0, 2]);
    expect('hook-prompt ignores a normal prompt', 'hook-prompt', { prompt: 'hello' }, [0]);
    if (process.platform === 'win32') console.log('note: hooks use $CLAUDE_PROJECT_DIR. On Windows, Claude Code needs Git Bash for this. If hooks fail with "not found" or path errors, check that first.');
    HOOK = 'doctor';
    for (const c of checks) { console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.ok ? '' : ' - ' + c.why}`); if (!c.ok) logHook('doctor-fail', `${c.name}: ${c.why}`); }
    const failed = checks.filter((c) => !c.ok);
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(path.join(STATE, 'doctor.json'), `${new Date().toISOString().slice(0, 10)}: ${checks.length - failed.length}/${checks.length} checks passed${failed.length ? '. Failed: ' + failed.map((c) => c.name).join('; ') : ''}\n`);
    if (failed.length) process.exit(1);
  },

  outbox() { const p = path.join(STATE, 'outbox.jsonl'); if (fs.existsSync(p)) process.stdout.write(read(p)); },
  'outbox-clear'() { fs.rmSync(path.join(STATE, 'outbox.jsonl'), { force: true }); },

  // Copy one branch to another and remove the harness files. Content copy, so there are no merge conflicts.
  promote(from, to, flag) {
    const c = cfg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promote-'));
    const exists = tryGit(['rev-parse', '--verify', to], ROOT) !== null;
    git(exists ? ['worktree', 'add', dir, to] : ['worktree', 'add', '--orphan', '-b', to, dir], ROOT);
    try {
      git(['rm', '-rfq', '--ignore-unmatch', '.'], dir);
      git(['checkout', from, '--', '.'], dir);
      for (const x of c.exclude) git(['rm', '-rfq', '--cached', '--ignore-unmatch', '--', x], dir);
      const dirty = git(['status', '--porcelain'], dir);
      if (dirty) git(['commit', '-qm', `promote ${from} -> ${to}`], dir);
      if (flag === '--push') git(['push', '-u', 'origin', to], dir);
      console.log(dirty ? `promoted ${from} -> ${to}` : `${to} is already current`);
    } finally { git(['worktree', 'remove', '--force', dir], ROOT); }
  },

  release(version, flag) {
    const c = cfg();
    if (!/^\d+\.\d+\.\d+$/.test(version || '')) die('version must follow SemVer: MAJOR.MINOR.PATCH');
    if (tryGit(['rev-parse', '--verify', `v${version}`], ROOT)) die(`tag v${version} exists`);
    useToken(`release.${version}`, `/approve release ${version}`);
    const rb = `release/${version}`;
    git(['branch', rb, c.branches.staging], ROOT);
    cmd.promote(rb, c.branches.prod, flag);
    git(['tag', '-a', `v${version}`, c.branches.prod, '-m', `Release ${version}`], ROOT);
    if (flag === '--push') git(['push', 'origin', rb, `v${version}`], ROOT);
  },
};

// ---- hooks ---------------------------------------------------------------
const stdin = () => { try { INPUT = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { INPUT = {}; } return INPUT; };

const BASH_RULES = [
  [/\bgit\s+push\b[^\n]*(--force|--force-with-lease|\s-f\b)/, 'Force push is not allowed.'],
  [/\bgit\s+push\b[^\n]*\b(main|master|staging)\b/, 'Use "harness.mjs promote" or "release" to change main, master, or staging.'],
  [/\bgit\s+(reset\s+--hard|clean\s+-\w*f|branch\s+-D)\b/, 'This git command can destroy work.'],
  [/\brm\s+(-\w+\s+)+(\/|~|\*|\.\.?|\$HOME)(\s|\/?$)/, 'This rm command can delete too much.'],
  [/(curl|wget|iwr|Invoke-WebRequest)[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh|python\d?|node|iex)\b/, 'Do not pipe downloads into a shell.'],
  [/\b(npm|yarn|pnpm)\s+publish\b|\btwine\s+upload\b|\bcargo\s+publish\b|\bdocker\s+push\b/, 'Publishing is for the developer only.'],
  [/(^|[\s\/'"\\])\.env(\.(?!example)[\w.]*)?(\s|$|['"])|id_rsa|\.pem\b|\.aws[\/\\]credentials|\.ssh[\/\\]/, 'Secret files are off limits.'],
  [/harness[\/\\]\.state|\.state[\/\\]approvals/, 'Approval files are for the developer only.'],
];
const PKG = [
  ['npm', /\b(?:npm|pnpm|yarn|bun)\s+(?:install|i|add)\s+([^\n;&|]+)/],
  ['pip', /\b(?:pip3?|uv\s+pip)\s+install\s+([^\n;&|]+)/],
  ['pip', /\buv\s+add\s+([^\n;&|]+)/],
  ['cargo', /\bcargo\s+add\s+([^\n;&|]+)/],
  ['go', /\bgo\s+get\s+([^\n;&|]+)/],
  ['composer', /\bcomposer\s+require\s+([^\n;&|]+)/],
  ['nuget', /\bdotnet\s+add\s+(?:\S+\s+)?package\s+(\S+)/],
];

cmd['hook-bash'] = () => {
  const c = stdin().tool_input?.command || '';
  for (const [re, why] of BASH_RULES) if (re.test(c)) deny(why);
  // Guard files may only be touched through the harness script itself.
  if (/harness[\/\\]logs/.test(c)) deny('Decision logs are append-only. Write with "harness.mjs log". Read with "harness.mjs log-show <n>".');
  if (/harness[\/\\]bin|\.claude[\/\\]settings|harness[\/\\]audit/.test(c.replaceAll('harness/bin/harness.mjs', ''))) deny('Guard files are read only.');
  const db = fs.existsSync(AUDIT) ? JSON.parse(read(AUDIT)) : {};
  for (const [eco, re] of PKG) {
    const m = c.match(re); if (!m) continue;
    const names = m[1].split(/\s+/).filter((a) => a && !a.startsWith('-') && !/\.txt$/.test(a))
      .map((a) => a.replace(/^(@?[^@=<>~^]+).*$/, '$1'));
    for (const name of names) if (!db[eco]?.[name]) deny(`Package "${name}" (${eco}) is not audited. Audit it, then run: node harness/bin/harness.mjs audit-add ${eco} ${name} <version> <evidence>`);
  }
};

// Search tools (Glob, Grep) need the graphify graph. Set "graphify": { "required": false } in config.json to turn this off.
cmd['hook-search'] = () => {
  if (!fs.existsSync(CFG) || JSON.parse(read(CFG)).graphify?.required === false) return;
  if (fs.existsSync(BUILD) && Date.now() - Number(read(BUILD)) < 30 * 60e3) return;
  if (!graphFile(stdin().cwd)) deny('Graphify is required. There is no graph. Run "node harness/bin/harness.mjs graph-build start", then /graphify ., then "graph-build stop". Read graphify-out/GRAPH_REPORT.md. Then search.');
};

cmd['hook-edit'] = () => {
  const i = stdin(), ti = i.tool_input || {};
  const target = ti.file_path || ti.notebook_path; if (!target) return;
  const abs = path.resolve(i.cwd || process.cwd(), target);
  const inside = (base) => { const r = path.relative(base, abs); return !r.startsWith('..') && !path.isAbsolute(r); };
  if (!inside(i.cwd || process.cwd()) && !inside(os.tmpdir())) deny('Write only inside the working directory.');
  const rel = abs.replaceAll('\\', '/');
  if (/\/\.git\//.test(rel) || /\/\.env(\.(?!example)[\w.]*)?$/.test(rel) || /\.pem$|id_rsa/.test(rel)) deny('This file is off limits.');
  if (/\/harness\/logs\//.test(rel)) deny('Decision logs are append-only. Write with "harness.mjs log".');
  if (/\/harness\/(\.state|bin|audit)\//.test(rel) || /\/\.claude\/settings/.test(rel)) deny('Guard files are read only.');
  if (/\/harness\/backlog\//.test(rel)) {
    if (git(['rev-parse', '--git-dir'], i.cwd) !== git(['rev-parse', '--git-common-dir'], i.cwd)) deny('Backlog files change only in the main checkout.');
    const texts = [ti.old_string, ti.new_string, ...(ti.edits || []).flatMap((e) => [e.old_string, e.new_string])].filter(Boolean);
    if (texts.some((s) => /^(status|owner):/m.test(s))) deny('Use "harness.mjs status/claim/takeover" to change status or owner.');
    if (ti.content != null && fs.existsSync(abs)) {
      const old = read(abs);
      for (const k of ['status', 'owner']) if (field(old, k) !== field(ti.content, k)) deny(`Do not change "${k}" by hand.`);
    }
  }
};

cmd['hook-prompt'] = () => {
  const p = stdin().prompt || '';
  const slash = ['harness-settings', 'harness-update'].find((c) => new RegExp('^\\s*\\/(?:\\w+:)?' + c + '\\b', 'm').test(p));
  if (slash) {
    fs.mkdirSync(path.join(STATE, 'approvals'), { recursive: true });
    fs.writeFileSync(tokenFile(slash), JSON.stringify({ email: me(), ts: Date.now() }));
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: `The developer opened /${slash}. Its commands work for 1 hour.` } }));
    return;
  }
  // /approve <n> [<n> ...] [takeover]  or  /approve release <x.y.z>. Numbers may be split by spaces or commas.
  const m = p.match(/^\s*\/(?:\w+:)?approve[ \t]+(release[ \t]+(\d+\.\d+\.\d+)|(\d+(?:[ \t,]+\d+)*)([ \t]+takeover)?)[ \t]*\r?$/m);
  if (!m) return;
  const keys = [], notes = [];
  if (m[2]) keys.push(`release.${m[2]}`);
  else for (const n of [...new Set(m[3].split(/[ \t,]+/).map(Number))]) {
    const f = files().find((x) => parseInt(x, 10) === n);
    const st = f && field(read(path.join(BL, f)), 'status');
    const key = m[4] ? `${n}.takeover` : st === 'draft' ? `${n}.ready` : st === 'needs-review' ? `${n}.done` : null;
    if (key) keys.push(key); else notes.push(`Backlog ${n} is not in "draft" or "needs-review". No approval is recorded for it.`);
  }
  if (keys.length) fs.mkdirSync(path.join(STATE, 'approvals'), { recursive: true });
  for (const key of keys) fs.writeFileSync(tokenFile(key), JSON.stringify({ email: me(), ts: Date.now() }));
  if (keys.length) notes.unshift(`The developer approved: ${keys.map((k) => `"${k}"`).join(', ')}. Run the matching harness command for each one now.`);
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: notes.join(' ') } }));
};

const [name, ...args] = process.argv.slice(2);
if (name && name.startsWith('hook-')) HOOK = name;
if (!cmd[name]) die(`unknown command "${name}". Commands: ${Object.keys(cmd).join(', ')}`);
try { cmd[name](...args); } catch (e) {
  if (name.startsWith('hook-')) { logHook('error', e.message); console.error('BLOCKED by harness: hook error: ' + e.message); process.exit(2); } // fail closed
  die(e.stderr?.toString().trim() || e.message);
}
