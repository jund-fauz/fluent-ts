/**
 * Internal helpers of {@link Collection}, copied from j-kompact 0.13.0 `src/Collection.ts` (same author and
 * licence, decision 0021). Not exported from the package.
 * @internal
 */
import { KObject, type KArray } from "@jund-fauz/j-kompact"

/** A field name (dotted path) or a callback that gives the value of an item. */
export type Retriever<T> = string | ((value: T, index: number) => unknown)

/** A callback of `KArray` methods: the value, its index and the array. */
export type ItemCallback<T, U> = (value: T, index: number, array: KArray<T>) => U

/** Whether the value is a plain object (not an array, not null). */
export function isPlain(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Laravel's `data_get`: reads a value with a dotted path (`'user.name'`). A key that has dots itself is tried
 * first. A `KObject` is read through its `object`. `fallback` when the path does not exist.
 */
export function dataGet(target: unknown, path: string | number | null | undefined, fallback?: unknown): any {
    if (path === null || path === undefined) {
        return target
    }

    const unwrap = (value: unknown): any => value instanceof KObject ? value.object : value
    let current = unwrap(target)

    if (current !== null && typeof current === 'object' && Object.hasOwn(current, path)) {
        return current[path] === undefined ? fallback : current[path]
    }

    for (const segment of String(path).split('.')) {
        if (current === null || typeof current !== 'object') {
            return fallback
        }

        current = unwrap(current[segment])

        if (current === undefined) {
            return fallback
        }
    }

    return current
}

/** Laravel's `valueRetriever`: a function `(value, index) => any` from a field name (dotted path) or a callback. */
export function valueRetriever<T>(retriever: Retriever<T>): (value: T, index: number) => any {
    return typeof retriever === 'function' ? retriever : (value: T) => dataGet(value, retriever)
}

/** Compares two values with `=`, `==`, `===`, `!=`, `<>`, `!==`, `<`, `>`, `<=` or `>=` (loose: JS `==`). */
export function compareOperator(left: any, operator: string, right: any): boolean {
    switch (operator) {
        case '=':
        case '==':
            return left == right
        case '!=':
        case '<>':
            return left != right
        case '===':
            return left === right
        case '!==':
            return left !== right
        case '<':
            return left < right
        case '>':
            return left > right
        case '<=':
            return left <= right
        case '>=':
            return left >= right
        default:
            throw new Error(`Invalid operator: ${operator}`)
    }
}

/**
 * Laravel's `operatorForWhere`: a callback as it is, `(key)` (truthy), `(key, value)` (`=`) or
 * `(key, operator, value)`. The number of arguments decides the form.
 */
export function operatorFilter(args: unknown[]): (item: any, index: number) => boolean {
    const [key, operator, value] = args

    if (typeof key === 'function') {
        return (item, index) => !!key(item, index)
    }

    if (args.length <= 1) {
        return item => !!dataGet(item, key as string)
    }

    if (args.length === 2) {
        return item => compareOperator(dataGet(item, key as string), '=', operator)
    }

    return item => compareOperator(dataGet(item, key as string), String(operator), value)
}

/** A test from `(callback)`, `(key)`, `(key, value)` or `(key, operator, value)`; no argument matches everything. */
export function filterArgs(args: unknown[]): (item: any, index: number) => boolean {
    return args.length === 0 ? () => true : operatorFilter(args)
}

/** Compares two values like PHP's `<=>`: `-1`, `0` or `1`. `null`/`undefined` go first. */
export function compare(left: any, right: any): number {
    if (left === right) {
        return 0
    }

    if (left === null || left === undefined) {
        return -1
    }

    if (right === null || right === undefined) {
        return 1
    }

    return left < right ? -1 : left > right ? 1 : 0
}

/** The key of a group, like a PHP array key: `true`/`false` become `1`/`0`, `null` an empty string. */
export function groupKey(value: unknown): string {
    return typeof value === 'boolean' ? String(+value) : value === null || value === undefined ? '' : String(value)
}

/** Whether `keys` is a list of keys (an array, a `Set`, ...), not one key. */
function isKeyList(keys: unknown): keys is Iterable<unknown> {
    return keys !== null && typeof keys === 'object' && typeof (keys as Iterable<unknown>)[Symbol.iterator] === 'function'
}

/** The keys of `except`/`only`: `null` (none given), a list, or the arguments themselves. */
export function keysOf(args: unknown[]): unknown[] | null {
    if (args.length === 1 && (args[0] === null || args[0] === undefined)) {
        return null
    }

    return args.length === 1 && isKeyList(args[0]) ? [...args[0]] : args
}
