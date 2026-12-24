import { stringify } from 'yaml';
import type { CiPostAs, CiTrigger } from '@devdigest/shared';
import { ARTIFACT_NAME, DEVDIGEST_DIR, RESULT_FILE, RUNNER_COMMAND } from './constants.js';

export interface WorkflowInput {
  slug: string;
  agentName: string;
  triggers: CiTrigger[];
  postAs: CiPostAs;
}

/**
 * The GitHub Actions workflow that runs the bundled runner on a PR.
 * Only `actions/*` are used, secrets are the repo's OPENROUTER_API_KEY and the
 * Actions-provided GITHUB_TOKEN, and fork and draft PRs are skipped.
 */
export function generateWorkflow(input: WorkflowInput): string {
  const types = [...new Set(input.triggers)];
  const doc = {
    name: 'DevDigest Review',
    on: { pull_request: { types } },
    permissions: { contents: 'read', 'pull-requests': 'write', issues: 'write' },
    concurrency: {
      group: `devdigest-${input.slug}-\${{ github.event.pull_request.number }}`,
      'cancel-in-progress': true,
    },
    jobs: {
      review: {
        name: `DevDigest: ${input.agentName}`,
        if: 'github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.draft == false',
        'runs-on': 'ubuntu-24.04',
        steps: [
          { uses: 'actions/checkout@v4' },
          { uses: 'actions/setup-node@v4', with: { 'node-version': 22 } },
          {
            name: 'DevDigest review',
            run: RUNNER_COMMAND,
            env: {
              OPENROUTER_API_KEY: '${{ secrets.OPENROUTER_API_KEY }}',
              GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
              DEVDIGEST_DIR: `${DEVDIGEST_DIR}/${input.slug}`,
              PR_NUMBER: '${{ github.event.pull_request.number }}',
              DEVDIGEST_POST_AS: input.postAs,
            },
          },
          {
            uses: 'actions/upload-artifact@v4',
            if: 'always()',
            with: { name: ARTIFACT_NAME, path: RESULT_FILE, 'if-no-files-found': 'ignore' },
          },
        ],
      },
    },
  };
  return stringify(doc, { lineWidth: 0 });
}
