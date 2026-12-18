/**
 * Domain error taxonomy + structured API error envelope. The UX taxonomy
 * (toast/inline/full-screen) is the frontend's concern; the API returns a
 * stable structured body (ApiErrorBody): { error: { code, message, details } }.
 */

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) {
    super('not_found', message, 404, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super('validation_error', message, 422, details);
  }
}

/** The request conflicts with the current state of a resource (HTTP 409). */
export class ConflictError extends AppError {
  constructor(message = 'Conflict', details?: unknown) {
    super('conflict', message, 409, details);
  }
}

export class ExternalServiceError extends AppError {
  constructor(message: string, details?: unknown) {
    super('external_service_error', message, 502, details);
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'Unsupported media type', details?: unknown) {
    super('unsupported_media_type', message, 415, details);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Payload too large', details?: unknown) {
    super('payload_too_large', message, 413, details);
  }
}

export class ConfigError extends AppError {
  constructor(message: string, details?: unknown) {
    super('config_error', message, 500, details);
  }
}

/** The repo has no clone on disk, so its documents cannot be listed (HTTP 409). */
export class RepoNotClonedError extends AppError {
  constructor(message = 'Repository has not been cloned yet', details?: unknown) {
    super('REPO_NOT_CLONED', message, 409, details);
  }
}

// ---- Export to CI (codes mirror `CiErrorCode` in the shared contracts) ----

/** `agent-runner/dist/index.js` is missing, so no bundle can be built (HTTP 409). */
export class CiRunnerUnavailableError extends AppError {
  constructor(
    message = 'The CI runner is not built. Build it: cd agent-runner && npm run build',
  ) {
    super('ci_runner_unavailable', message, 409);
  }
}

/** CI export supports OpenRouter agents only (HTTP 422). */
export class CiProviderUnsupportedError extends AppError {
  constructor(message = 'CI export supports OpenRouter agents only') {
    super('ci_provider_unsupported', message, 422);
  }
}

/** Another agent is already installed in this repository (HTTP 409). */
export class CiRepoTakenError extends AppError {
  constructor(message = 'Another agent is already installed in this repository') {
    super('ci_repo_taken', message, 409);
  }
}

/** An export to the same repository is already in flight (HTTP 409). */
export class CiExportInProgressError extends AppError {
  constructor(message = 'An export to this repository is already in progress') {
    super('ci_export_in_progress', message, 409);
  }
}

/** No GitHub token is configured (HTTP 400). */
export class GitHubTokenMissingError extends AppError {
  constructor(message = 'GitHub token is not configured. Add it in Settings.') {
    super('github_token_missing', message, 400);
  }
}

/** GitHub refuses to write `.github/workflows/*` with this token (HTTP 403). */
export class GitHubWorkflowScopeError extends AppError {
  constructor(
    message = 'The GitHub token cannot write workflow files. Grant it the "workflow" scope (classic) or "Workflows: write" (fine-grained).',
  ) {
    super('github_workflow_scope', message, 403);
  }
}

/** GitHub refuses the Actions endpoints (HTTP 403). */
export class GitHubActionsForbiddenError extends AppError {
  constructor(message = 'The GitHub token cannot read Actions. Grant it "Actions: read".') {
    super('github_actions_forbidden', message, 403);
  }
}

/** GitHub is rate-limiting or failing (429, rate-limit 403, 5xx) (HTTP 502). */
export class GitHubUnavailableError extends AppError {
  constructor(message = 'GitHub is unavailable or rate-limited. Try again later.', details?: unknown) {
    super('github_unavailable', message, 502, details);
  }
}

/** Any other GitHub error; `details` carries `{status, message}` only (HTTP 502). */
export class GitHubError extends AppError {
  constructor(message: string, details?: { status: number | null; message: string }) {
    super('github_error', message, 502, details);
  }
}
