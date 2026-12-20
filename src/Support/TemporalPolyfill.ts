/// <reference lib="esnext.temporal" />
import { Temporal as Implementation } from "temporal-polyfill/implementation"

/**
 * The Temporal polyfill fluent-ts falls back to when the runtime has no native `Temporal` (Node before
 * 26). Where `tests/temporal.test.ts` finds it behaving differently from native Temporal, the fix is
 * made here, by extending the polyfill's classes (decision 0015).
 */
export const TemporalPolyfill = Implementation as unknown as typeof globalThis.Temporal
