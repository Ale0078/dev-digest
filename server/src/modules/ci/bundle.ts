import { stringify } from 'yaml';
import { renderSkillBlock } from '@devdigest/reviewer-core';
import { AgentManifest, type CiFile, type CiPostAs, type CiTrigger } from '@devdigest/shared';
import { CI_BRANCH_PREFIX, DEVDIGEST_DIR, RESERVED_SLUGS, RUNNER_PATH } from './constants.js';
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

/** First free agent slug: `slugify(name)`, then `-2`, `-3`, … while taken or reserved (AC-88). */
export function allocateSlug(name: string, taken: readonly string[]): string {
  const base = slugify(name);
  const used = new Set([...taken, ...RESERVED_SLUGS]);
  let slug = base;
  for (let n = 2; used.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

export interface AgentPaths {
  dir: string;
  manifest: string;
  skillsDir: string;
  memory: string;
  workflowFile: string;
  workflowPath: string;
  branch: string;
}

/** Every repository path of one agent's export (D26). */
export function agentPaths(slug: string): AgentPaths {
  const dir = `${DEVDIGEST_DIR}/${slug}`;
  const workflowFile = `devdigest-${slug}.yml`;
  return {
    dir,
    manifest: `${dir}/agents/${slug}.yaml`,
    skillsDir: `${dir}/skills`,
    memory: `${dir}/memory.jsonl`,
    workflowFile,
    workflowPath: `.github/workflows/${workflowFile}`,
    branch: `${CI_BRANCH_PREFIX}${slug}`,
  };
}

export interface BundleInput {
  agent: CiAgent;
  skills: CiSkill[];
  /** The agent's slug: the stored one of an existing installation, else a newly allocated one. */
  slug: string;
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
  const paths = agentPaths(input.slug);
  const workflow =
    input.workflow ??
    generateWorkflow({
      slug: input.slug,
      agentName: agent.name,
      triggers: input.triggers,
      postAs: input.postAs,
    });

  return [
    { path: paths.manifest, contents: stringify(manifest, { lineWidth: 0 }), editable: false },
    ...skills.map((s, i) => ({
      path: `${paths.skillsDir}/${slugs[i]}.md`,
      contents: renderSkillBlock(s),
      editable: false,
    })),
    { path: paths.memory, contents: '', editable: false },
    { path: RUNNER_PATH, contents: input.runner, editable: false },
    { path: paths.workflowPath, contents: workflow, editable: true },
  ];
}
