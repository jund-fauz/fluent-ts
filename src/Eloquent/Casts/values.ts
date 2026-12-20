import { Encrypter } from "../../Support/Encrypter.ts"
import { BunHasher, type Hasher } from "../../Support/Hasher.ts"
import type { EnumLike } from "./CastsAttributes.ts"

/** The leading number of a string, as PHP reads it (`"12abc"` is 12, `"1e3"` is 1000, `"abc"` is 0). */
function leadingNumber(value: string): number {
    const match = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(value)

    return match === null ? 0 : Number(match[0])
}

/** PHP's `(int)`. */
export function toInt(value: unknown): number {
    if (typeof value === 'boolean') {
        return value ? 1 : 0
    }

    const number = typeof value === 'string' ? leadingNumber(value) : Number(value)

    return Number.isFinite(number) ? Math.trunc(number) : 0
}

/** Laravel's `fromFloat`: `'Infinity'`, `'-Infinity'` and `'NaN'` are read as such, otherwise PHP's `(float)`. */
export function toFloat(value: unknown): number {
    switch (value) {
        case 'Infinity': return Infinity
        case '-Infinity': return -Infinity
        case 'NaN': return NaN
    }

    if (typeof value === 'boolean') {
        return value ? 1 : 0
    }

    return typeof value === 'string' ? leadingNumber(value) : Number(value)
}

/** PHP's `(bool)`: `false`, `0`, `''`, `'0'` and an empty array are false; `'false'` and `'0.0'` are true. */
export function toBool(value: unknown): boolean {
    if (Array.isArray(value)) {
        return value.length > 0
    }

    return !(value === false || value === 0 || value === 0n || value === '' || value === '0' || value === null || value === undefined || Number.isNaN(value))
}

/** PHP's `(string)`. */
export function toText(value: unknown): string {
    if (typeof value === 'boolean') {
        return value ? '1' : ''
    }

    // PHP writes floats with `precision` 14: 0.1 + 0.2 is "0.3".
    if (typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value)) {
        return String(Number(value.toPrecision(14)))
    }

    return String(value)
}

/** The digits of a decimal number without exponent: `1e-7` becomes `0.0000001`. */
function plainDecimal(text: string): string {
    const match = /^([+-]?)(\d*)(?:\.(\d*))?[eE]([+-]?\d+)$/.exec(text)

    if (match === null) {
        return text
    }

    const [, sign, whole = '', fraction = '', exponent] = match
    const digits = whole + fraction
    const point = whole.length + Number(exponent)

    if (point <= 0) {
        return `${sign}0.${'0'.repeat(-point)}${digits}`
    }

    return point >= digits.length
        ? `${sign}${digits}${'0'.repeat(point - digits.length)}`
        : `${sign}${digits.slice(0, point)}.${digits.slice(point)}`
}

/**
 * Laravel's `asDecimal`: the value as a string with exactly `decimals` digits after the point, rounded
 * half up (away from zero) on the decimal digits, without floating point errors.
 */
export function asDecimal(value: unknown, decimals: number): string {
    const text = plainDecimal(typeof value === 'number' ? String(value) : String(value).trim())
    const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text)

    if (match === null || (match[2] === '' && (match[3] ?? '') === '')) {
        throw new RangeError(`Unable to cast value to a decimal: ${String(value)}`)
    }

    const sign = match[1] === '-' ? '-' : ''
    const fraction = (match[3] ?? '').padEnd(decimals + 1, '0')
    let digits = (match[2] || '0') + fraction.slice(0, decimals)

    if (Number(fraction[decimals]) >= 5) {
        const chars = digits.split('')
        let i = chars.length - 1

        while (i >= 0 && chars[i] === '9') {
            chars[i--] = '0'
        }

        if (i < 0) {
            chars.unshift('1')
        } else {
            chars[i] = String(Number(chars[i]) + 1)
        }

        digits = chars.join('')
    }

    const whole = digits.slice(0, digits.length - decimals).replace(/^0+(?=\d)/, '')
    const result = decimals > 0 ? `${whole}.${digits.slice(digits.length - decimals)}` : whole

    return /^[0.]+$/.test(result) ? result : sign + result
}

/** A plain object with the keys `0` to `n - 1` in order is a list for PHP, so `json_encode` writes an array. */
function phpList(value: unknown): unknown {
    if (typeof value !== 'object' || value === null || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
        return value
    }

    const keys = Object.keys(value)

    return keys.length > 0 && keys.every((key, index) => key === String(index)) ? Object.values(value) : value
}

/**
 * Laravel's `asJson` (PHP's `json_encode` with its default flags): `/` is written as `\/` and non-ASCII
 * characters as `\uXXXX`, so the stored text is the same as Laravel's. `unicode` keeps non-ASCII as it
 * is (`JSON_UNESCAPED_UNICODE`, the `json:unicode` cast).
 */
export function asJson(value: unknown, unicode = false): string {
    const json = JSON.stringify(value, (_key, each) => phpList(each)).replace(/\//g, '\\/')

    return unicode ? json : json.replace(/[\u0080-\uffff]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

/** Laravel's `fromJson`: a JSON string decoded (`null` when invalid, like `json_decode`); a value the driver already decoded (pg `json`) is kept. */
export function fromJson(value: unknown): unknown {
    if (typeof value !== 'string') {
        return value
    }

    try {
        return JSON.parse(value)
    } catch {
        return null
    }
}

/** The values a TypeScript enum holds; a numeric enum's reverse mapping (`Enum[0] === 'Name'`) is left out. */
function enumValues(enumObject: EnumLike): (string | number)[] {
    return Object.entries(enumObject)
        .filter(([key, value]) => !(typeof value === 'string' && typeof enumObject[value] === 'number' && /^-?\d+(\.\d+)?$/.test(key)))
        .map(([, value]) => value)
}

/**
 * Laravel's `BackedEnum::from`: the enum value for a stored value (`'1'` from the database is `1` of a
 * numeric enum). Throws `RangeError` (PHP's `ValueError`) for a value the enum does not have.
 */
export function enumFrom(enumObject: EnumLike, value: unknown): string | number {
    const values = enumValues(enumObject)
    const found = values.find(each => each === value || (typeof each === 'number' && typeof value === 'string' && value.trim() !== '' && Number(value) === each))

    if (found === undefined) {
        throw new RangeError(`${JSON.stringify(value)} is not a valid backing value for enum ${enumName(enumObject)}`)
    }

    return found
}

function enumName(enumObject: EnumLike): string {
    return `{${enumValues(enumObject).map(each => JSON.stringify(each)).join(', ')}}`
}

let encrypter: Encrypter | undefined

/** The encrypter of the `encrypted` casts: set with `Model.encryptUsing`, otherwise Laravel's environment (`APP_KEY`). */
export function currentEncrypter(): Encrypter {
    return encrypter ??= Encrypter.fromEnv()
}

export function encryptUsing(value: Encrypter | undefined): void {
    encrypter = value
}

/** PHP's `===`: arrays (JSON values) must have the same keys in the same order. */
export function strictEquals(a: unknown, b: unknown): boolean {
    return typeof a === 'object' && a !== null && typeof b === 'object' && b !== null ? JSON.stringify(a) === JSON.stringify(b) : a === b
}

let hasher: Hasher | undefined

/** The hasher of the `hashed` cast: set with `Model.hashUsing`, otherwise Laravel's environment (`HASH_DRIVER`, `BCRYPT_ROUNDS`). */
export function currentHasher(): Hasher {
    return hasher ??= BunHasher.fromEnv()
}

export function hashUsing(value: Hasher | undefined): void {
    hasher = value
}

/** Laravel's `Arr::set` on a decoded JSON value: missing or scalar steps of the `.` path become objects. */
export function setPath(target: unknown, path: string, value: unknown): Record<string, unknown> | unknown[] {
    const root = (typeof target === 'object' && target !== null ? target : {}) as Record<string, unknown>
    const keys = path.split('.')
    let container: Record<string, unknown> = root

    for (const key of keys.slice(0, -1)) {
        const next = container[key]

        if (typeof next !== 'object' || next === null) {
            container[key] = {}
        }

        container = container[key] as Record<string, unknown>
    }

    container[keys.at(-1)!] = value

    return root
}

/** Deep equality for decoded JSON values, PHP's `==` on arrays. */
export function jsonEquals(a: unknown, b: unknown): boolean {
    if (a === b) {
        return true
    }

    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) {
        return false
    }

    const aKeys = Object.keys(a)
    const bKeys = Object.keys(b)

    return aKeys.length === bKeys.length
        && aKeys.every(key => Object.hasOwn(b, key) && jsonEquals((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}
