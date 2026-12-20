/// <reference lib="esnext.temporal" />

/**
 * The `Temporal` fluent-ts uses for dates (Laravel's Carbon): the runtime's own, or the polyfill when the
 * runtime has none. Use this value at runtime (`temporal.Instant.from`, `instanceof temporal.Instant`);
 * the global `Temporal` namespace is for types. The polyfill is not installed globally.
 */
export const temporal: typeof globalThis.Temporal = globalThis.Temporal
    ?? (await import("./TemporalPolyfill.ts")).TemporalPolyfill

/** Whether `temporal` is the polyfill. */
export const usesTemporalPolyfill = temporal !== globalThis.Temporal
