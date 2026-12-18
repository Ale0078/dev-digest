import { stringify } from 'yaml';
import { renderSkillBlock } from '@devdigest/reviewer-core';
import { AgentManifest, type CiFile, type CiPostAs, type CiTrigger } from '@devdigest/shared';
import { DEVDIGEST_DIR, MANIFEST_DIR, MEMORY_PATH, RUNNER_PATH, WORKFLOW_PATH } from './constants.js';
import { generateWorkflow } from './workflow.js';
import type { CiAgent, CiSkill } from './types.js';

/** Lowercase `[a-z0-9-]` slug; safe as a file name. */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'agent';
}

/** Unique skill slugs in order (a repeated name gets `-2`, `-3`, …). */
export function skillSlugs(skills: Pick<CiSkill, 'name'>[]): string[] {
  const used = new Set<string>();
  return skills.map((s) => {
    const base = slugify(s.name);
    let slug = base;
    for (let n = 2; used.has(slug); n += 1) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  });
}

/** `.devdigest/agents/<slug>.yaml` for a new installation. */
export function manifestPathFor(agentName: string): string {
  return `${MANIFEST_DIR}/${slugify(agentName)}.yaml`;
}

export interface BundleInput {
  agent: CiAgent;
  skills: CiSkill[];
  /** The stored manifest path of an existing installation, else the generated one. */
  manifestPath: string;
  runner: string;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  /** Edited workflow text; replaces the generated workflow when present. */
  workflow?: string;
}

/** Every file of the CI bundle; only the workflow is editable (AC-17). */
export function buildBundle(input: BundleInput): CiFile[] {
  const { agent, skills } = input;
  const slugs = skillSlugs(skills);
  const manifest = AgentManifest.parse({
    name: agent.name,
    provider: agent.provider,
    model: agent.model,
    system_prompt: agent.systemPrompt,
    skills: slugs,
    strategy: agent.strategy,
    ci_fail_on: agent.ciFailOn,
  });
  const workflow = input.workflow ?? generateWorkflow({ triggers: input.triggers, postAs: input.postAs });

  return [
    { path: input.manifestPath, contents: stringify(manifest, { lineWidth: 0 }), editable: false },
    ...skills.map((s, i) => ({
      path: `${DEVDIGEST_DIR}/skills/${slugs[i]}.md`,
      contents: renderSkillBlock(s),
      editable: false,
    })),
    { path: MEMORY_PATH, contents: '', editable: false },
    { path: RUNNER_PATH, contents: input.runner, editable: false },
    { path: WORKFLOW_PATH, contents: workflow, editable: true },
  ];
}
