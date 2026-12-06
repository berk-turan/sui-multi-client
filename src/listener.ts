/**
 * Calls an event listener. A failing listener must not change the result of the call it reports
 * on, nor leave an unhandled rejection, so what it throws or rejects with is ignored.
 */
export function notify<E>(listener: ((event: E) => unknown) | undefined, event: E): void {
  try {
    const result: unknown = listener?.(event);
    if (result instanceof Promise) result.catch(() => {});
  } catch {
    // Ignored, as above.
  }
}
