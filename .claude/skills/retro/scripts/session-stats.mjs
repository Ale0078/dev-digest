#!/usr/bin/env node
// Deep mode of the `retro` skill: reads a Claude Code session transcript and its subagent transcripts from disk and
// prints a bounded Markdown digest (metrics + raw signals). Read-only; writes nothing.
//
// Usage: node .claude/skills/retro/scripts/session-stats.mjs [--session <id>] [--project-dir <dir>] [--since <ISO>] [--json]
//   --session      session id; default: $CLAUDE_CODE_SESSION_ID, else the newest *.jsonl in the project dir
//   --project-dir  default: ~/.claude/projects/<cwd with every non-alphanumeric char replaced by '-'>
//   --since        ignore entries and subagents that start before this ISO time (scope the retro to one workflow)
//   --json         print the raw stats object instead of Markdown
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

const projectDir = opt('--project-dir')
  ?? path.join(os.homedir(), '.claude', 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
const since = opt('--since') ? Date.parse(opt('--since')) : 0;

function newestSession() {
  const files = fs.readdirSync(projectDir).filter((f) => f.endsWith('.jsonl'))
    .map((f) => ({ f, m: fs.statSync(path.join(projectDir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
  return files[0]?.f.replace(/\.jsonl$/, '');
}
const sessionId = opt('--session') ?? process.env.CLAUDE_CODE_SESSION_ID ?? newestSession();
const mainFile = path.join(projectDir, `${sessionId}.jsonl`);
if (!sessionId || !fs.existsSync(mainFile)) {
  console.error(`retro: no transcript at ${mainFile}`);
  process.exit(1);
}

const SIGNAL = /could ?n[o']t|not found|unable|blocked|denied|failed|failure|retry|missing|stale|duplicate|unclear|assum/i;
const REJECTED = /doesn't want to proceed|was rejected|permission denied/i;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text ?? '').join('\n') : '');

function analyse(file) {
  const usage = new Map(); // message.id → usage (streamed messages repeat the same usage)
  const tools = {}; const toolName = new Map();
  const reads = new Set(); const errors = []; const big = []; const signals = []; const models = new Set();
  let first = Infinity; let last = 0; let userTurns = 0; let rejections = 0; let lastText = '';
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    let d; try { d = JSON.parse(line); } catch { continue; }
    const ts = d.timestamp ? Date.parse(d.timestamp) : NaN;
    if (since && ts && ts < since) continue;
    if (ts) { first = Math.min(first, ts); last = Math.max(last, ts); }
    const m = d.message;
    if (d.type === 'assistant' && m) {
      if (m.usage && m.id) usage.set(m.id, m.usage);
      if (m.model) models.add(m.model);
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type === 'tool_use') {
          tools[b.name] = (tools[b.name] ?? 0) + 1; toolName.set(b.id, b.name);
          if (b.name === 'Read' && b.input?.file_path) reads.add(b.input.file_path);
          if (b.name === 'SubagentHandback' && typeof b.input?.message === 'string') lastText = b.input.message;
        } else if (b.type === 'text' && b.text.trim()) {
          lastText = b.text;
          for (const l of b.text.split('\n')) if (SIGNAL.test(l) && signals.length < 8) signals.push(clip(l.trim(), 180));
        }
      }
    } else if (d.type === 'user' && m) {
      if (typeof m.content === 'string' && !m.content.trimStart().startsWith('<')) userTurns++;
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type !== 'tool_result') continue;
        const t = textOf(b.content); const name = toolName.get(b.tool_use_id) ?? '?';
        if (REJECTED.test(t)) rejections++;
        else if (b.is_error && errors.length < 8) errors.push(`${name}: ${clip(t.replace(/\s+/g, ' '), 160)}`);
        big.push({ name, chars: t.length });
      }
    }
  }
  const tok = { input: 0, cache_read: 0, cache_write: 0, output: 0 };
  for (const u of usage.values()) {
    tok.input += u.input_tokens ?? 0; tok.cache_read += u.cache_read_input_tokens ?? 0;
    tok.cache_write += u.cache_creation_input_tokens ?? 0; tok.output += u.output_tokens ?? 0;
  }
  tok.total = tok.input + tok.cache_read + tok.cache_write + tok.output;
  big.sort((a, b) => b.chars - a.chars);
  return {
    first, last, tok, models: [...models], tools, reads: [...reads], errors, rejections, userTurns,
    biggest: big.slice(0, 3), signals, finalReport: clip(lastText.trim(), 600), calls: usage.size,
  };
}

const main = { label: 'main session', ...analyse(mainFile) };
const subDir = path.join(projectDir, sessionId, 'subagents');
const subs = [];
if (fs.existsSync(subDir)) {
  for (const f of fs.readdirSync(subDir).filter((x) => x.endsWith('.jsonl'))) {
    const metaFile = path.join(subDir, f.replace(/\.jsonl$/, '.meta.json'));
    const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
    const a = analyse(path.join(subDir, f));
    if (a.first === Infinity) continue; // nothing after --since
    subs.push({ label: `${meta.agentType ?? '?'} · ${meta.description ?? f}`, depth: meta.spawnDepth ?? 1, ...a });
  }
}
subs.sort((a, b) => a.first - b.first);

// Concurrency: the largest number of subagents whose [first, last] windows overlap.
const edges = subs.flatMap((s) => [[s.first, 1], [s.last, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
let cur = 0; let peak = 0; for (const [, d] of edges) { cur += d; peak = Math.max(peak, cur); }

// Files read by two or more transcripts.
const readers = new Map();
for (const t of [main, ...subs]) for (const r of t.reads) readers.set(r, [...(readers.get(r) ?? []), t.label.split(' · ')[0]]);
const dupReads = [...readers].filter(([, who]) => who.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, 10);

const all = [main, ...subs];
const sum = (k) => all.reduce((n, t) => n + t.tok[k], 0);
const totals = { input: sum('input'), cache_read: sum('cache_read'), cache_write: sum('cache_write'), output: sum('output') };
totals.total = totals.input + totals.cache_read + totals.cache_write + totals.output;
const wall = Math.max(...all.map((t) => t.last)) - Math.min(...all.map((t) => t.first));
const agentTime = subs.reduce((n, s) => n + (s.last - s.first), 0);
const stats = { sessionId, projectDir, since: since || null, totals, wallMs: wall, agentMs: agentTime, peakParallel: peak, main, subagents: subs, dupReads };

if (args.includes('--json')) { console.log(JSON.stringify(stats, null, 2)); process.exit(0); }

const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const dur = (ms) => `${Math.round(ms / 1000)}s`;
const hhmm = (ms) => new Date(ms).toISOString().slice(11, 19);
const cacheRatio = (t) => { const inp = t.input + t.cache_read + t.cache_write; return inp ? `${Math.round((100 * t.cache_read) / inp)}%` : '—'; };
const out = [];
out.push(`# Retro digest — session ${sessionId}${since ? ` (since ${new Date(since).toISOString()})` : ''}`);
out.push('Tokens are summed over API calls: every call re-reads its context, so cache read dominates. Output and cache write are the parts that grow with work done.');
out.push(`Total tokens ${k(totals.total)} (input ${k(totals.input)} · cache read ${k(totals.cache_read)} · cache write ${k(totals.cache_write)} · output ${k(totals.output)}) · cache hit ${cacheRatio(totals)}`);
out.push(`Subagents ${subs.length} · peak parallel ${peak} · wall ${dur(wall)} · summed agent time ${dur(agentTime)}`);
out.push('', '## Timeline', '| # | Start (UTC) | Dur | Agent | Depth | Tokens | Cache hit | Calls | Tools | Errors | Rejected |', '|---|---|---|---|---|---|---|---|---|---|---|');
all.forEach((t, i) => {
  const tl = Object.entries(t.tools).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n}×${c}`).join(' ');
  out.push(`| ${i} | ${hhmm(t.first)} | ${dur(t.last - t.first)} | ${t.label} | ${t.depth ?? 0} | ${k(t.tok.total)} | ${cacheRatio(t.tok)} | ${t.calls} | ${tl} | ${t.errors.length} | ${t.rejections} |`);
});
out.push('', `Main session: user turns ≈ ${main.userTurns} · rejected tool calls ${main.rejections} · models ${main.models.join(', ')}`);
out.push('', '## Files read by more than one transcript');
out.push(...(dupReads.length ? dupReads.map(([f, who]) => `- ${f.replace(process.cwd() + '/', '')} — ${who.join(', ')}`) : ['None']));
out.push('', '## Per agent');
for (const t of all) {
  out.push(`### ${t.label}`);
  if (t.errors.length) out.push('Errors:', ...t.errors.map((e) => `- ${e}`));
  if (t.biggest.length) out.push(`Largest tool results: ${t.biggest.map((b) => `${b.name} ${k(b.chars)} chars`).join(', ')}`);
  if (t !== main && t.signals.length) out.push('Signals (lines mentioning failures, gaps, assumptions):', ...t.signals.map((s) => `- ${s}`));
  if (t !== main && t.finalReport) out.push('Final report (start):', '```', t.finalReport, '```');
  out.push('');
}
console.log(out.join('\n'));
