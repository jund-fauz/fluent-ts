import { KArray, KObject } from "@jund-fauz/j-kompact"
import type { Builder } from "./Builder.ts"
import { ModelNotFoundException } from "./Exceptions.ts"
import type { Model } from "./Model.ts"
import type { PlainSetting } from "../Query/Builder.ts"

/**
 * What a model query returns for a list: `Models`, or a plain array when `FluentConfig` declares
 * `returnPlainObject: true` (narrow with `instanceof Models` when it is declared `boolean`).
 */
export type ModelsResult<T extends Model> = [PlainSetting] extends [true] ? T[]
    : [PlainSetting] extends [false] ? Models<T>
    : Models<T> | T[]

type Predicate<M> = (value: M, index: number, array: M[]) => unknown

const operatorTests: Record<string, (left: any, right: any) => boolean> = {
    '=': (left, right) => String(left) === String(right),
    '==': (left, right) => String(left) === String(right),
    '===': (left, right) => left === right,
    '!=': (left, right) => String(left) !== String(right),
    '<>': (left, right) => String(left) !== String(right),
    '!==': (left, right) => left !== right,
    '<': (left, right) => left < right,
    '>': (left, right) => left > right,
    '<=': (left, right) => left <= right,
    '>=': (left, right) => left >= right,
}

/** Like PHP's `==` for keys: `1` and `'1'` are the same key. */
const sameKey = (left: unknown, right: unknown): boolean => left === right
    || (left !== null && left !== undefined && right !== null && right !== undefined && String(left) === String(right))

const keyOf = (value: unknown): unknown => value !== null && typeof value === 'object' && typeof (value as Model).getKey === 'function'
    ? (value as Model).getKey()
    : value

/** A model's key as a dictionary key; like a PHP array key, `1` and `'1'` are the same one. */
const dictionaryKey = (model: Model): string => String(model.getKey() ?? '')

/**
 * Laravel's `Illuminate\Database\Eloquent\Collection`: a `KArray` of models (decision 0020). Queries return it
 * where Laravel returns an Eloquent Collection, unless `returnPlainObject` asks for plain arrays.
 *
 * ⚠ Methods that Laravel's Eloquent Collection overrides but that `Array` or `KArray` already define
 * (`unique`, `except`) keep the `Array`/`KArray` behaviour here, see the decision note. `find` is the one
 * approved override: a callback behaves as `Array.prototype.find`, anything else is a primary key.
 */
export class Models<M extends Model = Model> extends KArray<M> {
    /** `Models` of `items`; the array itself is not kept. */
    static fromModels<T extends Model>(items: Iterable<T>): Models<T> {
        const models = new Models<T>()

        for (const item of items) {
            models.push(item)
        }

        return models
    }

    // Finding

    /**
     * With a callback it is `Array.prototype.find` (the model, or `undefined`). Otherwise Laravel's `find`:
     * a primary key (or a model) gives the model with that key, or `defaultValue` (`null`, like
     * `Builder.find`, not `undefined`); an array of keys gives the `Models` with those keys, in this order.
     */
    override find<S extends M>(predicate: (value: M, index: number, array: M[]) => value is S, thisArg?: unknown): S | undefined
    override find(predicate: Predicate<M>, thisArg?: unknown): M | undefined
    override find(ids: unknown[]): Models<M>
    override find<D = null>(id: unknown, defaultValue?: D): M | D
    override find(key: unknown, second?: unknown): unknown {
        if (typeof key === 'function') {
            return super.find(key as Predicate<M>, second)
        }

        if (Array.isArray(key)) {
            if (key.length === 0) {
                return new Models<M>()
            }

            const wanted = new Set(key.map(each => String(keyOf(each) ?? '')))

            return Models.fromModels(this.filterModels(model => wanted.has(dictionaryKey(model))))
        }

        const id = keyOf(key)

        return this.filterModels(model => sameKey(model.getKey(), id))[0] ?? (second === undefined ? null : second)
    }

    /** Like {@link find}, but throws `ModelNotFoundException` when a key is missing. */
    findOrFail(ids: unknown[]): Models<M>
    findOrFail(id: unknown): M
    findOrFail(key: unknown): M | Models<M> {
        const result = this.find(key as unknown[])

        if (Array.isArray(key)) {
            if ((result as Models<M>).length === new Set(key.map(each => String(keyOf(each)))).size) {
                return result as Models<M>
            }
        } else if ((result as unknown as M | null) !== null) {
            return result as unknown as M
        }

        const exception = new ModelNotFoundException()
        const first = this[0]

        if (first === undefined) {
            throw exception
        }

        const found = new Set(Array.isArray(key) ? (result as Models<M>).modelKeys().map(String) : [])
        const missing = Array.isArray(key) ? [...new Set(key.map(keyOf))].filter(each => !found.has(String(each))) : [keyOf(key)]

        throw exception.setModel(first.constructor.name, missing)
    }

    /** The primary key of each model. */
    modelKeys(): unknown[] {
        return Array.from(this, model => model.getKey())
    }

    /** The models by primary key, like Laravel's `getDictionary`. ⚠ A `KObject`: JS orders integer-like keys ascending. */
    getDictionary(items?: Iterable<M>): KObject<M> {
        return new KObject<M>(Object.fromEntries(this.dictionaryOf(items ?? this)))
    }

    // Query

    /**
     * Models fetched again by key, in this order; models that no longer exist are left out. ⚠ Relations
     * come in phase 5: `withRelations` is accepted for compatibility and ignored for now.
     */
    async fresh(withRelations?: string | string[]): Promise<Models<M>> {
        void withRelations

        if (this.length === 0) {
            return new Models<M>()
        }

        const found = await this.toQueryOf(this[0]!).get()
        const fresh = new Map<string, M>()

        for (const model of found) {
            fresh.set(dictionaryKey(model), model)
        }

        const result = new Models<M>()

        for (const model of this) {
            const again = model.exists ? fresh.get(dictionaryKey(model)) : undefined

            if (again !== undefined) {
                result.push(again)
            }
        }

        return result
    }

    /** A query for these models (`where key in (...)`). Throws when empty or when the models are of several classes. */
    toQuery(): Builder<M> {
        const first = this[0]

        if (first === undefined) {
            throw new Error('Unable to create query for empty collection.')
        }

        return this.toQueryOf(first)
    }

    // Serialization

    makeVisible(...attributes: (string | string[])[]): this {
        return this.eachModel(model => model.makeVisible(...attributes))
    }

    makeHidden(...attributes: (string | string[])[]): this {
        return this.eachModel(model => model.makeHidden(...attributes))
    }

    mergeVisible(visible: string[]): this {
        return this.eachModel(model => model.mergeVisible(visible))
    }

    mergeHidden(hidden: string[]): this {
        return this.eachModel(model => model.mergeHidden(hidden))
    }

    setVisible(visible: string[]): this {
        return this.eachModel(model => model.setVisible(visible))
    }

    setHidden(hidden: string[]): this {
        return this.eachModel(model => model.setHidden(hidden))
    }

    append(...attributes: (string | string[])[]): this {
        return this.eachModel(model => model.append(...attributes))
    }

    setAppends(appends: string[]): this {
        return this.eachModel(model => model.setAppends(appends))
    }

    withoutAppends(): this {
        return this.eachModel(model => model.withoutAppends())
    }

    /** Each model's `toArray()`, as a plain array. */
    override toArray(): Record<string, unknown>[] {
        return Array.from(this, model => model.toArray())
    }

    /** Called by `JSON.stringify`. */
    toJSON(): Record<string, unknown>[] {
        return this.toArray()
    }

    // By primary key

    /**
     * With a callback, whether any model passes it. With a model, whether this has that row. With one other
     * argument, whether a model has that primary key. With two (`attribute`, `value`) or three
     * (`attribute`, `operator`, `value`), whether a model's attribute matches (`=`, `!=`, `<>`, `<`, `>`, `<=`, `>=`).
     */
    override contains(callback: Predicate<M>): boolean
    override contains(model: M): boolean
    override contains(key: unknown): boolean
    override contains(attribute: string, value: unknown): boolean
    override contains(attribute: string, operator: string, value: unknown): boolean
    override contains(key: unknown, ...rest: unknown[]): boolean {
        if (rest.length > 0) {
            const [operator, value] = rest.length === 1 ? ['=', rest[0]] : [String(rest[0]), rest[1]]
            const test = operatorTests[operator]

            if (test === undefined) {
                throw new TypeError(`Unsupported operator [${operator}].`)
            }

            return this.some(model => test(model.getAttribute(String(key)), value))
        }

        if (typeof key === 'function') {
            return this.some(key as Predicate<M>)
        }

        if (key !== null && typeof key === 'object' && typeof (key as Model).getKey === 'function') {
            return this.some(model => model.is(key as Model))
        }

        return this.some(model => sameKey(model.getKey(), key))
    }

    override doesntContain(callback: Predicate<M>): boolean
    override doesntContain(model: M): boolean
    override doesntContain(key: unknown): boolean
    override doesntContain(attribute: string, value: unknown): boolean
    override doesntContain(attribute: string, operator: string, value: unknown): boolean
    override doesntContain(...args: unknown[]): boolean {
        return !(this.contains as (...args: unknown[]) => boolean)(...args)
    }

    /** The models whose primary key is not among the keys of `items`. */
    override diff(items: Iterable<M>): Models<M> {
        const dictionary = new Map(this.dictionaryOf(items))

        return Models.fromModels(this.filterModels(model => !dictionary.has(dictionaryKey(model))))
    }

    /** The models whose primary key is among the keys of `items`. */
    override intersect(items: Iterable<M>): Models<M> {
        const dictionary = new Map(this.dictionaryOf(items))

        return Models.fromModels(this.filterModels(model => dictionary.has(dictionaryKey(model))))
    }

    /** The models with these primary keys (`null` or no argument: all of them), one per key. */
    only(keys?: unknown | unknown[] | null): Models<M> {
        if (keys === null || keys === undefined) {
            return Models.fromModels(this)
        }

        const wanted = new Set([keys].flat().map(each => String(keyOf(each) ?? '')))

        return Models.fromModels([...this.dictionaryOf(this).values()].filter(model => wanted.has(dictionaryKey(model))))
    }

    /** These models plus `items`, one per primary key: a later model replaces an earlier one with the same key. */
    merge(items: Iterable<M>): Models<M> {
        const dictionary = this.dictionaryOf(this)

        for (const item of items) {
            dictionary.set(dictionaryKey(item), item)
        }

        return Models.fromModels(dictionary.values())
    }

    // Internals

    protected eachModel(callback: (model: M) => unknown): this {
        for (const model of this) {
            callback(model)
        }

        return this
    }

    /** `Array.prototype.filter` without `Symbol.species`: a plain array. */
    protected filterModels(test: (model: M) => boolean): M[] {
        const result: M[] = []

        for (const model of this) {
            if (test(model)) {
                result.push(model)
            }
        }

        return result
    }

    /** Insertion order is kept (a plain object would sort integer-like keys); a later model replaces an earlier one. */
    protected dictionaryOf(items: Iterable<M>): Map<string, M> {
        const dictionary = new Map<string, M>()

        for (const item of items) {
            dictionary.set(dictionaryKey(item), item)
        }

        return dictionary
    }

    protected toQueryOf(first: M): Builder<M> {
        const type = first.constructor

        if (this.some(model => !(model instanceof type))) {
            throw new Error('Unable to create query for collection with mixed types.')
        }

        return first.newQueryWithoutScopes().whereKey(this.modelKeys()) as Builder<M>
    }
}
