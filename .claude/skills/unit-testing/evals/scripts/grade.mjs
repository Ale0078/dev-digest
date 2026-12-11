#!/usr/bin/env node
// Local runner for the deterministic graders of one eval run.
//
//   node grade.mjs --case <evals/<case>> --test <generated *.test.ts> \
//                  [--transcript <run transcript .jsonl>] [--repo <dev-digest root>] [--out <grading.json>]
//
// - regex graders: applied to the file named in `target: { source: file, path }` (resolved as --test),
//   with the same JavaScript RegExp semantics `claude plugin eval` uses (match: not_contains | count:N).
// - tool_used graders: counted over tool_use blocks in --transcript (skipped as "unverifiable" without one).
// - the `tests-pass` llm grader is replaced by a real vitest re-run when --repo is given: the case's fixture and
//   the test file are copied into server/test/eval-sandbox/<tmp>/, run, and the folder is removed.
// - every other llm grader is left as { passed: null, kind: "llm" } for an LLM judge to fill in.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
if (!args.case || !args.test) {
  console.error('usage: grade.mjs --case <dir> --test <file> [--transcript f] [--repo dir] [--out f]');
  process.exit(2);
}

function parseScalar(v) {
  v = v.trim();
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('"') && v.endsWith('"')) return JSON.parse(v);
  if (v.startsWith('{') && v.endsWith('}')) {
    return Object.fromEntries(
      v.slice(1, -1).split(',').map((kv) => {
        const i = kv.indexOf(':');
        return [kv.slice(0, i).trim(), parseScalar(kv.slice(i + 1))];
      }),
    );
  }
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function parseGrader(file) {
  const src = readFileSync(file, 'utf8');
  const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`no frontmatter: ${file}`);
  const fm = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) fm[line.slice(0, i).trim()] = parseScalar(line.slice(i + 1));
  }
  return { name: path.basename(file, '.md'), ...fm, body: m[2].trim() };
}

function runRegex(g, text) {
  const re = new RegExp(g.pattern, (g.flags ?? '') + 'g');
  const hits = [...text.matchAll(re)];
  const lineOf = (idx) => text.slice(0, idx).split('\n').length;
  const where = hits.slice(0, 8).map((h) => `L${lineOf(h.index + (h[0].startsWith('\n') ? 1 : 0))}`).join(', ');
  const match = g.match ?? 'contains';
  if (match === 'not_contains') {
    return hits.length === 0
      ? { passed: true, evidence: 'pattern not found' }
      : { passed: false, evidence: `${hits.length} forbidden match(es) at ${where}` };
  }
  if (String(match).startsWith('count:')) {
    const n = Number(String(match).slice(6));
    return { passed: hits.length === n, evidence: `${hits.length} match(es), expected ${n}` };
  }
  return hits.length > 0
    ? { passed: true, evidence: `found at ${where}` }
    : { passed: false, evidence: 'pattern not found' };
}

function toolCalls(transcriptFile) {
  const calls = [];
  for (const line of readFileSync(transcriptFile, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    const content = msg?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const c of content) if (c?.type === 'tool_use') calls.push({ name: c.name, input: JSON.stringify(c.input) });
  }
  return calls;
}

function runToolUsed(g) {
  if (!args.transcript || !existsSync(args.transcript)) return { passed: null, evidence: 'no transcript given' };
  const re = g.input_match ? new RegExp(g.input_match) : null;
  const n = toolCalls(args.transcript).filter((c) => c.name === g.tool && (!re || re.test(c.input))).length;
  const min = g.min ?? 1;
  const max = g.max ?? Infinity;
  return { passed: n >= min && n <= max, evidence: `${n} matching ${g.tool} call(s), allowed ${min}..${max}` };
}

function runVitest() {
  const files = path.join(args.case, 'files');
  const dir = path.join(args.repo, 'server/test/eval-sandbox', `grade-${process.pid}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  try {
    cpSync(files, dir, { recursive: true });
    cpSync(args.test, path.join(dir, path.basename(args.test)));
    let out;
    let code = 0;
    try {
      out = execFileSync('pnpm', ['exec', 'vitest', 'run', path.relative(path.join(args.repo, 'server'), dir)], {
        cwd: path.join(args.repo, 'server'),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      code = e.status ?? 1;
      out = `${e.stdout ?? ''}${e.stderr ?? ''}`;
    }
    const plain = out.replace(/\x1b\[[0-9;]*m/g, '');
    const tests = plain.match(/Tests\s+([^\n]+)/)?.[1]?.trim() ?? 'no summary';
    const clean = code === 0 && !/failed|skipped|todo/.test(tests);
    return { passed: clean, evidence: `real vitest re-run: exit ${code}, Tests ${tests}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const testSrc = readFileSync(args.test, 'utf8');
const graders = readdirSync(path.join(args.case, 'graders'))
  .filter((f) => f.endsWith('.md'))
  .sort()
  .map((f) => parseGrader(path.join(args.case, 'graders', f)));

const expectations = graders.map((g) => {
  let r;
  let kind = 'code';
  if (g.type === 'regex') r = runRegex(g, testSrc);
  else if (g.type === 'tool_used') r = runToolUsed(g);
  else if (g.type === 'llm' && g.name.endsWith('tests-pass') && args.repo) r = runVitest();
  else {
    kind = 'llm';
    r = { passed: null, evidence: 'pending LLM judge' };
  }
  return { text: `[${kind === 'code' ? 'code' : 'LLM'}] ${g.body.replace(/^Code:\s*/, '')}`, passed: r.passed, evidence: r.evidence, grader: g.name, kind };
});

const result = JSON.stringify({ expectations }, null, 2);
if (args.out) writeFileSync(args.out, result);
else console.log(result);
