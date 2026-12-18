/**
 * Ports owned by the CI export module. The application services depend on
 * these interfaces only; the Container wires the concrete adapters.
 */

/** The bundled agent-runner script that is committed into the user's repo. */
export interface RunnerBundle {
  /** The script text, or `null` when it has not been built. */
  read(): Promise<string | null>;
}
