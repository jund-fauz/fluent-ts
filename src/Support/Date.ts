/// <reference lib="esnext.temporal" />
import { temporal } from "./Temporal.ts"

const pad = (value: number, length = 2): string => String(Math.abs(value)).padStart(length, '0')

const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

let timezone = process.env.APP_TIMEZONE || 'UTC'

/**
 * Laravel's `app.timezone` (PHP's default time zone): dates without a zone are read in it, and
 * `freshTimestamp()` is now in it. Like Laravel 11+, it comes from `APP_TIMEZONE`, by default UTC.
 */
export function getTimezone(): string {
    return timezone
}

/** Sets the time zone of `getTimezone`, Laravel's `config(['app.timezone' => ...])`. Throws `RangeError` for an unknown zone. */
export function setTimezone(zone: string): void {
    timezone = temporal.Now.zonedDateTimeISO(zone).timeZoneId
}

/** A `Date` as the wall time of its UTC fields, in the app time zone: drivers return `datetime` columns that way. */
function fromDate(value: Date): Temporal.ZonedDateTime {
    return temporal.PlainDateTime.from({
        year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate(),
        hour: value.getUTCHours(), minute: value.getUTCMinutes(), second: value.getUTCSeconds(), millisecond: value.getUTCMilliseconds(),
    }).toZonedDateTime(timezone)
}

/** `+07:00` from an offset in nanoseconds, or `+0700` without `colon`. */
function offsetString(nanoseconds: number, colon: boolean): string {
    const minutes = Math.round(nanoseconds / 60e9)
    const sign = minutes < 0 ? '-' : '+'

    return `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}${colon ? ':' : ''}${pad(Math.abs(minutes) % 60)}`
}

/**
 * Formats a date with PHP `date()` tokens, the format Laravel's `dateFormat` and `datetime:<format>`
 * casts use. Supported: `d D j l N S w z F m M n t L Y y a A g G h H i s u v e O P p T U c`; a
 * backslash escapes the next character. A `ZonedDateTime` is written in its own zone, a `Date` as its UTC
 * fields (see `asDateTime`).
 */
export function formatDate(value: Date | Temporal.ZonedDateTime, format: string): string {
    const date = value instanceof Date ? fromDate(value) : value
    const hours = date.hour
    const micro = date.millisecond * 1000 + date.microsecond
    const ordinal = (day: number): string => (day % 100 >= 11 && day % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th')
    const tokens: Record<string, () => string> = {
        d: () => pad(date.day),
        D: () => dayNames[date.dayOfWeek - 1]!.slice(0, 3),
        j: () => String(date.day),
        l: () => dayNames[date.dayOfWeek - 1]!,
        N: () => String(date.dayOfWeek),
        S: () => ordinal(date.day),
        w: () => String(date.dayOfWeek % 7),
        z: () => String(date.dayOfYear - 1),
        F: () => monthNames[date.month - 1]!,
        m: () => pad(date.month),
        M: () => monthNames[date.month - 1]!.slice(0, 3),
        n: () => String(date.month),
        t: () => String(date.daysInMonth),
        L: () => (date.inLeapYear ? '1' : '0'),
        Y: () => (date.year < 0 ? '-' : '') + pad(date.year, 4),
        y: () => pad(date.year % 100),
        a: () => (hours < 12 ? 'am' : 'pm'),
        A: () => (hours < 12 ? 'AM' : 'PM'),
        g: () => String(hours % 12 || 12),
        G: () => String(hours),
        h: () => pad(hours % 12 || 12),
        H: () => pad(hours),
        i: () => pad(date.minute),
        s: () => pad(date.second),
        u: () => pad(micro, 6),
        v: () => pad(date.millisecond, 3),
        e: () => date.timeZoneId,
        O: () => offsetString(date.offsetNanoseconds, false),
        P: () => offsetString(date.offsetNanoseconds, true),
        p: () => (date.offsetNanoseconds === 0 ? 'Z' : offsetString(date.offsetNanoseconds, true)),
        T: () => (date.offsetNanoseconds === 0 ? 'UTC' : offsetString(date.offsetNanoseconds, true)),
        U: () => String(Math.floor(date.epochMilliseconds / 1000)),
        c: () => formatDate(date, 'Y-m-d\\TH:i:sP'),
    }

    let result = ''

    for (let i = 0; i < format.length; i++) {
        const char = format[i]!

        if (char === '\\') {
            result += format[++i] ?? ''
        } else {
            result += tokens[char]?.() ?? char
        }
    }

    return result
}

/** A time zone for a written offset: `Z` is UTC, `+07`, `+0700` and `+07:00` are `+07:00`. */
function offsetZone(offset: string): string {
    if (offset.toUpperCase() === 'Z') {
        return 'UTC'
    }

    const digits = offset.slice(1).replace(':', '').padEnd(4, '0')

    return `${offset[0]}${digits.slice(0, 2)}:${digits.slice(2)}`
}

/** The `Symbol.toStringTag` of a Temporal object, also one from another Temporal implementation. */
function temporalTag(value: object): string | undefined {
    const tag = (value as { [Symbol.toStringTag]?: unknown })[Symbol.toStringTag]

    return typeof tag === 'string' && tag.startsWith('Temporal.') ? tag : undefined
}

/** Whether the value is a date and time: a `Date`, or a Temporal `ZonedDateTime`, `Instant`, `PlainDateTime` or `PlainDate`. */
export function isDateValue(value: unknown): value is Date | Temporal.ZonedDateTime | Temporal.Instant | Temporal.PlainDateTime | Temporal.PlainDate {
    if (value instanceof Date) {
        return true
    }

    const tag = typeof value === 'object' && value !== null ? temporalTag(value) : undefined

    return tag === 'Temporal.ZonedDateTime' || tag === 'Temporal.Instant' || tag === 'Temporal.PlainDateTime' || tag === 'Temporal.PlainDate'
}

/**
 * Laravel's `asDateTime`: a `ZonedDateTime` from any date value. Accepts Temporal objects (also from
 * another Temporal implementation), `Date`, a Unix timestamp in seconds, a `Y-m-d` date (start of day)
 * and ISO 8601 or SQL date-time strings. Values without a zone are read in the app time zone (`getTimezone`,
 * UTC by default); a written offset is kept (`+07:00` stays `+07:00`), like Carbon. A `Date` is read as the
 * wall time of its UTC fields, which is how drivers return `datetime` columns.
 */
export function asDateTime(value: unknown): Temporal.ZonedDateTime {
    if (value instanceof temporal.ZonedDateTime) {
        return value
    }

    if (value instanceof Date) {
        return fromDate(value)
    }

    if (typeof value === 'number' || typeof value === 'bigint' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()))) {
        return temporal.Instant.fromEpochMilliseconds(Math.round(Number(value) * 1000)).toZonedDateTimeISO(timezone)
    }

    if (typeof value === 'object' && value !== null) {
        const tag = temporalTag(value)
        const text = String(value)

        switch (tag) {
            case 'Temporal.ZonedDateTime': return temporal.ZonedDateTime.from(text)
            case 'Temporal.Instant': return temporal.Instant.from(text).toZonedDateTimeISO(timezone)
            case 'Temporal.PlainDateTime': return temporal.PlainDateTime.from(text).toZonedDateTime(timezone)
            case 'Temporal.PlainDate': return temporal.PlainDate.from(text).toZonedDateTime({ timeZone: timezone })
        }
    }

    if (typeof value === 'string') {
        const text = value.trim()

        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
            return temporal.PlainDate.from(text).toZonedDateTime({ timeZone: timezone })
        }

        if (text.includes('[')) {
            return temporal.ZonedDateTime.from(text)
        }

        const offset = /(Z|[+-]\d{2}(?::?\d{2})?)$/i.exec(text)

        if (offset !== null && /[T ]\d{2}:\d{2}/.test(text)) {
            // Like Carbon's parse, the date keeps the offset it was written with.
            return temporal.Instant.from(text).toZonedDateTimeISO(offsetZone(offset[1]!))
        }

        return temporal.PlainDateTime.from(text).toZonedDateTime(timezone)
    }

    throw new TypeError(`Cannot read ${String(value)} as a date`)
}

/** Laravel's `serializeDate` default (Carbon's `toJSON`): ISO 8601 in UTC with microseconds, `2026-12-20T14:18:26.000000Z`. */
export function serializeDate(date: Temporal.ZonedDateTime): string {
    return date.toInstant().toString({ smallestUnit: 'microsecond' })
}
