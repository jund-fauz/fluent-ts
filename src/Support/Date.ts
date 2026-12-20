const pad = (value: number, length = 2): string => String(value).padStart(length, '0')

/**
 * Formats a date with PHP `date()` tokens, the format Laravel's `dateFormat` uses. Supported:
 * `Y y m n d j H G h g i s v u A a U`; a backslash escapes the next character. Dates are written in
 * UTC, Laravel's default `app.timezone`.
 */
export function formatDate(date: Date, format: string): string {
    const hours = date.getUTCHours()
    const tokens: Record<string, () => string> = {
        Y: () => String(date.getUTCFullYear()),
        y: () => pad(date.getUTCFullYear() % 100),
        m: () => pad(date.getUTCMonth() + 1),
        n: () => String(date.getUTCMonth() + 1),
        d: () => pad(date.getUTCDate()),
        j: () => String(date.getUTCDate()),
        H: () => pad(hours),
        G: () => String(hours),
        h: () => pad(hours % 12 || 12),
        g: () => String(hours % 12 || 12),
        i: () => pad(date.getUTCMinutes()),
        s: () => pad(date.getUTCSeconds()),
        v: () => pad(date.getUTCMilliseconds(), 3),
        u: () => pad(date.getUTCMilliseconds() * 1000, 6),
        A: () => (hours < 12 ? 'AM' : 'PM'),
        a: () => (hours < 12 ? 'am' : 'pm'),
        U: () => String(Math.floor(date.getTime() / 1000)),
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
