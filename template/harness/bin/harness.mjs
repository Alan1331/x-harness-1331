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
const deny = (m) => { console.error('BLOCKED by harness: ' + m); process.exit(2); };

const ROOT = path.dirname(path.resolve(git(['rev-parse', '--path-format=absolute', '--git-common-dir'])));
const BL = path.join(ROOT, 'harness', 'backlog');
const STATE = path.join(ROOT, 'harness', '.state');
const AUDIT = path.join(ROOT, 'harness', 'audit', 'packages.json');
const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'harness', 'config.json'), 'utf8'));
const me = () => git(['config', 'user.email']);
const today = () => new Date().toISOString().slice(0, 10);
const read = (p) => fs.readFileSync(p, 'utf8');

// ---- model settings and graphify -----------------------------------------
const CFG = path.join(ROOT, 'harness', 'config.json');
const ROLES = ['planner', 'executor', 'tester', 'reviewer'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL_DEFAULTS = {
  planner: { model: 'claude-opus-5-5', effort: 'medium' },
  executor: { model: 'claude-sonnet-5-5', effort: 'high' },
  tester: { model: 'claude-sonnet-5-5', effort: 'high' },
  reviewer: { model: 'claude-opus-5-5', effort: 'medium' },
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
const integrate = (n, branch, title) => {
  const dev = cfg().branches.dev;
  if (!branch || tryGit(['rev-parse', '--verify', branch], ROOT) === null) fail(`branch "${branch}" not found. Nothing to merge.`);
  if (mergeMode() === 'pr') {
    if (!hasRemote()) return 'warning: no remote. PR not created.';
    try {
      git(['push', '-u', 'origin', branch], ROOT);
      const url = execFileSync('gh', ['pr', 'create', '--base', dev, '--head', branch, '--title', `backlog ${n}: ${title}`, '--body', `Approved by ${me()} with /approve ${n}.`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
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
const cmd = {
  next() { console.log(Math.max(0, ...files().map((f) => parseInt(f, 10)), remoteMax()) + 1); },

  new(title) {
    if (!title) die('usage: new "<title>"');
    onDev(); sync();
    const n = Math.max(0, ...files().map((f) => parseInt(f, 10)), remoteMax()) + 1;
    const slug = slugify(title);
    const t = read(path.join(BL, 'TEMPLATE.md'))
      .replaceAll('{{id}}', n).replaceAll('{{title}}', title).replaceAll('{{owner}}', me())
      .replaceAll('{{date}}', today()).replaceAll('{{branch}}', `backlog/${n}-${slug}`);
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
      console.log(`  branch: ${field(t, 'branch')} | created: ${field(t, 'created')} | updated: ${field(t, 'updated')}`);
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
      try { merged = integrate(n, field(t, 'branch'), field(t, 'title')); }
      catch (e) { fs.writeFileSync(tokenFile(`${n}.${to}`), JSON.stringify({ email: me(), ts: Date.now() })); throw e; } // keep the approval so the developer does not type it again
    }
    if (to === 'in-progress' && !owner) t = setField(t, 'owner', me());
    t = setField(setField(t, 'status', to), 'updated', today());
    fs.writeFileSync(f, t.trimEnd() + `\n- ${today()} | ${me()} | ${from} -> ${to}\n`);
    commitPush(f, `backlog ${n}: ${from} -> ${to}`);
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
    const KEYS = ['tests.command', 'tests.coverage', 'graphify.required', 'exclude', 'branches.dev', 'branches.staging', 'branches.prod'];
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
const stdin = () => { try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; } };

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
if (!cmd[name]) die(`unknown command "${name}". Commands: ${Object.keys(cmd).join(', ')}`);
try { cmd[name](...args); } catch (e) {
  if (name.startsWith('hook-')) deny('hook error: ' + e.message); // fail closed
  die(e.stderr?.toString().trim() || e.message);
}
