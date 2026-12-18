import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { strFromU8, unzipSync, zipSync, strToU8 } from 'fflate';
import { gateTriggered, countBlockers, renderSkillBlock } from '@devdigest/reviewer-core';
import { AgentManifest, type CiFailOn, type Finding } from '@devdigest/shared';
import { agentPaths, allocateSlug, buildBundle, skillSlugs, slugify } from '../src/modules/ci/bundle.js';
import { parseResultArtifact } from '../src/modules/ci/artifact.js';
import { ciBlockers, ciVerdict } from '../src/modules/ci/verdict.js';
import { zipFiles } from '../src/modules/ci/zip.js';
import type { CiAgent, CiSkill } from '../src/modules/ci/types.js';
import { resultZip, result } from './helpers/fake-github-ci.js';

const FIXED_NOW = new Date('2026-06-01T12:00:00Z');

const agent: CiAgent = {
  id: 'a1',
  name: 'Security Reviewer',
  provider: 'openrouter',
  model: 'deepseek/deepseek-v4-flash',
  systemPrompt: 'Review for security issues.',
  strategy: 'single-pass',
  ciFailOn: 'warning',
};
const skills: CiSkill[] = [
  { id: 's1', name: 'SQL Rules', description: 'about sql', body: 'Use params.', version: 2 },
  { id: 's2', name: 'Auth', description: 'about auth', body: 'Check roles.', version: 1 },
];

function bundle(over: Partial<Parameters<typeof buildBundle>[0]> = {}) {
  return buildBundle({
    agent,
    skills,
    slug: 'security-reviewer',
    runner: '// runner',
    triggers: ['opened', 'synchronize'],
    postAs: 'github_review',
    ...over,
  });
}

describe('buildBundle', () => {
  it('AC-16: lists the manifest, one file per skill, empty memory, the runner and the workflow under the agent slug', () => {
    const files = bundle();
    // Expected: 6 files at the per-agent paths, in this order; only the runner is shared.
    expect(files.map((f) => f.path)).toEqual([
      '.devdigest/security-reviewer/agents/security-reviewer.yaml',
      '.devdigest/security-reviewer/skills/sql-rules.md',
      '.devdigest/security-reviewer/skills/auth.md',
      '.devdigest/security-reviewer/memory.jsonl',
      '.devdigest/runner/index.js',
      '.github/workflows/devdigest-security-reviewer.yml',
    ]);
    // Expected: memory is empty.
    expect(files.find((f) => f.path.endsWith('memory.jsonl'))?.contents).toBe('');
  });

  it('AC-17: only the workflow is editable', () => {
    const editable = bundle().filter((f) => f.editable).map((f) => f.path);
    // Expected: the workflow alone.
    expect(editable).toEqual(['.github/workflows/devdigest-security-reviewer.yml']);
  });

  it('writes a manifest the runner accepts, with skill slugs and the exported gate', () => {
    const manifest = parse(bundle()[0]!.contents);
    const parsed = AgentManifest.parse(manifest);
    // Expected: the agent config round-trips through the shared contract.
    expect(parsed).toMatchObject({
      name: 'Security Reviewer',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      system_prompt: 'Review for security issues.',
      skills: ['sql-rules', 'auth'],
      strategy: 'single-pass',
      ci_fail_on: 'warning',
    });
  });

  it('renders each skill file with reviewer-core renderSkillBlock', () => {
    const file = bundle().find((f) => f.path.endsWith('sql-rules.md'))!;
    // Expected: the same text the studio run path puts into the prompt.
    expect(file.contents).toBe(renderSkillBlock(skills[0]!));
  });

  it('a submitted workflow replaces the generated one', () => {
    const files = bundle({ workflow: 'name: mine\n' });
    // Expected: the edited text is committed verbatim.
    expect(files.at(-1)?.contents).toBe('name: mine\n');
  });

  it('AC-40: the stored slug wins over the agent name', () => {
    const files = bundle({ slug: 'first-name' });
    // Expected: a rename does not move the manifest.
    expect(files[0]!.path).toBe('.devdigest/first-name/agents/first-name.yaml');
  });
});

describe('slugs', () => {
  it('slugify keeps [a-z0-9-] only and never returns an empty slug', () => {
    // Expected: path separators and symbols are gone.
    expect(slugify('../Evil Name!!')).toBe('evil-name');
    // Expected: a name with no usable character falls back.
    expect(slugify('***')).toBe('agent');
  });

  it('skillSlugs makes repeated names unique', () => {
    // Expected: a numeric suffix from the second use on.
    expect(skillSlugs([{ name: 'A b' }, { name: 'a-b' }, { name: 'A B' }])).toEqual(['a-b', 'a-b-2', 'a-b-3']);
  });
});

describe('allocateSlug and agentPaths', () => {
  it('AC-88: adds -2, -3 while the slug is taken, and never returns "runner"', () => {
    // Expected: a free name keeps its slug; "Bot" and "Bot!" collide.
    expect(allocateSlug('Bot', [])).toBe('bot');
    expect(allocateSlug('Bot!', ['bot'])).toBe('bot-2');
    expect(allocateSlug('Bot', ['bot', 'bot-2'])).toBe('bot-3');
    // Expected: the shared runner folder is reserved.
    expect(allocateSlug('Runner', [])).toBe('runner-2');
  });

  it('agentPaths puts everything of one agent under its slug', () => {
    // Expected: folder, manifest, skills, memory, workflow and branch derive from the slug.
    expect(agentPaths('bot')).toEqual({
      dir: '.devdigest/bot',
      manifest: '.devdigest/bot/agents/bot.yaml',
      skillsDir: '.devdigest/bot/skills',
      memory: '.devdigest/bot/memory.jsonl',
      workflowFile: 'devdigest-bot.yml',
      workflowPath: '.github/workflows/devdigest-bot.yml',
      branch: 'devdigest/ci-bot',
    });
  });
});

describe('zipFiles', () => {
  it('AC-49: zip entries equal the file list paths and contents', () => {
    const files = bundle();
    const out = unzipSync(zipFiles(files, FIXED_NOW));
    // Expected: same set of paths.
    expect(Object.keys(out).sort()).toEqual(files.map((f) => f.path).sort());
    // Expected: same contents, byte for byte.
    for (const f of files) expect(strFromU8(out[f.path]!)).toBe(f.contents);
  });
});

const gates: CiFailOn[] = ['never', 'critical', 'warning', 'any'];

describe('ciVerdict', () => {
  it('AC-64: matches reviewer-core gateTriggered and countBlockers for every gate and severity mix', () => {
    for (const gate of gates) {
      for (let c = 0; c <= 2; c += 1) {
        for (let w = 0; w <= 2; w += 1) {
          for (let s = 0; s <= 2; s += 1) {
            const findings = [
              ...Array(c).fill('CRITICAL'),
              ...Array(w).fill('WARNING'),
              ...Array(s).fill('SUGGESTION'),
            ].map((severity) => ({ severity }) as unknown as Finding);
            const counts = { critical: c, warning: w, suggestion: s };
            // Expected: same decision as the engine's gate.
            expect(ciVerdict(counts, gate)).toBe(gateTriggered(findings, gate) ? 'request_changes' : 'comment');
            // Expected: same blocker count.
            expect(ciBlockers(counts, gate)).toBe(countBlockers(findings, gate));
          }
        }
      }
    }
  });
});

describe('parseResultArtifact', () => {
  const ok = (over: Record<string, unknown> = {}) => parseResultArtifact(resultZip(result(over)));

  it('accepts a valid artifact and keeps numbers only', () => {
    const r = ok();
    // Expected: counts, cost and duration are kept.
    expect(r).toEqual({
      ok: true,
      artifact: { findings_count: 3, critical: 1, warning: 1, suggestion: 1, cost_usd: 0.02, duration_ms: 12_000 },
    });
  });

  it('NFR-3: limits are accepted at the bound and rejected one step past', () => {
    // Expected: findings_count 10 000 is accepted, 10 001 is not.
    expect(ok({ findings_count: 10_000 }).ok).toBe(true);
    expect(ok({ findings_count: 10_001 }).ok).toBe(false);
    // Expected: cost 100 is accepted, 100.01 is not.
    expect(ok({ cost_usd: 100 }).ok).toBe(true);
    expect(ok({ cost_usd: 100.01 }).ok).toBe(false);
    // Expected: duration 21 600 000 ms is accepted, one more is not.
    expect(ok({ duration_ms: 21_600_000 }).ok).toBe(true);
    expect(ok({ duration_ms: 21_600_001 }).ok).toBe(false);
    // Expected: a negative count is invalid.
    expect(ok({ findings_count: -1 }).ok).toBe(false);
  });

  it('NFR-3: a result file over 1 MB is rejected from its declared size', () => {
    const big = (n: number) =>
      zipSync({ 'devdigest-result.json': strToU8(JSON.stringify(result()) + ' '.repeat(n)) });
    // Expected: exactly 1 MB passes the size gate, one byte more does not.
    const base = JSON.stringify(result()).length;
    expect(parseResultArtifact(big(1_048_576 - base)).ok).toBe(true);
    expect(parseResultArtifact(big(1_048_576 - base + 1)).ok).toBe(false);
  });

  it('rejects a zip with extra entries, a wrong name, bad JSON or the wrong shape', () => {
    const body = strToU8(JSON.stringify(result()));
    // Expected: two entries are invalid.
    expect(parseResultArtifact(zipSync({ 'devdigest-result.json': body, 'x.txt': body })).ok).toBe(false);
    // Expected: another file name is invalid.
    expect(parseResultArtifact(zipSync({ 'other.json': body })).ok).toBe(false);
    // Expected: broken JSON is invalid.
    expect(parseResultArtifact(zipSync({ 'devdigest-result.json': strToU8('{nope') })).ok).toBe(false);
    // Expected: a missing required field is invalid.
    expect(parseResultArtifact(resultZip({ cost_usd: 1 })).ok).toBe(false);
    // Expected: not a zip at all is invalid.
    expect(parseResultArtifact(strToU8('not a zip')).ok).toBe(false);
  });

  it('treats a missing severity breakdown as zero and a null cost as null', () => {
    const r = parseResultArtifact(resultZip({ findings_count: 2, cost_usd: null, agent: 'x' }));
    // Expected: zeros for the breakdown, null cost and duration.
    expect(r).toEqual({
      ok: true,
      artifact: { findings_count: 2, critical: 0, warning: 0, suggestion: 0, cost_usd: null, duration_ms: null },
    });
  });
});
