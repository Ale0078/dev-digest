#!/usr/bin/env node
// Deterministic linter for SPEC-NN feature specs (format: ../references/template.md, rules: ../references/ears.md).
// Usage: node lint-spec.mjs <spec.md> [--root <repo root>]
// Exit codes: 0 = no errors (warnings allowed), 1 = errors, 2 = usage or I/O error.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

export const SECTIONS = [
  'Problem and user',
  'Goals / Non-goals',
  'Glossary',
  'User stories',
  'Acceptance criteria (EARS)',
  'Edge cases',
  'Non-functional requirements',
  'Interfaces',
  'Inputs and provenance',
  'Untrusted inputs',
  'Traceability',
  'Decisions',
  'Open questions',
];
export const SPEC_DIRS = ['specs', 'server/specs', 'client/specs', 'reviewer-core/specs', 'mcp/specs'];
const HEADER_FIELDS = ['Spec ID', 'Status', 'Supersedes', 'Modules', 'Milestone', 'Related', 'Approved'];
const STATUSES = ['draft', 'approved', 'implemented'];
const PATTERNS = ['ubiquitous', 'event', 'state', 'unwanted', 'optional'];
const NFR_CATEGORIES = [
  'performance', 'cost', 'security', 'privacy', 'accessibility', 'i18n',
  'reliability', 'observability', 'compatibility', 'maintainability',
];
const VERIFY_METHODS = { test: ['unit', 'integration', 'e2e'], demonstration: ['manual'], inspection: ['review'], analysis: ['measurement'] };
const SYSTEM_PART = /\b(the client|the server|the review engine|the MCP server|DevDigest) shall\b/i;
// INCOSE R7/R8/R34-derived vague terms and escape clauses (warnings) and modal/open-ended words (errors).
const VAGUE = [
  'some', 'any', 'several', 'many', 'a few', 'a lot of', 'almost', 'nearly', 'about', 'approximately',
  'sufficient', 'adequate', 'user-friendly', 'easy', 'fast', 'quickly', 'efficient', 'robust', 'intuitive',
  'seamless', 'appropriate', 'properly', 'correctly', 'as needed', 'where possible', 'if possible',
  'as far as possible', 'as much as possible', 'if necessary', 'as appropriate', 'as required',
  'to the extent necessary',
];
const FORBIDDEN = ['should', 'may', 'might', 'could', 'would', 'TBD', 'etc.', 'and so on', 'and/or'];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (w) => new RegExp(`(^|[^\\w-])${escapeRe(w)}(?=$|[^\\w-])`, 'i');

export function lintSpec(text, { file = 'SPEC.md', root = null } = {}) {
  const out = [];
  const err = (where, msg) => out.push({ level: 'error', where, msg });
  const warn = (where, msg) => out.push({ level: 'warn', where, msg });
  const lines = text.split(/\r?\n/);

  // Header
  if (!/^# Spec: \S/.test(lines[0] ?? '')) err('header', 'first line must be "# Spec: <feature name>"');
  const header = {};
  for (const field of HEADER_FIELDS) {
    const line = lines.find((l) => l.startsWith(`${field}:`));
    if (!line) err('header', `missing "${field}:" line`);
    else header[field] = line.slice(field.length + 1).trim();
  }
  const specId = header['Spec ID'];
  if (specId !== undefined && !/^SPEC-\d{2,3}$/.test(specId)) err('header', `Spec ID "${specId}" must match SPEC-NN`);
  if (header.Status !== undefined && !STATUSES.includes(header.Status)) {
    err('header', `Status "${header.Status}" must be one of ${STATUSES.join(' | ')}`);
  }
  if (header.Status && header.Status !== 'draft' && /^—?$/.test(header.Approved ?? '')) {
    err('header', `Status is ${header.Status} but "Approved:" is empty`);
  }
  const name = basename(file);
  const nameMatch = /^(SPEC-\d{2,3})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.exec(name);
  if (!nameMatch) err('file', `file name "${name}" must be SPEC-NN-<kebab-slug>.md`);
  else if (specId && nameMatch[1] !== specId) err('file', `file name ID ${nameMatch[1]} differs from Spec ID ${specId}`);

  // Sections
  const headings = [];
  lines.forEach((l, i) => { if (/^## /.test(l)) headings.push({ title: l.slice(3).trim(), line: i }); });
  const titles = headings.map((h) => h.title);
  for (const s of SECTIONS) if (!titles.includes(s)) err('sections', `missing section "## ${s}"`);
  for (const t of titles) if (!SECTIONS.includes(t)) err('sections', `unknown section "## ${t}"`);
  const known = titles.filter((t) => SECTIONS.includes(t));
  const expectedOrder = SECTIONS.filter((s) => known.includes(s));
  if (known.join('|') !== expectedOrder.join('|')) err('sections', `sections out of order; expected: ${expectedOrder.join(' → ')}`);
  const body = (title) => {
    const i = headings.findIndex((h) => h.title === title);
    if (i < 0) return [];
    const end = i + 1 < headings.length ? headings[i + 1].line : lines.length;
    return lines.slice(headings[i].line + 1, end);
  };
  const isNone = (ls) => ls.some((l) => /^None\.?$/.test(l.trim()));
  const items = (ls, idRe) => {
    // Bullet items with their continuation lines.
    const res = [];
    for (const l of ls) {
      const m = new RegExp(`^- (${idRe.source})\\b(.*)$`).exec(l);
      if (m) res.push({ id: m[1], rest: m[2].trim(), cont: [] });
      else if (res.length && /^\s+\S/.test(l)) res[res.length - 1].cont.push(l.trim());
    }
    return res;
  };
  const dupes = (list, where) => {
    const seen = new Set();
    for (const { id } of list) { if (seen.has(id)) err(where, `duplicate ID ${id}`); seen.add(id); }
  };
  const checkWords = (where, txt) => {
    for (const w of FORBIDDEN) if (wordRe(w).test(txt)) err(where, `forbidden word "${w}"`);
    for (const w of VAGUE) if (wordRe(w).test(txt)) warn(where, `vague term "${w}"`);
  };
  const checkVerify = (where, cont) => {
    const v = cont.find((c) => c.startsWith('Verify:'));
    if (!v) return err(where, 'missing "Verify: <method> · <level> — <observable>" line');
    const m = /^Verify:\s*(\w+)\s*·\s*(\w+)\s*—\s*\S/.exec(v);
    if (!m) return err(where, `Verify line "${v}" must be "Verify: <method> · <level> — <observable>"`);
    const [, method, level] = m;
    if (!VERIFY_METHODS[method]) return err(where, `verify method "${method}" must be one of ${Object.keys(VERIFY_METHODS).join(', ')}`);
    if (!VERIFY_METHODS[method].includes(level)) err(where, `level "${level}" does not fit method "${method}" (${VERIFY_METHODS[method].join(', ')})`);
  };

  // User stories
  const stories = items(body('User stories'), /US\d+/);
  dupes(stories, 'User stories');
  for (const s of stories) {
    if (!/^As an? .+, I want .+, so that .+/.test(s.rest)) err(s.id, 'must read "As a <role>, I want <capability>, so that <benefit>."');
  }
  if (!stories.length) err('User stories', 'no user stories (US1 …)');

  // NFRs
  const nfrs = items(body('Non-functional requirements'), /NFR-\d+/);
  dupes(nfrs, 'Non-functional requirements');
  for (const n of nfrs) {
    const m = /^\[([a-z0-9]+)\]\s+(.+)$/.exec(n.rest);
    if (!m) { err(n.id, 'must start with "[<category>]"'); continue; }
    if (!NFR_CATEGORIES.includes(m[1])) err(n.id, `category "${m[1]}" must be one of ${NFR_CATEGORIES.join(', ')}`);
    if ((m[2].match(/\bshall\b/g) ?? []).length !== 1) err(n.id, 'must contain exactly one "shall"');
    checkWords(n.id, m[2]);
    checkVerify(n.id, n.cont);
  }
  const storyIds = new Set(stories.map((s) => s.id));
  const nfrIds = new Set(nfrs.map((n) => n.id));

  // Acceptance criteria
  const acs = items(body('Acceptance criteria (EARS)'), /AC-\d+/);
  dupes(acs, 'Acceptance criteria');
  if (!acs.length) err('Acceptance criteria', 'no acceptance criteria (AC-1 …)');
  const traced = new Map(); // source id -> Set(AC ids)
  const live = new Set();
  for (const ac of acs) {
    const m = /^\[([a-z+]+)\]\s*(?:\(([^)]*)\)\s*)?(.*)$/.exec(ac.rest);
    if (!m) { err(ac.id, 'must be "- AC-n [pattern] (US#) <EARS sentence>"'); continue; }
    const [, tagStr, traceStr, sentence] = m;
    if (tagStr === 'withdrawn') continue;
    live.add(ac.id);
    const tags = tagStr.split('+');
    for (const t of tags) if (!PATTERNS.includes(t)) err(ac.id, `unknown pattern tag "${t}"`);
    const has = {
      optional: /\bWHERE\b/.test(sentence), state: /\bWHILE\b/.test(sentence),
      event: /\bWHEN\b/.test(sentence), unwanted: /\bIF\b/.test(sentence),
    };
    if (has.unwanted && !/\bTHEN\b/.test(sentence)) err(ac.id, '[unwanted] needs "IF … , THEN the … shall …"');
    for (const k of ['optional', 'state', 'event', 'unwanted']) {
      if (tags.includes(k) && !has[k]) err(ac.id, `tag [${k}] but no ${{ optional: 'WHERE', state: 'WHILE', event: 'WHEN', unwanted: 'IF … THEN' }[k]} keyword`);
      if (!tags.includes(k) && has[k]) err(ac.id, `uses the ${k} keyword but is not tagged [${k}]`);
    }
    if (tags.includes('ubiquitous') && tags.length > 1) err(ac.id, '[ubiquitous] cannot be combined with other patterns');
    if (has.event && has.unwanted) err(ac.id, 'at most one trigger: WHEN or IF, not both');
    const pos = ['WHERE', 'WHILE', 'WHEN', 'IF'].map((k) => sentence.search(new RegExp(`\\b${k}\\b`)));
    const present = pos.filter((p) => p >= 0);
    if (present.join() !== [...present].sort((a, b) => a - b).join()) err(ac.id, 'clause order must be WHERE → WHILE → WHEN/IF');
    if ((sentence.match(/\bshall\b/g) ?? []).length !== 1) err(ac.id, 'must contain exactly one "shall" (one response per criterion)');
    if (!SYSTEM_PART.test(sentence)) err(ac.id, 'must name the system part: the client | the server | the review engine | the MCP server | DevDigest');
    checkWords(ac.id, sentence);
    checkVerify(ac.id, ac.cont);
    const trace = (traceStr ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!trace.length) err(ac.id, 'missing trace "(US#)" or "(NFR-#)"');
    for (const t of trace) {
      if (!storyIds.has(t) && !nfrIds.has(t)) err(ac.id, `traces to unknown ${t}`);
      if (!traced.has(t)) traced.set(t, new Set());
      traced.get(t).add(ac.id);
    }
  }
  for (const id of storyIds) if (!traced.has(id)) err(id, 'no acceptance criterion traces to this user story');

  // Open questions
  const oqs = items(body('Open questions'), /OQ-\d+/);
  dupes(oqs, 'Open questions');
  for (const q of oqs) if (!/— status: (open|assumed: \S.*)$/.test(q.rest)) err(q.id, 'must end with "— status: open" or "— status: assumed: <default>"');
  const oqIds = new Set(oqs.map((q) => q.id));

  // Edge cases
  const ecs = items(body('Edge cases'), /EC-\d+/);
  dupes(ecs, 'Edge cases');
  for (const ec of ecs) {
    const m = /→\s*(.+)$/.exec(ec.rest);
    if (!m) { err(ec.id, 'must map "→ AC-n | non-goal | OQ-n"'); continue; }
    for (const target of m[1].split(',').map((s) => s.trim())) {
      if (target === 'non-goal') continue;
      if (/^AC-\d+$/.test(target)) { if (!live.has(target)) err(ec.id, `maps to unknown or withdrawn ${target}`); continue; }
      if (/^OQ-\d+$/.test(target)) { if (!oqIds.has(target)) err(ec.id, `maps to unknown ${target}`); continue; }
      err(ec.id, `mapping "${target}" must be AC-n, non-goal, or OQ-n`);
    }
  }

  // Traceability
  const rows = body('Traceability')
    .filter((l) => /^\|\s*(US\d+|NFR-\d+)\s*\|/.test(l))
    .map((l) => l.split('|').map((c) => c.trim()));
  const rowById = new Map(rows.map((r) => [r[1], r]));
  for (const id of [...storyIds, ...nfrIds]) if (!rowById.has(id)) err('Traceability', `no row for ${id}`);
  for (const [id, acSet] of traced) {
    const row = rowById.get(id);
    if (!row) continue;
    const listed = new Set((row[2] ?? '').split(',').map((s) => s.trim()));
    for (const ac of acSet) if (!listed.has(ac)) err('Traceability', `row ${id} does not list ${ac}`);
  }
  for (const r of rows) {
    for (const ac of (r[2] ?? '').split(',').map((s) => s.trim()).filter((s) => /^AC-\d+$/.test(s))) {
      if (!live.has(ac)) err('Traceability', `row ${r[1]} lists unknown or withdrawn ${ac}`);
    }
  }

  // Untrusted inputs: every untrusted row of Inputs and provenance should be named in Untrusted inputs.
  const untrustedText = body('Untrusted inputs').join('\n').toLowerCase();
  const inputRows = body('Inputs and provenance')
    .filter((l) => /^\|/.test(l) && !/^\|\s*-+/.test(l) && !/^\|\s*Input\s*\|/i.test(l))
    .map((l) => l.split('|').map((c) => c.trim()));
  for (const r of inputRows) {
    if (/^untrusted\b/i.test(r[4] ?? '') && !untrustedText.includes((r[1] ?? '').toLowerCase())) {
      err('Untrusted inputs', `untrusted input "${r[1]}" has no handling bullet`);
    }
  }

  // Sections that must not be empty
  for (const s of ['Problem and user', 'Goals / Non-goals', 'Decisions', 'Glossary', 'Interfaces', 'Untrusted inputs']) {
    if (body(s).every((l) => !l.trim())) err(s, 'section is empty; write "None" if nothing applies');
  }
  if (!isNone(body('Edge cases')) && !ecs.length) warn('Edge cases', 'no EC-n items and no "None"');

  // Global ID uniqueness
  if (root && specId) {
    for (const dir of SPEC_DIRS) {
      const abs = join(root, dir);
      if (!existsSync(abs)) continue;
      for (const f of readdirSync(abs)) {
        if (!/^SPEC-\d{2,3}-.*\.md$/.test(f)) continue;
        const other = join(abs, f);
        if (resolve(other) === resolve(file)) continue;
        const otherId = /^Spec ID:\s*(SPEC-\d{2,3})\s*$/m.exec(readFileSync(other, 'utf8'))?.[1] ?? f.slice(0, f.indexOf('-', 5));
        if (otherId === specId) err('header', `Spec ID ${specId} is also used by ${relative(root, other)}`);
      }
    }
    const sup = /SPEC-\d{2,3}/.exec(header.Supersedes ?? '')?.[0];
    if (sup && !SPEC_DIRS.some((d) => existsSync(join(root, d)) && readdirSync(join(root, d)).some((f) => f.startsWith(`${sup}-`)))) {
      warn('header', `Supersedes ${sup}, but no such spec file was found`);
    }
  }
  return out;
}

function main(argv) {
  const args = argv.slice(2);
  const rootIdx = args.indexOf('--root');
  const root = rootIdx >= 0 ? resolve(args[rootIdx + 1] ?? '.') : process.cwd();
  const files = args.filter((_, i) => rootIdx < 0 || (i !== rootIdx && i !== rootIdx + 1));
  if (files.length !== 1) {
    process.stderr.write('usage: node lint-spec.mjs <SPEC-NN-slug.md> [--root <repo root>]\n');
    return 2;
  }
  let text;
  try { text = readFileSync(files[0], 'utf8'); } catch (e) { process.stderr.write(`cannot read ${files[0]}: ${e.message}\n`); return 2; }
  const results = lintSpec(text, { file: resolve(files[0]), root });
  const errors = results.filter((r) => r.level === 'error');
  process.stdout.write(`lint-spec: ${files[0]}\n`);
  for (const r of results) process.stdout.write(`${r.level === 'error' ? 'ERROR' : 'WARN '}  ${r.where}: ${r.msg}\n`);
  process.stdout.write(`${errors.length} error(s), ${results.length - errors.length} warning(s)\n`);
  return errors.length ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main(process.argv);
