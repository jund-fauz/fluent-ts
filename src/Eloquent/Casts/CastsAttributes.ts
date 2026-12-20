import type { Row } from "../../Database/Driver.ts"
import type { Model } from "../Model.ts"

/** Laravel's `CastsAttributes`: a custom cast class. `set` returns the value to store, or a plain object to set several attributes. */
export interface CastsAttributes<TGet = unknown, TSet = unknown> {
    get(model: Model, key: string, value: unknown, attributes: Row): TGet
    set(model: Model, key: string, value: TSet, attributes: Row): unknown
}

/** Laravel's `CastsInboundAttributes`: a cast that only transforms values being set. */
export interface CastsInboundAttributes<TSet = unknown> {
    get?: undefined
    set(model: Model, key: string, value: TSet, attributes: Row): unknown
}

/** Laravel's `SerializesCastableAttributes`: how `toArray` writes the cast value. */
export interface SerializesCastableAttributes {
    serialize(model: Model, key: string, value: unknown, attributes: Row): unknown
}

export type Caster = CastsAttributes<any, any> | CastsInboundAttributes<any>

/** A cast class: instantiated with the arguments of a `[Class, ...args]` cast. */
export type CasterClass = new (...args: any[]) => Caster

/** Laravel's `Castable`: a class whose static `castUsing(args)` gives the caster. */
export interface Castable {
    castUsing(args: unknown[]): Caster | CasterClass
}

/** A TypeScript enum (or an object of the same shape): the attribute holds one of its values. */
export type EnumLike = Record<string, string | number>

/**
 * A cast, Laravel's `$casts` values: a built-in name (`int`, `decimal:2`, `datetime:Y-m-d`,
 * `encrypted:array`, ...), an enum, a cast class or instance, a `Castable` class, or `[Class, ...args]`.
 */
export type CastType = string | EnumLike | Caster | CasterClass | Castable | [CasterClass | Castable, ...unknown[]]
