import type { Row } from "../../Database/Driver.ts"
import { Str } from "../../Support/Str.ts"

/** An accessor: gets the stored value (or `null`) and all raw attributes. */
export type AttributeGetter<TGet> = (value: any, attributes: Row) => TGet

/** A mutator: returns the value to store, or a plain object to set several attributes. */
export type AttributeSetter<TSet> = (value: TSet, attributes: Row) => unknown

/**
 * Laravel's `Illuminate\Database\Eloquent\Casts\Attribute`. Return it from a method marked with
 * `@attribute`, named after the attribute in camelCase:
 *
 * ```ts
 * @attribute protected firstName() {
 *     return Attribute.make({ get: value => ucfirst(value), set: value => value.toLowerCase() })
 * }
 * ```
 */
export class Attribute<TGet = unknown, TSet = never> {
    /** Whether a scalar result is cached too (`shouldCache`); objects are cached unless `withoutObjectCaching`. */
    withCaching = false
    withObjectCaching = true

    constructor(readonly get?: AttributeGetter<TGet>, readonly set?: AttributeSetter<TSet>) {}

    static make<TGet = unknown, TSet = never>({ get, set }: { get?: AttributeGetter<TGet>; set?: AttributeSetter<TSet> }): Attribute<TGet, TSet> {
        return new Attribute(get, set)
    }

    static get<TGet>(get: AttributeGetter<TGet>): Attribute<TGet, never> {
        return new Attribute(get)
    }

    static set<TSet>(set: AttributeSetter<TSet>): Attribute<unknown, TSet> {
        return new Attribute<unknown, TSet>(undefined, set)
    }

    /** Recomputes an object result on every read instead of caching it. */
    withoutObjectCaching(): this {
        this.withObjectCaching = false

        return this
    }

    /** Caches the result, also a scalar one, until the attribute is set. */
    shouldCache(): this {
        this.withCaching = true

        return this
    }
}

/** `@attribute` methods and the attribute each one is for. */
const attributeMethods = new WeakMap<Function, string>()

type AttributeMethod<This, A> = (this: This) => A
type AttributeDecorator = <This, A extends Attribute<any, never>>(method: AttributeMethod<This, A>, context: ClassMethodDecoratorContext<This, AttributeMethod<This, A>>) => void

/**
 * Marks a method as an attribute accessor/mutator, Laravel's `protected function firstName(): Attribute`
 * (decision 0017). ⚠ Laravel finds these methods by their `Attribute` return type, which JavaScript
 * cannot read at runtime, so they are marked with this decorator.
 *
 * - `@attribute firstName()` is for `first_name` (the method name in snake_case, like Laravel).
 * - `@attribute('name') nameAttribute()` names the attribute, for a one-word column whose
 *   `declare name: string` would clash with a method called `name`.
 */
export function attribute(name: string): AttributeDecorator
export function attribute<This, A extends Attribute<any, never>>(method: AttributeMethod<This, A>, context: ClassMethodDecoratorContext<This, AttributeMethod<This, A>>): void
export function attribute(...args: unknown[]): AttributeDecorator | void {
    if (typeof args[0] === 'string') {
        const name = args[0]

        return (method, context) => mark(method, context, name)
    }

    mark(args[0] as Function, args[1] as ClassMethodDecoratorContext)
}

function mark(method: Function, context: ClassMethodDecoratorContext<any, any>, name?: string): void {
    if (context.static || context.private) {
        throw new TypeError(`@attribute needs an instance method with a name, not ${String(context.name)}`)
    }

    attributeMethods.set(method, name ?? Str.snake(String(context.name)))
}

/** The attribute an `@attribute` method is for, or `undefined` for any other value. */
export function attributeNameOf(value: unknown): string | undefined {
    return typeof value === 'function' ? attributeMethods.get(value) : undefined
}
