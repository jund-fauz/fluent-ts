/// <reference lib="esnext.temporal" />
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { Collection } from "../Support/Array/Collection.ts"
import { AsyncLocalStorage } from "node:async_hooks"
import { DB, type DatabaseManager } from "../Database/DatabaseManager.ts"
import type { Connection } from "../Database/Connection.ts"
import type { Row } from "../Database/Driver.ts"
import type { CollectionResult, Column, KeyedResult } from "../Query/Builder.ts"
import { asDateTime, formatDate, getTimezone, isDateValue, serializeDate } from "../Support/Date.ts"
import type { Encrypter } from "../Support/Encrypter.ts"
import type { Hasher } from "../Support/Hasher.ts"
import { temporal } from "../Support/Temporal.ts"
import { Str } from "../Support/Str.ts"
import { Builder } from "./Builder.ts"
import { Models, type ModelsResult } from "./Models.ts"
import { attributeNameOf, type Attribute } from "./Casts/Attribute.ts"
import type { Castable, Caster, CasterClass, CastType, EnumLike, SerializesCastableAttributes } from "./Casts/CastsAttributes.ts"
import { AsArrayObject, AsCollection, AsEncryptedArrayObject, AsEncryptedCollection } from "./Casts/ClassCasts.ts"
import { asDecimal, asJson, currentEncrypter, currentHasher, encryptUsing, enumFrom, hashUsing, setPath, fromJson, jsonEquals, strictEquals, toBool, toFloat, toInt, toText } from "./Casts/values.ts"
import { MassAssignmentException, MissingAttributeException } from "./Exceptions.ts"

/** A model class: what static methods need from `this`. */
export interface ModelStatic<T extends Model> {
    new (attributes?: Row): T
    readonly name: string
}

/** The columns of a model: its properties, without methods and without `Model`'s own members. */
export type Attributes<T> = {
    [K in keyof T as K extends keyof Model ? never : T[K] extends (...args: any[]) => any ? never : K]: T[K]
}

/** Per-instance settings kept under symbols, so they never collide with a column. */
const CONNECTION = Symbol('connection')
const TABLE = Symbol('table')
const CASTS = Symbol('casts')
const HIDDEN = Symbol('hidden')
const VISIBLE = Symbol('visible')
const APPENDS = Symbol('appends')
const CLASS_CAST_CACHE = Symbol('classCastCache')
const ATTRIBUTE_CAST_CACHE = Symbol('attributeCastCache')

/** Laravel's `$primitiveCastTypes`: casts that leave `null` as `null`. */
const primitiveCastTypes = new Set([
    'array', 'bool', 'boolean', 'collection', 'custom_datetime', 'date', 'datetime', 'decimal', 'double', 'encrypted',
    'encrypted:array', 'encrypted:collection', 'encrypted:json', 'encrypted:object', 'float', 'hashed', 'immutable_date',
    'immutable_datetime', 'immutable_custom_datetime', 'int', 'integer', 'json', 'json:unicode', 'object', 'real', 'string', 'timestamp',
])

/** A mutator's or caster's result: a plain object sets several attributes, anything else the one key. */
function normalizeCastResponse(key: string, value: unknown): Row {
    const plain = typeof value === 'object' && value !== null && !Array.isArray(value)
        && [Object.prototype, null].includes(Object.getPrototypeOf(value))

    return plain ? value as Row : { [key]: value }
}

/** Laravel's `Arrayable`: a `KArray` (a `Collection`)/`KObject` becomes a plain array/object, a value with `toArray()` (a model, a paginator) its array. */
function toArrayable(value: unknown): unknown {
    if (value instanceof KArray) {
        return [...value]
    }

    if (value instanceof KObject) {
        return value.toJSON()
    }

    return typeof value === 'object' && value !== null && typeof (value as { toArray?: unknown }).toArray === 'function'
        ? (value as { toArray(): unknown }).toArray()
        : value
}

/** Keys JavaScript itself probes on any object (`await`, test matchers); never attributes. */
const protocolKeys = new Set(['then', 'asymmetricMatch', 'nodeType', '$$typeof', 'toBSON'])

/**
 * Columns live in `attributes`, as in Eloquent; `user.name` reads and writes them through a Proxy.
 * Declare columns with `declare` (`declare name: string`), never as class fields: a field would
 * hide the attribute behind its own value.
 */
const attributeAccess: ProxyHandler<Model> = {
    get(target, key, receiver) {
        if (typeof key === 'symbol') {
            return Reflect.get(target, key, receiver)
        }

        if (key in target) {
            const value = Reflect.get(target, key, receiver)

            // `@attribute name()` for the `name` column: the property is the attribute, not the method.
            return attributeNameOf(value) === key ? (receiver as Model).getAttribute(key) : value
        }

        if (protocolKeys.has(key)) {
            return undefined
        }

        return (receiver as Model).getAttribute(key)
    },

    set(target, key, value, receiver) {
        if (typeof key === 'symbol' || (key in target && attributeNameOf(Reflect.get(target, key)) !== key)) {
            return Reflect.set(target, key, value, receiver)
        }

        (receiver as Model).setAttribute(key, value)

        return true
    },

    has(target, key) {
        return key in target || (typeof key === 'string' && key in target.attributes)
    },

    deleteProperty(target, key) {
        if (typeof key === 'string' && !(key in target) && key in target.attributes) {
            delete target.attributes[key]

            return true
        }

        return Reflect.deleteProperty(target, key)
    },
}

/** Settings that `unguarded` and `withoutTimestamps` scope to one async call, so parallel requests never share them. */
type Scope = { unguarded?: boolean; ignoreTimestampsOn?: Function[] }

const scope = new AsyncLocalStorage<Scope>()

/** Runs `callback` with `settings` added to the current scope; works for sync and async callbacks. */
const withScope = <R>(settings: Scope, callback: () => R): R => scope.run({ ...scope.getStore(), ...settings }, callback)

const isNumeric = (value: unknown): boolean =>
    typeof value === 'number' || typeof value === 'bigint' || (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)))

/** Laravel's Eloquent `Model` (exported as `Model`, with the forwarded statics). Settings Laravel keeps in instance properties are static here (decision 0010). */
abstract class BaseModel {
    /** The table; by default the snake_case plural of the class name, like Laravel. */
    static table?: string

    /** The connection name; by default `DB`'s default connection. */
    static connection?: string

    static primaryKey = 'id'

    /** `'int'` or `'string'`; string keys are compared as strings. */
    static keyType: 'int' | 'string' = 'int'

    /** Whether the key is auto-incrementing: then `save()` reads the new id back. */
    static incrementing = true

    /** The default page size of `paginate`. */
    static perPage = 15

    /** Whether `created_at` and `updated_at` are maintained. */
    static timestamps = true

    static CREATED_AT: string | null = 'created_at'
    static UPDATED_AT: string | null = 'updated_at'

    /** How dates are written (PHP `date` tokens); by default the grammar's `Y-m-d H:i:s`. */
    static dateFormat?: string

    /** Attributes `fill` and `create` accept. */
    static fillable: string[] = []

    /** Attributes `fill` refuses; `['*']` (the default) refuses all unless `fillable` lists them. */
    static guarded: string[] = ['*']

    /**
     * Attribute casts, Laravel's `$casts`: `int`, `float`, `decimal:2`, `string`, `bool`, `array`/`json`/`object`,
     * `collection` (a `Collection`), `date`/`datetime`/`immutable_datetime` (Temporal `ZonedDateTime`, optionally
     * `datetime:Y-m-d` for serialization), `timestamp`, `encrypted` (and `encrypted:array`, ...), a TypeScript
     * enum, or a cast class (`CastsAttributes`, `Castable`, `[Class, ...args]`).
     */
    static casts: Record<string, CastType> = {}

    /** Attributes `toArray` and `toJSON` leave out. */
    static hidden: string[] = []

    /** When not empty, the only attributes `toArray` and `toJSON` write. */
    static visible: string[] = []

    /** Accessors (`@attribute` methods) `toArray` and `toJSON` add. */
    static appends: string[] = []

    /** Where models get their connections from (Laravel's connection resolver). */
    static resolver: DatabaseManager = DB

    static #unguarded = false
    static #preventLazyLoading = false
    static #preventSilentlyDiscardingAttributes = false
    static #preventAccessingMissingAttributes = false

    attributes: Row = {}
    original: Row = {}
    changes: Row = {}
    previous: Row = {}
    exists = false
    wasRecentlyCreated = false

    declare [CONNECTION]?: string
    declare [TABLE]?: string
    declare [CASTS]?: Record<string, CastType>
    declare [HIDDEN]?: string[]
    declare [VISIBLE]?: string[]
    declare [APPENDS]?: string[]
    declare [CLASS_CAST_CACHE]?: Row
    declare [ATTRIBUTE_CAST_CACHE]?: Row

    /** Like Laravel, `new User({ ... })` fills the model through mass assignment. */
    constructor(attributes: Row = {}) {
        const model = new Proxy(this, attributeAccess)
        model.syncOriginal()
        model.fill(attributes)

        return model
    }

    // Static settings

    static getTable(): string {
        return this.table ?? Str.snake(Str.pluralStudly(this.name))
    }

    static getConnectionName(): string | undefined {
        return this.connection
    }

    static getConnection(): Connection {
        return this.resolver.connection(this.connection)
    }

    /** The encrypter of the `encrypted` casts; by default from `APP_KEY` like Laravel. */
    static encryptUsing(encrypter: Encrypter | undefined): void {
        encryptUsing(encrypter)
    }

    static currentEncrypter(): Encrypter {
        return currentEncrypter()
    }

    /** The hasher of the `hashed` cast; by default bcrypt (12 rounds) on `Bun.password`, from `HASH_DRIVER` and `BCRYPT_ROUNDS` like Laravel. */
    static hashUsing(hasher: Hasher | undefined): void {
        hashUsing(hasher)
    }

    static currentHasher(): Hasher {
        return currentHasher()
    }

    /** Lets `fill` accept every attribute, until `reguard()`. */
    static unguard(state = true): void {
        BaseModel.#unguarded = state
    }

    static reguard(): void {
        BaseModel.#unguarded = false
    }

    static isUnguarded(): boolean {
        return BaseModel.#unguarded || scope.getStore()?.unguarded === true
    }

    /** Runs `callback` without mass assignment checks; scoped to that call, also when it is async. */
    static unguarded<R>(callback: () => R): R {
        return withScope({ unguarded: true }, callback)
    }

    /** Runs `callback` without touching timestamps of this model class (and its subclasses). */
    static withoutTimestamps<R>(callback: () => R): R {
        return BaseModel.withoutTimestampsOn([this], callback)
    }

    static withoutTimestampsOn<R>(models: Function[], callback: () => R): R {
        return withScope({ ignoreTimestampsOn: [...(scope.getStore()?.ignoreTimestampsOn ?? []), ...models] }, callback)
    }

    static isIgnoringTimestamps(model: Function = this): boolean {
        return (scope.getStore()?.ignoreTimestampsOn ?? []).some(ignored => model === ignored || model.prototype instanceof ignored)
    }

    /** Laravel's `shouldBeStrict`: prevents lazy loading, silently discarded attributes and missing attributes. */
    static shouldBeStrict(value = true): void {
        BaseModel.preventLazyLoading(value)
        BaseModel.preventSilentlyDiscardingAttributes(value)
        BaseModel.preventAccessingMissingAttributes(value)
    }

    /** ⚠ Stored for phase 5 (relations); nothing is lazily loaded yet. */
    static preventLazyLoading(value = true): void {
        BaseModel.#preventLazyLoading = value
    }

    static preventSilentlyDiscardingAttributes(value = true): void {
        BaseModel.#preventSilentlyDiscardingAttributes = value
    }

    static preventAccessingMissingAttributes(value = true): void {
        BaseModel.#preventAccessingMissingAttributes = value
    }

    static preventsLazyLoading(): boolean {
        return BaseModel.#preventLazyLoading
    }

    static preventsSilentlyDiscardingAttributes(): boolean {
        return BaseModel.#preventSilentlyDiscardingAttributes
    }

    static preventsAccessingMissingAttributes(): boolean {
        return BaseModel.#preventAccessingMissingAttributes
    }

    // Static queries. Laravel's `__callStatic` forwards any method to a new query; here every public
    // method of the model builder is forwarded too (see `ForwardedStatics` below). The ones declared
    // here have overloads or type parameters a forwarded signature would lose.

    static query<T extends Model>(this: ModelStatic<T>): Builder<T> {
        return new this().newQuery() as Builder<T>
    }

    /** A query on another connection. */
    static on<T extends Model>(this: ModelStatic<T>, connection?: string): Builder<T> {
        return new this().setConnection(connection).newQuery() as Builder<T>
    }

    static all<T extends Model>(this: ModelStatic<T>, columns: Column[] = ['*']): Promise<ModelsResult<T>> {
        return query(this).get(columns)
    }

    static find<T extends Model>(this: ModelStatic<T>, id: unknown[], columns?: Column[]): Promise<ModelsResult<T>>
    static find<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T | null>
    static find<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T | ModelsResult<T> | null> {
        return query(this).find(id, columns)
    }

    static findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown[], columns?: Column[]): Promise<ModelsResult<T>>
    static findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T>
    static findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T | ModelsResult<T>> {
        return query(this).findOrFail(id, columns)
    }

    static findOr<T extends Model, U>(this: ModelStatic<T>, id: unknown, columns: Column[] | (() => U), callback?: () => U): Promise<T | U> {
        return query(this).findOr(id, columns, callback)
    }

    static firstOr<T extends Model, U>(this: ModelStatic<T>, columns: Column[] | (() => U), callback?: () => U): Promise<T | U> {
        return query(this).firstOr(columns, callback)
    }

    static pluck<T extends Model>(this: ModelStatic<T>, column: string): Promise<CollectionResult<unknown>>
    static pluck<T extends Model>(this: ModelStatic<T>, column: string, key: string): Promise<KeyedResult<unknown>>
    static pluck<T extends Model>(this: ModelStatic<T>, column: string, key?: string): Promise<CollectionResult<unknown> | KeyedResult<unknown>> {
        return key === undefined ? query(this).pluck(column) : query(this).pluck(column, key)
    }

    static when<T extends Model, V>(this: ModelStatic<T>, value: V | (() => V), callback: (query: Builder<T>, value: V) => unknown, fallback?: (query: Builder<T>, value: V) => unknown): Builder<T> {
        return query(this).when(value, callback, fallback)
    }

    static unless<T extends Model, V>(this: ModelStatic<T>, value: V | (() => V), callback: (query: Builder<T>, value: V) => unknown, fallback?: (query: Builder<T>, value: V) => unknown): Builder<T> {
        return query(this).unless(value, callback, fallback)
    }

    /** Deletes models by key, one by one like Laravel, and returns how many were deleted. */
    static async destroy<T extends Model>(this: ModelStatic<T>, ...ids: unknown[]): Promise<number> {
        const keys = ids.flat()

        if (keys.length === 0) {
            return 0
        }

        let count = 0

        for (const model of await query(this).whereKey(keys).get()) {
            if (await model.delete()) {
                count++
            }
        }

        return count
    }

    // Settings

    getTable(): string {
        return this[TABLE] ?? this.modelClass().getTable()
    }

    setTable(table: string): this {
        this[TABLE] = table

        return this
    }

    getConnectionName(): string | undefined {
        return this[CONNECTION] ?? this.modelClass().getConnectionName()
    }

    setConnection(name: string | undefined): this {
        this[CONNECTION] = name

        return this
    }

    getConnection(): Connection {
        return this.modelClass().resolver.connection(this.getConnectionName())
    }

    getKeyName(): string {
        return this.modelClass().primaryKey
    }

    getKeyType(): 'int' | 'string' {
        return this.modelClass().keyType
    }

    getIncrementing(): boolean {
        return this.modelClass().incrementing
    }

    getKey(): unknown {
        return this.getAttribute(this.getKeyName())
    }

    getQualifiedKeyName(): string {
        return this.qualifyColumn(this.getKeyName())
    }

    qualifyColumn(column: string): string {
        return column.includes('.') ? column : `${this.getTable()}.${column}`
    }

    /** Laravel's default foreign key: `user_id` for `User`. */
    getForeignKey(): string {
        return `${Str.snake(this.constructor.name)}_${this.getKeyName()}`
    }

    getPerPage(): number {
        return this.modelClass().perPage
    }

    getFillable(): string[] {
        return this.modelClass().fillable
    }

    getGuarded(): string[] {
        return this.modelClass().guarded
    }

    // Queries

    newQuery(): Builder<this> {
        return this.newModelQuery()
    }

    /** ⚠ Same as `newQuery` until global scopes (phase 6). */
    newModelQuery(): Builder<this> {
        return new Builder(this.getConnection(), this)
    }

    newQueryWithoutScopes(): Builder<this> {
        return this.newModelQuery()
    }

    /** Laravel's `newCollection`: how a query returns its models. Override it to return a `Models` subclass. */
    newCollection(models: Iterable<this> = []): Models<this> {
        return Models.fromModels(models)
    }

    /** A new model of the same class, connection and table. */
    newInstance(attributes: Row = {}, exists = false): this {
        const model = new (this.constructor as new () => this)()
        model.exists = exists
        model.setConnection(this[CONNECTION])
        model[TABLE] = this[TABLE]

        if (this[CASTS] !== undefined) {
            model.mergeCasts(this[CASTS])
        }

        return model.fill(attributes)
    }

    /** Laravel's `newFromBuilder`: a model for a row that exists in the database. */
    newFromBuilder(attributes: Row, connection?: string): this {
        const model = this.newInstance({}, true)
        model.setRawAttributes(attributes, true)
        model.setConnection(connection ?? this.getConnectionName())

        return model
    }

    // Mass assignment

    /** Sets the fillable attributes; throws `MassAssignmentException` like Laravel when nothing is fillable. */
    fill(attributes: Row): this {
        const totallyGuarded = this.totallyGuarded()
        const fillable = this.fillableFromArray(attributes)

        for (const [key, value] of Object.entries(fillable)) {
            if (this.isFillable(key)) {
                this.setAttribute(key, value)
            } else if (totallyGuarded || BaseModel.preventsSilentlyDiscardingAttributes()) {
                throw new MassAssignmentException(`Add [${key}] to fillable property to allow mass assignment on [${this.constructor.name}].`)
            }
        }

        const discarded = Object.keys(attributes).filter(key => !(key in fillable))

        if (discarded.length > 0 && BaseModel.preventsSilentlyDiscardingAttributes()) {
            throw new MassAssignmentException(`Add fillable property [${discarded.join(', ')}] to allow mass assignment on [${this.constructor.name}].`)
        }

        return this
    }

    /** Sets attributes without mass assignment checks. */
    forceFill(attributes: Row): this {
        for (const [key, value] of Object.entries(attributes)) {
            this.setAttribute(key, value)
        }

        return this
    }

    isFillable(key: string): boolean {
        if (BaseModel.isUnguarded() || this.getFillable().includes(key)) {
            return true
        }

        if (this.isGuarded(key)) {
            return false
        }

        // Laravel refuses `.` keys here (qualified columns); in fluent-ts `.` is a JSON path, Laravel's `->`, which it allows.
        return this.getFillable().length === 0 && !key.startsWith('_')
    }

    /** ⚠ Laravel also guards columns missing from the table (a schema query); not done here. */
    isGuarded(key: string): boolean {
        const guarded = this.getGuarded()

        if (guarded.length === 0) {
            return false
        }

        // A JSON path is guarded with its column: Laravel's schema check (`isGuardableColumn`) refuses `column->path` there.
        const column = key.split('.')[0]!

        return (guarded.length === 1 && guarded[0] === '*')
            || guarded.some(each => each.toLowerCase() === key.toLowerCase() || each.toLowerCase() === column.toLowerCase())
    }

    totallyGuarded(): boolean {
        const guarded = this.getGuarded()

        return this.getFillable().length === 0 && guarded.length === 1 && guarded[0] === '*'
    }

    protected fillableFromArray(attributes: Row): Row {
        const fillable = this.getFillable()

        if (fillable.length > 0 && !BaseModel.isUnguarded()) {
            return Object.fromEntries(Object.entries(attributes).filter(([key]) => fillable.includes(key)))
        }

        return attributes
    }

    // Attributes (Laravel's HasAttributes)

    /**
     * An attribute's value: through its `@attribute` accessor, its cast, or as a date for timestamp
     * columns. Laravel returns `null` for a missing attribute (or throws in strict mode).
     */
    getAttribute(key: string): unknown {
        if (key === '') {
            return null
        }

        if (key in this.attributes || key in this.getCasts() || this.hasAttributeMutator(key)) {
            return this.getAttributeValue(key)
        }

        if (this.exists && !this.wasRecentlyCreated && BaseModel.preventsAccessingMissingAttributes()) {
            throw new MissingAttributeException(this.constructor.name, key)
        }

        return null
    }

    getAttributeValue(key: string): unknown {
        return this.transformModelValue(key, key in this.attributes ? this.attributes[key] : null)
    }

    /** Sets an attribute through its `@attribute` mutator or its cast; dates are stored in `dateFormat`. */
    setAttribute(key: string, value: unknown): this {
        if (this.hasAttributeSetMutator(key)) {
            return this.setAttributeMarkedMutatedAttributeValue(key, value)
        }

        if (value !== null && value !== undefined && this.isDateAttribute(key)) {
            value = this.fromDateTime(value)
        }

        if (this.isEnumCastable(key)) {
            this.attributes[key] = value === null || value === undefined ? null : enumFrom(this.getCasts()[key] as EnumLike, value)

            return this
        }

        if (this.isClassCastable(key)) {
            return this.setClassCastableAttribute(key, value)
        }

        if (value !== null && value !== undefined && this.isJsonCastable(key)) {
            value = asJson(value, this.hasCast(key, 'json:unicode'))
        }

        if (key.includes('.')) {
            return this.fillJsonAttribute(key, value)
        }

        if (value !== null && value !== undefined && this.isEncryptedCastable(key)) {
            value = currentEncrypter().encryptString(toText(value))
        }

        if (value !== null && value !== undefined && this.hasCast(key, 'hashed')) {
            value = this.castAttributeAsHashedString(value)
        }

        this.attributes[key] = value

        return this
    }

    /**
     * Laravel's `fillJsonAttribute`: `setAttribute('options.theme.dark', true)` sets a path inside a JSON column.
     * The path uses `.` like JS property access, where Laravel writes `options->theme->dark`.
     */
    fillJsonAttribute(key: string, value: unknown): this {
        const [column, ...path] = key.split('.') as [string, ...string[]]
        const stored = this.attributes[column]
        const current = stored === null || stored === undefined
            ? {}
            : fromJson(this.isEncryptedCastable(column) ? currentEncrypter().decryptString(String(stored)) : stored)
        const json = asJson(setPath(current, path.join('.'), value), this.hasCast(column, 'json:unicode'))

        this.attributes[column] = this.isEncryptedCastable(column) ? currentEncrypter().encryptString(json) : json

        if (this.isClassCastable(column)) {
            delete this[CLASS_CAST_CACHE]?.[column]
        }

        return this
    }

    /** Laravel's `castAttributeAsHashedString`: hashes a plain value; keeps a hash made with the hasher's configuration. */
    protected castAttributeAsHashedString(value: unknown): string {
        const hasher = currentHasher()
        const text = toText(value)

        if (!hasher.isHashed(text)) {
            return hasher.make(text)
        }

        if (!hasher.verifyConfiguration(text)) {
            throw new Error("Could not verify the hashed value's configuration.")
        }

        return text
    }

    /** The raw attributes, with values changed in place on cached casts written back. */
    getAttributes(): Row {
        this.mergeAttributesFromCachedCasts()

        return { ...this.attributes }
    }

    setRawAttributes(attributes: Row, sync = false): this {
        this.attributes = { ...attributes }
        this[CLASS_CAST_CACHE] = {}
        this[ATTRIBUTE_CAST_CACHE] = {}

        if (sync) {
            this.syncOriginal()
        }

        return this
    }

    /** The given attributes, missing ones as `null`. */
    only(...keys: (string | string[])[]): Row {
        return Object.fromEntries(keys.flat().map(key => [key, this.getAttribute(key)]))
    }

    /** The original values, cast like `getAttribute`. */
    getOriginal(): Row
    getOriginal(key: string, fallback?: unknown): unknown
    getOriginal(key?: string, fallback: unknown = null): unknown {
        if (key === undefined) {
            return Object.fromEntries(Object.entries(this.original).map(([name, value]) => [name, this.transformModelValue(name, value, false)]))
        }

        return key in this.original ? this.transformModelValue(key, this.original[key], false) : fallback
    }

    /** The original values as they came from the database. */
    getRawOriginal(): Row
    getRawOriginal(key: string, fallback?: unknown): unknown
    getRawOriginal(key?: string, fallback: unknown = null): unknown {
        if (key === undefined) {
            return { ...this.original }
        }

        return key in this.original ? this.original[key] : fallback
    }

    syncOriginal(): this {
        this.original = this.getAttributes()

        return this
    }

    syncOriginalAttribute(attribute: string): this {
        return this.syncOriginalAttributes(attribute)
    }

    syncOriginalAttributes(...attributes: (string | string[])[]): this {
        const current = this.getAttributes()

        for (const key of attributes.flat()) {
            this.original[key] = current[key]
        }

        return this
    }

    syncChanges(): this {
        this.changes = this.getDirty()
        this.previous = Object.fromEntries(Object.keys(this.changes).filter(key => key in this.original).map(key => [key, this.original[key]]))

        return this
    }

    getDirty(): Row {
        const dirty: Row = {}

        for (const [key, value] of Object.entries(this.getAttributes())) {
            if (!this.originalIsEquivalent(key)) {
                dirty[key] = value
            }
        }

        return dirty
    }

    getChanges(): Row {
        return { ...this.changes }
    }

    /** The values the last `save()` replaced. */
    getPrevious(): Row {
        return { ...this.previous }
    }

    isDirty(...attributes: (string | string[])[]): boolean {
        return hasChanges(this.getDirty(), attributes.flat())
    }

    isClean(...attributes: (string | string[])[]): boolean {
        return !this.isDirty(...attributes)
    }

    wasChanged(...attributes: (string | string[])[]): boolean {
        return hasChanges(this.changes, attributes.flat())
    }

    /** Laravel's comparison: dates by their stored form, casts by their cast value, numbers by their text. */
    originalIsEquivalent(key: string): boolean {
        if (!(key in this.original)) {
            return false
        }

        const value = this.attributes[key]
        const original = this.original[key]

        if (value === original) {
            return true
        }

        if (value === null || value === undefined) {
            return false
        }

        if (this.isDateAttribute(key) || this.isDateCastableWithCustomFormat(key)) {
            return original !== null && original !== undefined && this.fromDateTime(value) === this.fromDateTime(original)
        }

        if (this.hasCast(key, ['object', 'collection'])) {
            return jsonEquals(fromJson(value), fromJson(original))
        }

        if (this.hasCast(key, ['real', 'float', 'double'])) {
            return original !== null && original !== undefined
                && Math.abs((this.castAttribute(key, value) as number) - (this.castAttribute(key, original) as number)) < Number.EPSILON * 4
        }

        if (this.hasCast(key, [...primitiveCastTypes])) {
            return strictEquals(this.castAttribute(key, value), this.castAttribute(key, original))
        }

        if (this.isClassCastable(key) && [AsArrayObject, AsCollection].includes(this.casterClassOf(key) as never)) {
            return jsonEquals(fromJson(value), fromJson(original))
        }

        if (this.isClassCastable(key) && [AsEncryptedArrayObject, AsEncryptedCollection].includes(this.casterClassOf(key) as never)) {
            return original !== null && original !== undefined
                && jsonEquals(fromJson(currentEncrypter().decryptString(String(value))), fromJson(currentEncrypter().decryptString(String(original))))
        }

        if (value instanceof Date && original instanceof Date) {
            return value.getTime() === original.getTime()
        }

        return isNumeric(value) && isNumeric(original) && String(value) === String(original)
    }

    // Casts

    /** The casts: the key's type when incrementing (like Laravel), the class's `casts`, and `mergeCasts`/`withCasts` ones. */
    getCasts(): Record<string, CastType> {
        const casts: Record<string, CastType> = this.getIncrementing() ? { [this.getKeyName()]: this.getKeyType() } : {}

        return Object.assign(casts, this.modelClass().casts, this[CASTS])
    }

    /** Adds casts to this instance; models a builder hydrates get them too (`withCasts`). */
    mergeCasts(casts: Record<string, CastType>): this {
        this[CASTS] = { ...this[CASTS], ...casts }

        return this
    }

    /** Whether the attribute has a cast, optionally one of `types` (`int`, `datetime`, `custom_datetime`, ...). */
    hasCast(key: string, types?: string | string[]): boolean {
        if (!(key in this.getCasts())) {
            return false
        }

        return types === undefined || [types].flat().includes(this.getCastType(key))
    }

    /** Laravel's `getCastType`: `datetime:Y-m-d` is `custom_datetime`, `decimal:2` is `decimal`; class and enum casts have none. */
    protected getCastType(key: string): string {
        const cast = this.getCasts()[key]

        if (typeof cast !== 'string') {
            return ''
        }

        if (cast.startsWith('date:') || cast.startsWith('datetime:')) {
            return 'custom_datetime'
        }

        if (cast.startsWith('immutable_date:') || cast.startsWith('immutable_datetime:')) {
            return 'immutable_custom_datetime'
        }

        return cast.startsWith('decimal:') ? 'decimal' : cast.trim().toLowerCase()
    }

    /** Laravel's `castAttribute`: a raw value as the attribute's cast type. */
    protected castAttribute(key: string, value: unknown): unknown {
        let castType = this.getCastType(key)

        if ((value === null || value === undefined) && primitiveCastTypes.has(castType)) {
            return null
        }

        if (castType.startsWith('encrypted')) {
            value = currentEncrypter().decryptString(String(value))
            castType = castType === 'encrypted' ? 'string' : castType.slice('encrypted:'.length)
        }

        switch (castType) {
            case 'int':
            case 'integer':
                return toInt(value)
            case 'real':
            case 'float':
            case 'double':
                return toFloat(value)
            case 'decimal':
                return asDecimal(value, Number((this.getCasts()[key] as string).split(':')[1]))
            case 'string':
                return toText(value)
            case 'bool':
            case 'boolean':
                return toBool(value)
            case 'object':
            case 'array':
            case 'json':
            case 'json:unicode':
                return fromJson(value)
            case 'collection': {
                const data = fromJson(value)

                return Array.isArray(data) ? Collection.from(data) : new KObject((data ?? {}) as Record<string, unknown>)
            }
            case 'date':
            case 'immutable_date':
                return asDateTime(value).startOfDay()
            case 'datetime':
            case 'custom_datetime':
            case 'immutable_datetime':
            case 'immutable_custom_datetime':
                return asDateTime(value)
            case 'timestamp':
                return Math.floor(asDateTime(value).epochMilliseconds / 1000)
        }

        if (this.isEnumCastable(key)) {
            return value === null || value === undefined ? null : enumFrom(this.getCasts()[key] as EnumLike, value)
        }

        if (this.isClassCastable(key)) {
            return this.getClassCastableAttributeValue(key, value)
        }

        return value
    }

    /** The value of `getAttribute`: through the accessor, the cast, or as a date. */
    protected transformModelValue(key: string, value: unknown, cached = true): unknown {
        if (this.hasAttributeGetMutator(key)) {
            return this.mutateAttributeMarkedAttribute(key, value, cached)
        }

        if (this.hasCast(key)) {
            if (BaseModel.preventsAccessingMissingAttributes() && !(key in this.attributes) && this.exists && !this.wasRecentlyCreated
                && (this.isEnumCastable(key) || primitiveCastTypes.has(this.getCastType(key)))) {
                throw new MissingAttributeException(this.constructor.name, key)
            }

            return this.castAttribute(key, value)
        }

        if (value !== null && value !== undefined && this.getDates().includes(key)) {
            return asDateTime(value)
        }

        return value
    }

    /** The timestamp columns, which read as dates (Laravel's `getDates`). */
    getDates(): string[] {
        return this.usesTimestamps() ? [this.getCreatedAtColumn(), this.getUpdatedAtColumn()].filter(column => column !== null) : []
    }

    /** Whether the attribute is a timestamp column or has a `date`/`datetime` cast. */
    isDateAttribute(key: string): boolean {
        return this.getDates().includes(key) || this.hasCast(key, ['date', 'datetime', 'immutable_date', 'immutable_datetime'])
    }

    protected isDateCastableWithCustomFormat(key: string): boolean {
        return this.hasCast(key, ['custom_datetime', 'immutable_custom_datetime'])
    }

    protected isJsonCastable(key: string): boolean {
        return this.hasCast(key, ['array', 'json', 'json:unicode', 'object', 'collection', 'encrypted:array', 'encrypted:collection', 'encrypted:json', 'encrypted:object'])
    }

    protected isEncryptedCastable(key: string): boolean {
        return this.hasCast(key, ['encrypted', 'encrypted:array', 'encrypted:collection', 'encrypted:json', 'encrypted:object'])
    }

    /** An enum cast: an object that is neither a caster nor a class (a TypeScript enum). */
    protected isEnumCastable(key: string): boolean {
        const cast = this.getCasts()[key]

        return typeof cast === 'object' && cast !== null && !Array.isArray(cast) && typeof (cast as Partial<Caster>).set !== 'function'
    }

    protected isClassCastable(key: string): boolean {
        const cast = this.getCasts()[key]

        return typeof cast === 'function' || Array.isArray(cast) || (typeof cast === 'object' && cast !== null && typeof (cast as Partial<Caster>).set === 'function')
    }

    /** The cast's class, for class casts given as a class or `[Class, ...args]`. */
    protected casterClassOf(key: string): unknown {
        const cast = this.getCasts()[key]

        return Array.isArray(cast) ? cast[0] : cast
    }

    /** Laravel's `resolveCasterClass`: an instance, a class (`new`), a `Castable` (`castUsing`), or `[Class, ...args]`. */
    protected resolveCasterClass(key: string): Caster {
        const cast = this.getCasts()[key]
        const [target, ...args] = Array.isArray(cast) ? cast : [cast]

        if (typeof target === 'function') {
            if (typeof (target as Partial<Castable>).castUsing === 'function') {
                const caster = (target as unknown as Castable).castUsing(args)

                return typeof caster === 'function' ? new caster() : caster
            }

            return new (target as CasterClass)(...args)
        }

        return target as Caster
    }

    protected getClassCastableAttributeValue(key: string, value: unknown): unknown {
        const cache = this[CLASS_CAST_CACHE] ??= {}

        if (key in cache) {
            return cache[key]
        }

        const caster = this.resolveCasterClass(key)

        if (caster.get === undefined) {
            return value
        }

        const result = caster.get(this, key, value, this.attributes)

        if (typeof result === 'object' && result !== null && !(caster as { withoutObjectCaching?: boolean }).withoutObjectCaching) {
            cache[key] = result
        } else {
            delete cache[key]
        }

        return result
    }

    protected setClassCastableAttribute(key: string, value: unknown): this {
        const caster = this.resolveCasterClass(key)
        const cache = this[CLASS_CAST_CACHE] ??= {}

        Object.assign(this.attributes, normalizeCastResponse(key, caster.set(this, key, value, this.attributes)))

        if (caster.get === undefined || typeof value !== 'object' || value === null || (caster as { withoutObjectCaching?: boolean }).withoutObjectCaching) {
            delete cache[key]
        } else {
            cache[key] = value
        }

        return this
    }

    /** Writes values changed in place (cached class cast and accessor objects) back to the attributes. */
    protected mergeAttributesFromCachedCasts(): void {
        for (const [key, value] of Object.entries(this[CLASS_CAST_CACHE] ?? {})) {
            const caster = this.resolveCasterClass(key)
            Object.assign(this.attributes, normalizeCastResponse(key, caster.set(this, key, value, this.attributes)))
        }

        for (const [key, value] of Object.entries(this[ATTRIBUTE_CAST_CACHE] ?? {})) {
            const attribute = this.attributeFor(key)

            if (attribute?.set === undefined) {
                continue
            }

            Object.assign(this.attributes, normalizeCastResponse(key, attribute.set(value as never, this.attributes)))
        }
    }

    // Accessors and mutators (`@attribute` methods)

    /** The `Attribute` of the attribute's `@attribute` method (`first_name` → `firstName()`), if any. */
    protected attributeFor(key: string): Attribute<unknown, unknown> | undefined {
        return attributeMethodsOf(Object.getPrototypeOf(this)).get(key)?.call(this)
    }

    hasAttributeMutator(key: string): boolean {
        return this.attributeFor(key) !== undefined
    }

    hasAttributeGetMutator(key: string): boolean {
        return this.attributeFor(key)?.get !== undefined
    }

    hasAttributeSetMutator(key: string): boolean {
        return this.attributeFor(key)?.set !== undefined
    }

    /** Laravel's `hasAnyGetMutator`. */
    hasAnyGetMutator(key: string): boolean {
        return this.hasAttributeGetMutator(key)
    }

    /** The attributes with an accessor (`get`), Laravel's `getMutatedAttributes`. */
    getMutatedAttributes(): string[] {
        return [...attributeMethodsOf(Object.getPrototypeOf(this)).entries()]
            .filter(([, method]) => method.call(this).get !== undefined)
            .map(([key]) => key)
    }

    protected mutateAttributeMarkedAttribute(key: string, value: unknown, cached = true): unknown {
        const cache = this[ATTRIBUTE_CAST_CACHE] ??= {}

        if (cached && key in cache) {
            return cache[key]
        }

        const attribute = this.attributeFor(key)!
        const result = attribute.get!(value, this.attributes)

        if (cached) {
            if (attribute.withCaching || (typeof result === 'object' && result !== null && attribute.withObjectCaching)) {
                cache[key] = result
            } else {
                delete cache[key]
            }
        }

        return result
    }

    protected setAttributeMarkedMutatedAttributeValue(key: string, value: unknown): this {
        const attribute = this.attributeFor(key)!
        const cache = this[ATTRIBUTE_CAST_CACHE] ??= {}

        Object.assign(this.attributes, normalizeCastResponse(key, attribute.set!(value as never, this.attributes)))

        if (attribute.withCaching || (typeof value === 'object' && value !== null && attribute.withObjectCaching)) {
            cache[key] = value
        } else {
            delete cache[key]
        }

        return this
    }

    // Saving

    /** Inserts or updates the model. Resolves `true` like Laravel (events can cancel it from phase 7). */
    async save(_options: { touch?: boolean } = {}): Promise<boolean> {
        const query = this.newModelQuery()
        let saved: boolean

        if (this.exists) {
            saved = this.isDirty() ? await this.performUpdate(query) : true
        } else {
            saved = await this.performInsert(query)
        }

        if (saved) {
            this.syncOriginal()
        }

        return saved
    }

    /** ⚠ Events come in phase 7; until then the same as `save`. */
    saveQuietly(options: { touch?: boolean } = {}): Promise<boolean> {
        return this.save(options)
    }

    /** `save` in a transaction. */
    saveOrFail(options: { touch?: boolean } = {}): Promise<boolean> {
        return this.getConnection().transaction(() => this.save(options))
    }

    /** ⚠ Relations come in phase 5; until then the same as `save`. */
    push(): Promise<boolean> {
        return this.save()
    }

    async update(attributes: Row = {}, options: { touch?: boolean } = {}): Promise<boolean> {
        if (!this.exists) {
            return false
        }

        return this.fill(attributes).save(options)
    }

    updateQuietly(attributes: Row = {}, options: { touch?: boolean } = {}): Promise<boolean> {
        return this.update(attributes, options)
    }

    async updateOrFail(attributes: Row = {}, options: { touch?: boolean } = {}): Promise<boolean> {
        if (!this.exists) {
            return false
        }

        return this.fill(attributes).saveOrFail(options)
    }

    increment(column: string, amount = 1, extra: Row = {}): Promise<number> {
        return this.incrementOrDecrement(column, amount, extra, 'increment')
    }

    decrement(column: string, amount = 1, extra: Row = {}): Promise<number> {
        return this.incrementOrDecrement(column, amount, extra, 'decrement')
    }

    // Deleting

    /** Resolves `null` for a model that does not exist, like Laravel. */
    async delete(): Promise<boolean | null> {
        if (!this.exists) {
            return null
        }

        await this.setKeysForSaveQuery(this.newModelQuery()).delete()
        this.exists = false

        return true
    }

    deleteQuietly(): Promise<boolean | null> {
        return this.delete()
    }

    async deleteOrFail(): Promise<boolean | null> {
        if (!this.exists) {
            return false
        }

        return this.getConnection().transaction(() => this.delete())
    }

    /** ⚠ Soft deletes come in phase 6; until then the same as `delete`. */
    forceDelete(): Promise<boolean | null> {
        return this.delete()
    }

    // Timestamps

    usesTimestamps(): boolean {
        return this.modelClass().timestamps && !BaseModel.isIgnoringTimestamps(this.constructor)
    }

    getCreatedAtColumn(): string | null {
        return this.modelClass().CREATED_AT
    }

    getUpdatedAtColumn(): string | null {
        return this.modelClass().UPDATED_AT
    }

    getDateFormat(): string {
        return this.modelClass().dateFormat ?? this.getConnection().getQueryGrammar().getDateFormat()
    }

    /** Now, as a `ZonedDateTime` in the app time zone (Laravel's `Date::now()`). */
    freshTimestamp(): Temporal.ZonedDateTime {
        return temporal.Now.zonedDateTimeISO(getTimezone())
    }

    freshTimestampString(): string {
        return this.fromDateTime(this.freshTimestamp())
    }

    /** Laravel's `fromDateTime`: a date value (Temporal, `Date`, timestamp, date string) as the database stores it, in `dateFormat`. Empty values are returned as they are. */
    fromDateTime(value: unknown): string
    fromDateTime(value: unknown): unknown {
        return value === null || value === undefined || value === '' ? value : formatDate(asDateTime(value), this.getDateFormat())
    }

    /** Laravel's `asDateTime`: any date value as a `ZonedDateTime`. */
    asDateTime(value: unknown): Temporal.ZonedDateTime {
        return asDateTime(value)
    }

    setCreatedAt(value: unknown): this {
        return this.setAttribute(this.getCreatedAtColumn()!, value)
    }

    setUpdatedAt(value: unknown): this {
        return this.setAttribute(this.getUpdatedAtColumn()!, value)
    }

    updateTimestamps(): this {
        const time = this.freshTimestampString()
        const updatedAt = this.getUpdatedAtColumn()
        const createdAt = this.getCreatedAtColumn()

        if (updatedAt !== null && !this.isDirty(updatedAt)) {
            this.setUpdatedAt(time)
        }

        if (!this.exists && createdAt !== null && !this.isDirty(createdAt)) {
            this.setCreatedAt(time)
        }

        return this
    }

    /** Sets `updated_at` (or `attribute`) to now and saves. */
    async touch(attribute?: string): Promise<boolean> {
        if (attribute !== undefined) {
            this.setAttribute(attribute, this.freshTimestampString())

            return this.save()
        }

        if (!this.usesTimestamps()) {
            return false
        }

        this.updateTimestamps()

        return this.save()
    }

    // Other

    /** Reloads the attributes from the database. */
    async refresh(): Promise<this> {
        if (!this.exists) {
            return this
        }

        const fresh = await this.setKeysForSelectQuery(this.newQueryWithoutScopes()).firstOrFail()
        this.setRawAttributes(fresh.attributes, true)

        return this
    }

    /** A new instance of this model from the database, or `null` when it is gone. */
    async fresh(): Promise<this | null> {
        if (!this.exists) {
            return null
        }

        return this.setKeysForSelectQuery(this.newQueryWithoutScopes()).first()
    }

    /** An unsaved copy without the key and timestamps (and without `except`). */
    replicate(except: string[] = []): this {
        const skip = [this.getKeyName(), this.getCreatedAtColumn(), this.getUpdatedAtColumn(), ...except]
        const model = this.newInstance()
        model.setRawAttributes(Object.fromEntries(Object.entries(this.getAttributes()).filter(([key]) => !skip.includes(key))))

        return model
    }

    /** The same row: same key, table and connection. */
    is(model: Model | null | undefined): boolean {
        return model !== null && model !== undefined
            && this.getKey() === model.getKey()
            && this.getTable() === model.getTable()
            && this.getConnectionName() === model.getConnectionName()
    }

    isNot(model: Model | null | undefined): boolean {
        return !this.is(model)
    }

    // Serialization (Laravel's HidesAttributes and attributesToArray)

    getHidden(): string[] {
        return this[HIDDEN] ?? this.modelClass().hidden
    }

    setHidden(hidden: string[]): this {
        this[HIDDEN] = [...hidden]

        return this
    }

    mergeHidden(hidden: string[]): this {
        return this.setHidden([...new Set([...this.getHidden(), ...hidden])])
    }

    getVisible(): string[] {
        return this[VISIBLE] ?? this.modelClass().visible
    }

    setVisible(visible: string[]): this {
        this[VISIBLE] = [...visible]

        return this
    }

    mergeVisible(visible: string[]): this {
        return this.setVisible([...new Set([...this.getVisible(), ...visible])])
    }

    /** Shows hidden attributes on this instance (and adds them to `visible` when it is in use). */
    makeVisible(...attributes: (string | string[])[]): this {
        const keys = attributes.flat()
        this.setHidden(this.getHidden().filter(key => !keys.includes(key)))

        if (this.getVisible().length > 0) {
            this.mergeVisible(keys)
        }

        return this
    }

    makeVisibleIf(condition: boolean | ((model: this) => boolean), ...attributes: (string | string[])[]): this {
        return (typeof condition === 'function' ? condition(this) : condition) ? this.makeVisible(...attributes) : this
    }

    /** Hides attributes on this instance. */
    makeHidden(...attributes: (string | string[])[]): this {
        return this.mergeHidden(attributes.flat())
    }

    makeHiddenIf(condition: boolean | ((model: this) => boolean), ...attributes: (string | string[])[]): this {
        return (typeof condition === 'function' ? condition(this) : condition) ? this.makeHidden(...attributes) : this
    }

    getAppends(): string[] {
        return this[APPENDS] ?? this.modelClass().appends
    }

    setAppends(appends: string[]): this {
        this[APPENDS] = [...appends]

        return this
    }

    /** Adds accessors to `toArray` and `toJSON` on this instance. */
    append(...attributes: (string | string[])[]): this {
        return this.setAppends([...new Set([...this.getAppends(), ...attributes.flat()])])
    }

    hasAppended(attribute: string): boolean {
        return this.getAppends().includes(attribute)
    }

    withoutAppends(): this {
        return this.setAppends([])
    }

    /**
     * Laravel's `serializeDate`: how dates appear in `toArray` and JSON, ISO 8601 in UTC with
     * microseconds (`2026-12-20T14:18:26.000000Z`). Override it to change the format.
     */
    protected serializeDate(date: Temporal.ZonedDateTime): string {
        return serializeDate(date)
    }

    /** Laravel's `attributesToArray`: visible attributes with dates serialized, accessors, casts, then appends. */
    attributesToArray(): Row {
        const attributes = this.getArrayableItems(this.getAttributes())

        for (const key of this.getDates()) {
            if (attributes[key] !== null && attributes[key] !== undefined) {
                attributes[key] = this.serializeDate(asDateTime(attributes[key]))
            }
        }

        const mutated = this.getMutatedAttributes()

        for (const key of mutated) {
            if (key in attributes) {
                attributes[key] = this.mutateAttributeForArray(key, attributes[key])
            }
        }

        for (const [key, cast] of Object.entries(this.getCasts())) {
            if (!(key in attributes) || mutated.includes(key)) {
                continue
            }

            const castType = this.getCastType(key)
            let value = this.castAttribute(key, attributes[key])

            if (value !== null && value !== undefined) {
                if (castType === 'custom_datetime' || castType === 'immutable_custom_datetime') {
                    value = formatDate(value as Temporal.ZonedDateTime, (cast as string).slice((cast as string).indexOf(':') + 1))
                } else if (['date', 'datetime', 'immutable_date', 'immutable_datetime'].includes(castType) || (this.isClassCastable(key) && isDateValue(value))) {
                    value = this.serializeDate(asDateTime(value))
                } else if (this.isClassCastable(key)) {
                    const caster = this.resolveCasterClass(key) as Partial<SerializesCastableAttributes>
                    value = typeof caster.serialize === 'function' ? caster.serialize(this, key, value, this.attributes) : value
                }
            }

            attributes[key] = toArrayable(value)
        }

        for (const key of Object.keys(this.getArrayableItems(Object.fromEntries(this.getAppends().map(key => [key, key]))))) {
            attributes[key] = this.mutateAttributeForArray(key, null)
        }

        return attributes
    }

    /** Laravel's `getArrayableItems`: only `visible` keys when set, never `hidden` ones. */
    protected getArrayableItems(values: Row): Row {
        const visible = this.getVisible()
        const hidden = this.getHidden()

        return Object.fromEntries(Object.entries(values).filter(([key]) => (visible.length === 0 || visible.includes(key)) && !hidden.includes(key)))
    }

    /** An accessor's (or class cast's) value as `toArray` writes it. */
    protected mutateAttributeForArray(key: string, value: unknown): unknown {
        if (this.isClassCastable(key)) {
            value = this.getClassCastableAttributeValue(key, value)
        } else if (this.hasAttributeGetMutator(key)) {
            value = this.mutateAttributeMarkedAttribute(key, value)
        }

        return isDateValue(value) ? this.serializeDate(asDateTime(value)) : toArrayable(value)
    }

    /** The visible attributes, with casts, accessors and dates as JSON writes them (relations come in phase 5). */
    toArray(): Row {
        return this.attributesToArray()
    }

    /** Called by `JSON.stringify`. */
    toJSON(): Row {
        return this.toArray()
    }

    // Internals

    protected modelClass(): typeof BaseModel {
        return this.constructor as typeof BaseModel
    }

    protected async performInsert(query: Builder<this>): Promise<boolean> {
        if (this.usesTimestamps()) {
            this.updateTimestamps()
        }

        const attributes = this.getAttributes()

        if (this.getIncrementing()) {
            const keyName = this.getKeyName()
            this.setAttribute(keyName, await query.insertGetId(attributes, keyName))
        } else {
            if (Object.keys(attributes).length === 0) {
                return true
            }

            await query.insert(attributes)
        }

        this.exists = true
        this.wasRecentlyCreated = true

        return true
    }

    protected async performUpdate(query: Builder<this>): Promise<boolean> {
        if (this.usesTimestamps()) {
            this.updateTimestamps()
        }

        const dirty = this.getDirty()

        if (Object.keys(dirty).length > 0) {
            await this.setKeysForSaveQuery(query).update(dirty)
            this.syncChanges()
        }

        return true
    }

    protected setKeysForSaveQuery(query: Builder<this>): Builder<this> {
        return query.whereKey(this.getKeyForSaveQuery())
    }

    protected setKeysForSelectQuery(query: Builder<this>): Builder<this> {
        return query.whereKey(this.getKeyForSaveQuery())
    }

    /** The key as it was loaded, so changing the key and saving updates the right row. */
    protected getKeyForSaveQuery(): unknown {
        const key = this.getKeyName()

        return key in this.original ? this.original[key] : this.getKey()
    }

    protected async incrementOrDecrement(column: string, amount: number, extra: Row, method: 'increment' | 'decrement'): Promise<number> {
        const query = this.newModelQuery()

        if (!this.exists) {
            return query[method](column, amount, extra)
        }

        this.setAttribute(column, Number(this.getAttribute(column) ?? 0) + (method === 'increment' ? amount : -amount))
        this.forceFill(extra)

        const affected = await this.setKeysForSaveQuery(query)[method](column, amount, extra)
        this.syncChanges()
        this.syncOriginalAttribute(column)

        return affected
    }
}

const attributeMethodCache = new WeakMap<object, Map<string, () => Attribute<unknown, unknown>>>()

/**
 * The `@attribute` methods of a model prototype by attribute name, read from the prototype chain
 * (never through the Proxy, where a missing name is read as an attribute). A subclass method without
 * the decorator hides the parent's accessor of the same name.
 */
function attributeMethodsOf(prototype: object): Map<string, () => Attribute<unknown, unknown>> {
    let methods = attributeMethodCache.get(prototype)

    if (methods === undefined) {
        methods = new Map()
        const seen = new Set<string>()

        for (let proto = prototype; proto !== BaseModel.prototype && proto !== null; proto = Object.getPrototypeOf(proto)) {
            for (const name of Object.getOwnPropertyNames(proto)) {
                if (seen.has(name)) {
                    continue
                }

                seen.add(name)
                const method = Object.getOwnPropertyDescriptor(proto, name)?.value
                const key = attributeNameOf(method)

                if (key !== undefined && !methods.has(key)) {
                    methods.set(key, method)
                }
            }
        }

        attributeMethodCache.set(prototype, methods)
    }

    return methods
}

function query<T extends Model>(model: ModelStatic<T>): Builder<T> {
    return new model().newQuery() as Builder<T>
}

function hasChanges(changes: Row, attributes: string[]): boolean {
    return attributes.length === 0 ? Object.keys(changes).length > 0 : attributes.some(key => key in changes)
}

type MethodKeys<O> = { [K in keyof O]-?: O[K] extends (...args: any[]) => any ? K : never }[keyof O] & string
type ArgsOf<O, K> = K extends keyof O ? O[K] extends (...args: infer A) => any ? A : never : never
type ResultOf<O, K> = K extends keyof O ? O[K] extends (...args: any[]) => infer R ? R : never : never

/** Builder methods forwarded as statics: every public one, except names `Model` itself has (static or instance). */
type ForwardedKeys = Exclude<MethodKeys<Builder<BaseModel>>, keyof typeof BaseModel | keyof BaseModel | 'constructor'>

/** `User.orderBy(...)` is `User.query().orderBy(...)`, with the builder's argument and result types for `User`. */
export type ForwardedStatics = {
    [K in ForwardedKeys]: <T extends BaseModel>(this: ModelStatic<T>, ...args: ArgsOf<Builder<T>, K>) => ResultOf<Builder<T>, K>
}

/** Names of public methods of the model builder and its query builder, found at runtime. */
function builderMethods(): string[] {
    const names = new Set<string>()

    for (let proto = Builder.prototype; proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
        for (const name of Object.getOwnPropertyNames(proto)) {
            if (typeof Object.getOwnPropertyDescriptor(proto, name)?.value === 'function') {
                names.add(name)
            }
        }
    }

    const own = new Set([...Object.getOwnPropertyNames(BaseModel), ...Object.getOwnPropertyNames(BaseModel.prototype)])

    return [...names].filter(name => !own.has(name) && name !== 'constructor')
}

for (const name of builderMethods()) {
    Object.defineProperty(BaseModel, name, {
        configurable: true,
        writable: true,
        value(this: ModelStatic<BaseModel>, ...args: unknown[]) {
            const builder = query(this) as unknown as Record<string, (...args: unknown[]) => unknown>

            return builder[name]!(...args)
        },
    })
}

/** Laravel's Eloquent `Model`: extend it (`class User extends Model`). */
export type Model = BaseModel
export const Model = BaseModel as typeof BaseModel & ForwardedStatics
