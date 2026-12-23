import { KArray, KObject } from "@jund-fauz/j-kompact"
import {
    compare, dataGet, filterArgs, groupKey, isPlain, keysOf, operatorFilter, valueRetriever, type ItemCallback, type Retriever,
} from "../collectionHelpers.ts"

/** The options of `sum`. */
type SumOptions = { needPrecision?: boolean }

/** A new collection of the same class as `source` (a `Models` stays `Models`), with `items`. */
function newLike<C extends Collection<any>>(source: C, items: Iterable<unknown>): C {
    const result = new (source.constructor as new () => C)()

    for (const item of items) {
        result.push(item)
    }

    return result
}

/** The items as a plain `KArray`, so that j-kompact's own value forms run on them (not the overrides here). */
function plainKArray<U>(items: Iterable<U>): KArray<U> {
    return KArray.from(items)
}

/**
 * Methods of `KArray` whose result is a collection of the same class. j-kompact 0.14.0 builds these results with
 * the constructor of `this` (decision 0021), so on a `Collection` (or `Models`) they are not plain `KArray`s.
 * Declarations only, no runtime code.
 */
export interface Collection<T> {
    map<U>(callbackfn: ItemCallback<T, U>): Collection<U>
    flatMap<U>(callbackfn: ItemCallback<T, U[] | U>): Collection<U>
    cut(start: number, end?: number | null): this
    cutAfter(value: T): this
    cutBefore(value: T): this
    cutBetween(fromAfter: T, untilBefore: T): this
    change(predicate: ItemCallback<T, boolean>): this
    deleteNull(): this
    clone(): this
    add(...data: T[]): this
    toSorted(compareFn?: (a: T, b: T) => number): this
    toReversed(): this
    with(index: number, value: T): this
    toSpliced(start: number, deleteCount?: number, ...items: T[]): this
    take(count: number): this
    take(offset: number, length?: number | null): this
    skip(count: number): this
    reject(callbackOrValue: ((value: T, index: number) => unknown) | unknown): this
    nth(step: number, offset?: number): this
    forPage(page: number, perPage: number): this
    takeUntil(valueOrCallback: unknown): this
    takeWhile(valueOrCallback: unknown): this
    skipUntil(valueOrCallback: unknown): this
    skipWhile(valueOrCallback: unknown): this
    shuffle(): this
    multiply(times: number): this
    diff(other: Iterable<unknown>): this
    intersect(other: Iterable<unknown>): this
    sortDesc(): this
    popMany(count: number): this
    shiftMany(count: number): this
    random(): T
    random(count: number): this
    whereInstanceOf(types: Function | Function[]): this
    chunk(size: number): Collection<this>
    sliding(size?: number, step?: number): Collection<this>
    split(groups: number): Collection<this>
    splitIn(groups: number): Collection<this>
    chunkWhile(callback: (value: T, index: number, chunk: this) => boolean): Collection<this>
    /** Laravel: a base collection, also on `Models`. */
    pad(size: number, value: T): Collection<T>
    zip(...others: Iterable<unknown>[]): Collection<Collection<unknown>>
    crossJoin(...others: Iterable<unknown>[]): Collection<Collection<unknown>>
    collapse(): Collection<any>
    flatten(depth?: number): Collection<any>
    indexes(): Collection<number>
}

/**
 * Laravel's `Illuminate\Support\Collection` (decision 0021): a `KArray` (j-kompact) with the methods that read a
 * field of each item (`pluck`, `where`, `groupBy`, `sortBy`, `sum('price')`, ...). Query results (`get`, `pluck`),
 * the `collection` casts and {@link collect} return it; model queries return its subclass `Models`.
 *
 * A field is a name, or a dotted path (`'author.name'`); most methods also take a callback `(value, index)`.
 * Values are compared loosely with JS `==` (PHP's `==` in Laravel), unless a method says strict.
 *
 * ⚠ `where`, `max` and `min` behave like Laravel, not like `KArray`'s 0.10.0 forms. Each ends with a "shadow"
 * overload in `KArray`'s shape so that a `Collection` stays assignable to `KArray`; called through a
 * `KArray`-typed reference, their type is `KArray`'s while the result is Laravel's (decision 0021).
 */
export class Collection<T> extends KArray<T> {
    /** A `Collection` from an array, an iterable or an array-like. */
    static override from<T, U = T>(arrayLikeOrIterable: ArrayLike<T> | Iterable<T>, mapfn?: (value: T, index: number) => U, thisArg?: unknown): Collection<U> {
        // Array.from builds the result with `this`, so only the type needs narrowing.
        return (mapfn ? super.from(arrayLikeOrIterable, mapfn, thisArg) : super.from(arrayLikeOrIterable)) as unknown as Collection<U>
    }

    // Filtering

    /** Laravel's `filter`: without a callback the falsy items are dropped. */
    override filter(predicate?: ItemCallback<T, unknown>): this {
        const test = (predicate ?? ((value: T) => !!value)) as ItemCallback<T, boolean>

        return super.filter(test) as unknown as this
    }

    /**
     * Laravel's `where`: all the items that match, as a new collection. `(key)` keeps the items whose field is
     * truthy, `(key, value)` compares with `==`, `(key, operator, value)` with `=`, `==`, `===`, `!=`, `<>`,
     * `!==`, `<`, `>`, `<=` or `>=`; a callback works like `filter`. See {@link firstWhere} for the first one.
     */
    override where(callback: (value: T, index: number) => unknown): this
    override where(key: string): this
    override where(key: string, value: unknown): this
    override where(key: string, operator: string, value: unknown): this
    /** @deprecated Only so that `Collection` stays a `KArray` in TypeScript (KArray's `where(key, val)`); never chosen by a call. */
    override where(key: string, val: T): T | undefined
    override where(...args: any[]): any {
        return this.filter(operatorFilter(args))
    }

    /** The items whose field is `===` the value. */
    whereStrict(key: string, value: unknown): this {
        return this.filter(item => dataGet(item, key) === value)
    }

    /** The items whose field is one of the values (`==`, or `===` with `strict`). */
    whereIn(key: string, values: Iterable<unknown>, strict = false): this {
        const list = [...values]

        return this.filter(item => list.some(value => strict ? dataGet(item, key) === value : dataGet(item, key) == value))
    }

    whereInStrict(key: string, values: Iterable<unknown>): this {
        return this.whereIn(key, values, true)
    }

    /** The items whose field is none of the values (`==`, or `===` with `strict`). */
    whereNotIn(key: string, values: Iterable<unknown>, strict = false): this {
        const list = [...values]

        return this.filter(item => !list.some(value => strict ? dataGet(item, key) === value : dataGet(item, key) == value))
    }

    whereNotInStrict(key: string, values: Iterable<unknown>): this {
        return this.whereNotIn(key, values, true)
    }

    /** The items whose field is between the two values (inclusive). */
    whereBetween(key: string, range: [unknown, unknown]): this {
        return this.filter(item => dataGet(item, key) >= (range[0] as any) && dataGet(item, key) <= (range[1] as any))
    }

    whereNotBetween(key: string, range: [unknown, unknown]): this {
        return this.filter(item => dataGet(item, key) < (range[0] as any) || dataGet(item, key) > (range[1] as any))
    }

    /** The items whose field is `null`/`undefined` (without `key`: the items themselves). */
    whereNull(key?: string): this {
        return this.filter(item => dataGet(item, key) == null)
    }

    whereNotNull(key?: string): this {
        return this.filter(item => dataGet(item, key) != null)
    }

    /**
     * Laravel's `except`: the collection without the items at these indexes (Laravel's keys), given as a list
     * or as arguments; `null` keeps all. ⚠ The indexes of the result are renumbered from 0.
     */
    override except(keys: Iterable<unknown> | null | undefined): this
    override except(...keys: unknown[]): this
    override except(...args: unknown[]): this {
        const keys = keysOf(args)

        if (keys === null) {
            return newLike(this, this)
        }

        const removed = new Set(keys.map(String))

        return newLike(this, Array.from(this).filter((_, index) => !removed.has(String(index))))
    }

    /**
     * Laravel's `unique`: a new collection with the first item of every distinct value (of the item, of a field,
     * or of a callback result), compared with `==` (`===` with `strict`). Falsy items are kept.
     */
    override unique(key?: Retriever<T> | null, strict = false): this {
        const get = key === null || key === undefined ? (value: T) => value : valueRetriever(key)
        const seen: unknown[] = []
        const strictSeen = new Set<unknown>()

        return newLike(this, Array.from(this).filter((item, index) => {
            const id = get(item, index)

            if (strict) {
                return strictSeen.has(id) ? false : !!strictSeen.add(id)
            }

            if (seen.some(each => each == id)) {
                return false
            }

            seen.push(id)

            return true
        }))
    }

    /** The items that appear more than once (every extra one), compared with `===` (of a field or callback result). */
    override duplicates(retriever?: Retriever<T> | null): this {
        if (retriever === null || retriever === undefined) {
            return super.duplicates() as unknown as this
        }

        const get = valueRetriever(retriever)
        const seen = new Set<unknown>()

        return this.filter((item, index) => {
            const id = get(item, index)

            return seen.has(id) ? true : (seen.add(id), false)
        })
    }

    // Finding

    /** The first item that matches, with the arguments of {@link where}; `undefined` when none does. */
    firstWhere(callback: (value: T, index: number) => unknown): T | undefined
    firstWhere(key: string): T | undefined
    firstWhere(key: string, value: unknown): T | undefined
    firstWhere(key: string, operator: string, value: unknown): T | undefined
    firstWhere(...args: unknown[]): T | undefined {
        return this.find(operatorFilter(args))
    }

    /** The first item that matches (callback, `(key)`, `(key, value)` or `(key, operator, value)`); throws when none does. */
    firstOrFail(...args: unknown[]): T {
        const at = this.findIndex(filterArgs(args))

        if (at < 0) {
            throw new Error('Item not found.')
        }

        return this[at] as T
    }

    /** The only item that matches (arguments of {@link firstOrFail}); throws when none or more than one does. */
    sole(...args: unknown[]): T {
        const found = Array.from(this).filter(filterArgs(args))

        if (found.length === 0) {
            throw new Error('Item not found.')
        }

        if (found.length > 1) {
            throw new Error(`${found.length} items found.`)
        }

        return found[0] as T
    }

    /** Whether more than one item matches (arguments of {@link firstOrFail}). */
    hasMany(...args: unknown[]): boolean {
        return Array.from(this).filter(filterArgs(args)).length > 1
    }

    /** Whether exactly one item matches (arguments of {@link firstOrFail}). */
    hasSole(...args: unknown[]): boolean {
        return Array.from(this).filter(filterArgs(args)).length === 1
    }

    /**
     * Whether an item matches: a value (`==`), a callback, `(key, value)` or `(key, operator, value)`.
     */
    override contains(callback: (value: T, index: number) => unknown): boolean
    override contains(value: unknown): boolean
    override contains(key: string, value: unknown): boolean
    override contains(key: string, operator: string, value: unknown): boolean
    override contains(...args: unknown[]): boolean {
        if (args.length === 1 && typeof args[0] !== 'function') {
            return super.contains(args[0])
        }

        return this.some(filterArgs(args))
    }

    /** Like {@link contains}, but a value (and `(key, value)`) is compared with `===`. */
    override containsStrict(callback: (value: T, index: number) => unknown): boolean
    override containsStrict(value: unknown): boolean
    override containsStrict(key: string, value: unknown): boolean
    override containsStrict(...args: unknown[]): boolean {
        if (args.length === 1 && typeof args[0] !== 'function') {
            return super.containsStrict(args[0])
        }

        if (args.length === 2) {
            return this.some(item => dataGet(item, args[0] as string) === args[1])
        }

        return this.some(filterArgs(args))
    }

    /** The opposite of {@link contains}. */
    override doesntContain(callback: (value: T, index: number) => unknown): boolean
    override doesntContain(value: unknown): boolean
    override doesntContain(key: string, value: unknown): boolean
    override doesntContain(key: string, operator: string, value: unknown): boolean
    override doesntContain(...args: unknown[]): boolean {
        return !(this.contains as (...args: unknown[]) => boolean)(...args)
    }

    /** Whether every item matches: `(key, value)`, `(key, operator, value)`, `(key)` (truthy) or a callback. */
    everyWhere(...args: unknown[]): boolean {
        return this.every(filterArgs(args))
    }

    // Aggregates

    /**
     * The sum of the items, of a field (dotted path) of each item, or of a callback's results (`null` counts as 0).
     * With `{ needPrecision: true }` the sum is exact (big.js, in j-kompact) and a decimal string.
     */
    override sum(): number
    override sum(options: { needPrecision: true }): string
    override sum(options: { needPrecision?: false }): number
    override sum(retriever: Retriever<T> | null | undefined, options?: { needPrecision?: false }): number
    override sum(retriever: Retriever<T> | null | undefined, options: { needPrecision: true }): string
    override sum(retriever?: Retriever<T> | SumOptions | null, options?: SumOptions): number | string {
        if (isPlain(retriever)) {
            options = retriever
            retriever = undefined
        }

        const values = retriever === null || retriever === undefined
            ? plainKArray(this)
            : plainKArray(Array.from(this, (item, index) => valueRetriever(retriever as Retriever<T>)(item, index) ?? 0))

        return options?.needPrecision ? values.sum({ needPrecision: true }) : values.sum()
    }

    /**
     * Laravel's `max`: the largest item, field (dotted path) or callback result, ignoring `null`/`undefined`;
     * `null` when there is none.
     */
    override max(): T | null
    override max(retriever: Retriever<T>): any
    /** @deprecated Only so that `Collection` stays a `KArray` in TypeScript (KArray's `max()`); never chosen by a call. */
    override max(): number
    override max(...args: any[]): any {
        const retriever = args[0] as Retriever<T> | null | undefined
        const values = this.valuesOf(retriever)

        return values.length ? values.reduce((largest, value) => compare(value, largest) > 0 ? value : largest) : null
    }

    /**
     * Laravel's `min`: the smallest item, field (dotted path) or callback result, ignoring `null`/`undefined`;
     * `null` when there is none.
     */
    override min(): T | null
    override min(retriever: Retriever<T>): any
    /** @deprecated Only so that `Collection` stays a `KArray` in TypeScript (KArray's `min()`); never chosen by a call. */
    override min(): number
    override min(...args: any[]): any {
        const retriever = args[0] as Retriever<T> | null | undefined
        const values = this.valuesOf(retriever)

        return values.length ? values.reduce((smallest, value) => compare(value, smallest) < 0 ? value : smallest) : null
    }

    /** The average of the items, a field or callback results; `null` values are ignored; `null` when empty. */
    override avg(retriever?: Retriever<T> | null): number | null {
        return retriever === null || retriever === undefined ? super.avg() : plainKArray(this.valuesOf(retriever)).avg()
    }

    override average(retriever?: Retriever<T> | null): number | null {
        return this.avg(retriever)
    }

    /** The median of the items, a field or callback results; `null` when there are none. */
    override median(retriever?: Retriever<T> | null): number | null {
        return retriever === null || retriever === undefined ? super.median() : plainKArray(this.valuesOf(retriever)).median()
    }

    /**
     * The value(s) that appear most often (of the items, a field or callback results), as a plain `KArray` of
     * values (Laravel: an array); `null` when there are none.
     */
    override mode(retriever?: Retriever<T> | null): KArray<any> | null {
        return retriever === null || retriever === undefined ? super.mode() : plainKArray(this.valuesOf(retriever)).mode()
    }

    /** How often each value (of the item, a field or callback result) appears, keyed by the value. */
    override countBy(retriever?: Retriever<T> | null): KObject<number> {
        if (retriever === null || retriever === undefined) {
            return super.countBy()
        }

        return plainKArray(Array.from(this, (item, index) => groupKey(valueRetriever(retriever)(item, index)))).countBy()
    }

    // Grouping

    /**
     * The items grouped by a field (dotted path) or callback result: a `KObject` of collections. With
     * `{ preserveKeys: true }` each group is a `KObject` keyed by the item's index.
     */
    groupBy(retriever: Retriever<T>): KObject<this>
    groupBy(retriever: Retriever<T>, options: { preserveKeys: true }): KObject<KObject<T>>
    groupBy(retriever: Retriever<T>, options?: { preserveKeys?: boolean }): KObject<this> | KObject<KObject<T>>
    groupBy(retriever: Retriever<T>, options: { preserveKeys?: boolean } = {}): KObject<this> | KObject<KObject<T>> {
        const get = valueRetriever(retriever)
        const groups: Record<string, T[]> = {}
        const keyed: Record<string, Record<string, T>> = {}

        this.forEach((item, index) => {
            const key = groupKey(get(item, index))

            if (options.preserveKeys) {
                (keyed[key] ??= {})[index] = item
            } else {
                (groups[key] ??= []).push(item)
            }
        })

        return options.preserveKeys
            ? new KObject(Object.fromEntries(Object.entries(keyed).map(([key, group]) => [key, new KObject(group)])))
            : new KObject(Object.fromEntries(Object.entries(groups).map(([key, group]) => [key, newLike(this, group)])))
    }

    /** The items keyed by a field (dotted path) or callback result: a `KObject` (the last item wins). */
    keyBy(retriever: Retriever<T>): KObject<T> {
        const get = valueRetriever(retriever)
        const result: Record<string, T> = {}

        this.forEach((item, index) => {
            result[groupKey(get(item, index))] = item
        })

        return new KObject(result)
    }

    /** The values of a field (dotted path) of each item; with `keyField`, a `KObject` keyed by that field. */
    pluck(field: string): Collection<any>
    pluck(field: string, keyField: string): KObject<any>
    pluck(field: string, keyField?: string): Collection<any> | KObject<any> {
        if (keyField === undefined) {
            return newLike(this as Collection<any>, Array.from(this, item => dataGet(item, field)))
        }

        const result: Record<string, unknown> = {}

        this.forEach(item => {
            result[groupKey(dataGet(item, keyField))] = dataGet(item, field)
        })

        return new KObject(result)
    }

    /** Two collections: the items that pass the test and the items that do not (arguments of {@link firstOrFail}). */
    partition(...args: unknown[]): Collection<this> {
        const test = filterArgs(args)
        const passed: T[] = []
        const failed: T[] = []

        this.forEach((item, index) => (test(item, index) ? passed : failed).push(item))

        return Collection.from([newLike(this, passed), newLike(this, failed)])
    }

    /**
     * Laravel's `implode`: with a callback, or when the first item is an object, joins a field (dotted path) or
     * callback result of each item with `glue`; otherwise joins the items with the first argument.
     */
    override implode(valueOrGlue?: Retriever<T> | null, glue?: string | null): string {
        if (typeof valueOrGlue === 'function') {
            return Array.from(this, valueOrGlue).join(glue ?? '')
        }

        const first = this[0]

        if (first !== null && typeof first === 'object') {
            return Array.from(this, item => dataGet(item, valueOrGlue)).join(glue ?? '')
        }

        return super.implode(valueOrGlue ?? '')
    }

    // Sorting

    /**
     * A new collection sorted by a field (dotted path), a callback result, or a list of `[field, 'asc' | 'desc']`
     * rules. Values are compared with `<`/`>`; `null` goes first. The sort is stable.
     */
    sortBy(retriever: Retriever<T> | Array<[string, 'asc' | 'desc'] | string>, descending = false): this {
        const rules: Array<[(value: T, index: number) => unknown, number]> = Array.isArray(retriever)
            ? retriever.map(rule => Array.isArray(rule) ? [valueRetriever<T>(rule[0]), rule[1] === 'desc' ? -1 : 1] : [valueRetriever<T>(rule), 1])
            : [[valueRetriever(retriever), descending ? -1 : 1]]
        const pairs = Array.from(this, (item, index) => ({ item, keys: rules.map(([get]) => get(item, index)) }))

        pairs.sort((left, right) => {
            for (let i = 0; i < rules.length; i++) {
                const result = compare(left.keys[i], right.keys[i]) * rules[i]![1]

                if (result) {
                    return result
                }
            }

            return 0
        })

        return newLike(this, pairs.map(pair => pair.item))
    }

    sortByDesc(retriever: Retriever<T>): this {
        return this.sortBy(retriever, true)
    }

    // Internals

    /** The items (or their field / callback results), without `null`/`undefined`. */
    protected valuesOf(retriever?: Retriever<T> | null): unknown[] {
        const get = retriever === null || retriever === undefined ? (value: T) => value : valueRetriever(retriever)

        return Array.from(this, get).filter(value => value !== null && value !== undefined)
    }
}

/**
 * Laravel's `collect()`: a {@link Collection} of the items. `null`/`undefined` give an empty one, and a string
 * is one item (not its characters).
 */
export function collect<T>(items?: Iterable<T> | ArrayLike<T> | null): Collection<T> {
    if (items === null || items === undefined) {
        return new Collection<T>()
    }

    return typeof items === 'string' ? Collection.from([items as T]) : Collection.from(items)
}
