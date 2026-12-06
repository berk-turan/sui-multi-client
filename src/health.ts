import { notify } from "./listener.js";
import type { HealthChangeEvent, Transport, TransportHealth } from "./types.js";

interface State {
  consecutiveFailures: number;
  unhealthy: boolean;
  /** While `unhealthy`, when the transport is tried first again. */
  retryAt: number;
}

/**
 * Tracks transport failures for the circuit breaker. A transport becomes unhealthy after
 * `failureThreshold` failures in a row and is tried last until `cooldown` has passed. Then it is
 * tried first again: one more failure restarts the cooldown, a success makes it healthy.
 */
export class HealthTracker {
  readonly #failureThreshold: number;
  readonly #cooldown: number;
  readonly #onChange: ((event: HealthChangeEvent) => unknown) | undefined;
  readonly #states: Record<Transport, State> = {
    grpc: { consecutiveFailures: 0, unhealthy: false, retryAt: 0 },
    graphql: { consecutiveFailures: 0, unhealthy: false, retryAt: 0 },
  };

  constructor(options: {
    failureThreshold: number;
    cooldown: number;
    onChange: ((event: HealthChangeEvent) => unknown) | undefined;
  }) {
    this.#failureThreshold = options.failureThreshold;
    this.#cooldown = options.cooldown;
    this.#onChange = options.onChange;
  }

  /** Whether `transport` should keep its place in the order: healthy, or its cooldown is over. */
  isAvailable(transport: Transport): boolean {
    const state = this.#states[transport];
    return !state.unhealthy || Date.now() >= state.retryAt;
  }

  recordSuccess(transport: Transport): void {
    const state = this.#states[transport];
    const recovered = state.unhealthy;
    state.consecutiveFailures = 0;
    state.unhealthy = false;
    if (recovered) notify(this.#onChange, { transport, healthy: true });
  }

  recordFailure(transport: Transport, error: unknown): void {
    const state = this.#states[transport];
    state.consecutiveFailures += 1;
    if (state.consecutiveFailures < this.#failureThreshold) return;

    const becameUnhealthy = !state.unhealthy;
    state.unhealthy = true;
    state.retryAt = Date.now() + this.#cooldown;
    if (becameUnhealthy) notify(this.#onChange, { transport, healthy: false, error });
  }

  snapshot(): Record<Transport, TransportHealth> {
    const report = ({ consecutiveFailures, unhealthy, retryAt }: State): TransportHealth => ({
      healthy: !unhealthy,
      consecutiveFailures,
      retryAt: unhealthy ? retryAt : null,
    });
    return { grpc: report(this.#states.grpc), graphql: report(this.#states.graphql) };
  }
}
