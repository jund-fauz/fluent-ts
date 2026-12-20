/// <reference lib="esnext.temporal" />
import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { temporal, usesTemporalPolyfill } from "../src/Support/Temporal.ts"
import { TemporalPolyfill } from "../src/Support/TemporalPolyfill.ts"

type T = typeof globalThis.Temporal

/**
 * Each scenario runs on native Temporal and on the polyfill fluent-ts falls back to; the results must be
 * equal (decision 0015). A failing scenario is fixed in `src/Support/TemporalPolyfill.ts`. Scenarios
 * return plain values (strings, numbers, booleans) so the two implementations' objects never meet.
 */
const scenarios: Record<string, (T: T) => unknown> = {
    // Database values: MariaDB/SQLite datetime strings, pg timestamps, epoch numbers.
    'PlainDateTime from a SQL datetime with a space': T => T.PlainDateTime.from('2026-12-20 14:18:26').toString(),
    'PlainDateTime from a datetime with microseconds': T => T.PlainDateTime.from('2026-12-20 14:18:26.207496').toString(),
    'PlainDate from a SQL date': T => T.PlainDate.from('2026-02-28').toString(),
    'PlainTime from a SQL time': T => T.PlainTime.from('09:05:00').toString(),
    'Instant from an offset timestamp': T => T.Instant.from('2026-12-20 21:18:26+07:00').toString(),
    'Instant from a pg timestamptz': T => T.Instant.from('2026-12-20 14:18:26.5+00').toString(),
    'Instant from epoch milliseconds': T => T.Instant.fromEpochMilliseconds(1_766_240_306_207).toString(),
    'Instant from epoch nanoseconds': T => T.Instant.fromEpochNanoseconds(1_766_240_306_207_496_000n).toString(),
    'Instant epoch numbers': T => {
        const instant = T.Instant.from('2026-12-20T14:18:26.207496Z')
        return [instant.epochMilliseconds, String(instant.epochNanoseconds)]
    },
    'Instant without an offset is rejected': T => T.Instant.from('2026-12-20 14:18:26'),
    'invalid month is rejected': T => T.PlainDate.from('2026-13-01'),
    'overflow reject on with': T => T.PlainDate.from('2026-02-28').with({ day: 31 }, { overflow: 'reject' }),
    'overflow constrain on with': T => T.PlainDate.from('2026-02-28').with({ day: 31 }).toString(),

    // Writing to the database and JSON (Laravel serializes dates as ISO-8601 with microseconds, UTC).
    'Instant toString with microseconds': T => T.Instant.from('2026-12-20T14:18:26.2Z').toString({ smallestUnit: 'microsecond' }),
    'Instant toString in a time zone': T => T.Instant.from('2026-12-20T14:18:26Z').toString({ timeZone: 'Asia/Jakarta' }),
    'Instant toJSON and JSON.stringify': T => {
        const instant = T.Instant.from('2026-12-20T14:18:26.207Z')
        return [instant.toJSON(), JSON.stringify({ at: instant })]
    },
    'ZonedDateTime to a UTC SQL datetime': T => T.ZonedDateTime.from('2026-12-20T21:18:26+07:00[Asia/Jakarta]')
        .withTimeZone('UTC').toPlainDateTime().toString(),
    'PlainDateTime toString with fractional digits': T => T.PlainDateTime.from('2026-12-20T14:18:26.1').toString({ fractionalSecondDigits: 6 }),
    'valueOf throws': T => T.Instant.from('2026-12-20T14:18:26Z').valueOf(),
    'toLocaleString en-US in UTC': T => T.Instant.from('2026-12-20T14:18:26Z').toLocaleString('en-US', { timeZone: 'UTC' }),
    'PlainDate toLocaleString id-ID': T => T.PlainDate.from('2026-12-20').toLocaleString('id-ID', { dateStyle: 'full' }),

    // Carbon-style arithmetic and comparison.
    'add one month clamps to the month end': T => T.PlainDate.from('2026-01-31').add({ months: 1 }).toString(),
    'subtract across a leap day': T => T.PlainDate.from('2028-03-01').subtract({ days: 1 }).toString(),
    'until in months and days': T => T.PlainDate.from('2026-01-31').until('2026-12-20', { largestUnit: 'months' }).toString(),
    'since in hours': T => T.Instant.from('2026-12-20T14:00Z').since('2026-12-19T12:30Z', { largestUnit: 'hours' }).toString(),
    'until total days': T => T.PlainDate.from('2026-01-01').until('2027-01-01').total('days'),
    'round to the hour': T => T.PlainDateTime.from('2026-12-20T14:31').round({ smallestUnit: 'hour' }).toString(),
    'round half expand vs floor': T => {
        const dt = T.PlainDateTime.from('2026-12-20T14:30')
        return [dt.round({ smallestUnit: 'hour' }).toString(), dt.round({ smallestUnit: 'hour', roundingMode: 'floor' }).toString()]
    },
    'compare and equals': T => [
        T.Instant.compare('2026-12-20T14:00Z', '2026-12-20T21:00+07:00'),
        T.PlainDate.compare('2026-12-20', '2026-12-21'),
        T.PlainDate.from('2026-12-20').equals('2026-12-20'),
    ],
    'date fields': T => {
        const date = T.PlainDate.from('2028-02-29')
        return [date.dayOfWeek, date.dayOfYear, date.weekOfYear, date.daysInMonth, date.inLeapYear, date.monthCode]
    },
    'with and startOfDay': T => T.ZonedDateTime.from('2026-12-20T14:18:26+07:00[Asia/Jakarta]').with({ hour: 0, minute: 0 }).startOfDay().toString(),

    // Time zones and daylight saving time.
    'add a day across a DST gap keeps wall time': T => T.ZonedDateTime.from('2026-03-28T02:30+01:00[Europe/Berlin]').add({ days: 1 }).toString(),
    'add 24 hours across a DST gap': T => T.ZonedDateTime.from('2026-03-28T02:30+01:00[Europe/Berlin]').add({ hours: 24 }).toString(),
    'nonexistent wall time is pushed forward': T => T.PlainDateTime.from('2026-03-29T02:30').toZonedDateTime('Europe/Berlin').toString(),
    'ambiguous wall time, earlier and later': T => {
        const dt = T.PlainDateTime.from('2026-10-25T02:30')
        return [dt.toZonedDateTime('Europe/Berlin', { disambiguation: 'earlier' }).toString(), dt.toZonedDateTime('Europe/Berlin', { disambiguation: 'later' }).toString()]
    },
    'ambiguous wall time rejected': T => T.PlainDateTime.from('2026-10-25T02:30').toZonedDateTime('Europe/Berlin', { disambiguation: 'reject' }),
    'hoursInDay on a DST day': T => T.ZonedDateTime.from('2026-03-29T12:00[Europe/Berlin]').hoursInDay,
    'offset mismatch rejected': T => T.ZonedDateTime.from('2026-12-20T14:18:26+01:00[Asia/Jakarta]'),
    'offset mismatch with offset ignore': T => T.ZonedDateTime.from('2026-12-20T14:18:26+01:00[Asia/Jakarta]', { offset: 'ignore' }).toString(),
    'unknown time zone rejected': T => T.ZonedDateTime.from('2026-12-20T14:18[Mars/Olympus]'),

    // Durations.
    'Duration parse and toString': T => T.Duration.from('P1Y2M10DT2H30M').toString(),
    'Duration balance with round': T => T.Duration.from({ minutes: 150 }).round({ largestUnit: 'hours' }).toString(),
    'Duration total with relativeTo': T => T.Duration.from({ months: 1 }).total({ unit: 'days', relativeTo: '2026-02-01' }),
    'Duration negated and sign': T => {
        const duration = T.Duration.from('PT1H').negated()
        return [duration.toString(), duration.sign, duration.blank]
    },
    'Duration compare needs relativeTo for months': T => T.Duration.compare({ months: 1 }, { days: 30 }),
    'Duration toLocaleString': T => T.Duration.from('PT1H30M').toLocaleString('en'),

    // Conversions between types.
    'PlainDateTime to Instant in UTC': T => T.PlainDateTime.from('2026-12-20T14:18:26').toZonedDateTime('UTC').toInstant().toString(),
    'ZonedDateTime to PlainDate and PlainTime': T => {
        const zoned = T.ZonedDateTime.from('2026-12-20T14:18:26[Asia/Jakarta]')
        return [zoned.toPlainDate().toString(), zoned.toPlainTime().toString(), zoned.offset, zoned.epochMilliseconds]
    },
    'PlainYearMonth and PlainMonthDay': T => [
        T.PlainYearMonth.from('2026-02').daysInMonth,
        T.PlainMonthDay.from('--02-29').toPlainDate({ year: 2027 }).toString(),
    ],
    'Now gives the right types': T => [
        typeof T.Now.instant().epochMilliseconds,
        T.Now.plainDateISO('UTC').calendarId,
        typeof T.Now.timeZoneId(),
    ],
    'Symbol.toStringTag': T => Object.prototype.toString.call(T.Instant.from('2026-12-20T14:18:26Z')),
}

/** A scenario's result, or the error class it throws, so throwing the same error counts as equal. */
function outcome(scenario: (T: T) => unknown, T: T): unknown {
    try {
        return { value: scenario(T) }
    } catch (error) {
        return { throws: error instanceof Error ? error.constructor.name : String(error) }
    }
}

describe.skipIf(globalThis.Temporal === undefined)('Temporal polyfill behaves like native Temporal', () => {
    test.each(Object.keys(scenarios))('%s', name => {
        const scenario = scenarios[name]!
        expect(outcome(scenario, TemporalPolyfill)).toEqual(outcome(scenario, globalThis.Temporal))
    })
})

describe('Temporal entry point', () => {
    test('uses native Temporal when the runtime has it', () => {
        expect(temporal).toBe(globalThis.Temporal)
        expect(usesTemporalPolyfill).toBe(false)
    })

    test('falls back to the polyfill without touching globalThis', () => {
        // A fresh process, since the entry point is evaluated once.
        const script = `
            delete globalThis.Temporal
            const { temporal, usesTemporalPolyfill } = await import(${JSON.stringify(join(import.meta.dir, '../src/Support/Temporal.ts'))})
            const { TemporalPolyfill } = await import(${JSON.stringify(join(import.meta.dir, '../src/Support/TemporalPolyfill.ts'))})
            console.log(JSON.stringify([temporal === TemporalPolyfill, usesTemporalPolyfill, typeof globalThis.Temporal, temporal.PlainDate.from('2026-01-31').add({ months: 1 }).toString()]))
        `
        const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, '-e', script])

        expect(stderr.toString()).toBe('')
        expect(exitCode).toBe(0)
        expect(JSON.parse(stdout.toString())).toEqual([true, true, 'undefined', '2026-02-28'])
    })
})
