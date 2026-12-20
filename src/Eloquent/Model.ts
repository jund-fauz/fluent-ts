import type { KArray, KObject } from "@jund-fauz/j-kompact"
import { AsyncLocalStorage } from "node:async_hooks"
import { DB, type DatabaseManager } from "../Database/DatabaseManager.ts"
import type { Connection } from "../Database/Connection.ts"
import type { Row } from "../Database/Driver.ts"
import type { Expression } from "../Database/Expression.ts"
import type { Cursor, CursorPaginator } from "../Pagination/CursorPaginator.ts"
import type { LengthAwarePaginator } from "../Pagination/LengthAwarePaginator.ts"
import type { Paginator } from "../Pagination/Paginator.ts"
import type { Builder as QueryBuilder, Column, OperatorArgs, SubQuery } from "../Query/Builder.ts"
import { formatDate } from "../Support/Date.ts"
import { Str } from "../Support/Str.ts"
import { Builder, type ModelWhereArgs } from "./Builder.ts"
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

/** Keys JavaScript itself probes on any object (`await`, test matchers); never attributes. */
const protocolKeys = new Set(['then', 'asymmetricMatch', 'nodeType', '$$typeof', 'toBSON'])

/**
 * Columns live in `attributes`, as in Eloquent; `user.name` reads and writes them through a Proxy.
 * Declare columns with `declare` (`declare name: string`), never as class fields: a field would
 * hide the attribute behind its own value.
 */
const attributeAccess: ProxyHandler<Model> = {
    get(target, key, receiver) {
        if (typeof key === 'symbol' || key in target) {
            return Reflect.get(target, key, receiver)
        }

        if (protocolKeys.has(key)) {
            return undefined
        }

        return target.getAttribute(key)
    },

    set(target, key, value, receiver) {
        if (typeof key === 'symbol' || key in target) {
            return Reflect.set(target, key, value, receiver)
        }

        target.setAttribute(key, value)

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

/** Laravel's Eloquent `Model`. Settings Laravel keeps in instance properties are static here (decision 0010). */
export abstract class Model {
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

    /** Lets `fill` accept every attribute, until `reguard()`. */
    static unguard(state = true): void {
        Model.#unguarded = state
    }

    static reguard(): void {
        Model.#unguarded = false
    }

    static isUnguarded(): boolean {
        return Model.#unguarded || scope.getStore()?.unguarded === true
    }

    /** Runs `callback` without mass assignment checks; scoped to that call, also when it is async. */
    static unguarded<R>(callback: () => R): R {
        return withScope({ unguarded: true }, callback)
    }

    /** Runs `callback` without touching timestamps of this model class (and its subclasses). */
    static withoutTimestamps<R>(callback: () => R): R {
        return Model.withoutTimestampsOn([this], callback)
    }

    static withoutTimestampsOn<R>(models: Function[], callback: () => R): R {
        return withScope({ ignoreTimestampsOn: [...(scope.getStore()?.ignoreTimestampsOn ?? []), ...models] }, callback)
    }

    static isIgnoringTimestamps(model: Function = this): boolean {
        return (scope.getStore()?.ignoreTimestampsOn ?? []).some(ignored => model === ignored || model.prototype instanceof ignored)
    }

    /** Laravel's `shouldBeStrict`: prevents lazy loading, silently discarded attributes and missing attributes. */
    static shouldBeStrict(value = true): void {
        Model.preventLazyLoading(value)
        Model.preventSilentlyDiscardingAttributes(value)
        Model.preventAccessingMissingAttributes(value)
    }

    /** ⚠ Stored for phase 5 (relations); nothing is lazily loaded yet. */
    static preventLazyLoading(value = true): void {
        Model.#preventLazyLoading = value
    }

    static preventSilentlyDiscardingAttributes(value = true): void {
        Model.#preventSilentlyDiscardingAttributes = value
    }

    static preventAccessingMissingAttributes(value = true): void {
        Model.#preventAccessingMissingAttributes = value
    }

    static preventsLazyLoading(): boolean {
        return Model.#preventLazyLoading
    }

    static preventsSilentlyDiscardingAttributes(): boolean {
        return Model.#preventSilentlyDiscardingAttributes
    }

    static preventsAccessingMissingAttributes(): boolean {
        return Model.#preventAccessingMissingAttributes
    }

    // Static queries (Laravel's `__callStatic` forwards to a new query; here each one is declared)

    static query<T extends Model>(this: ModelStatic<T>): Builder<T> {
        return new this().newQuery() as Builder<T>
    }

    /** A query on another connection. */
    static on<T extends Model>(this: ModelStatic<T>, connection?: string): Builder<T> {
        return new this().setConnection(connection).newQuery() as Builder<T>
    }

    static all<T extends Model>(this: ModelStatic<T>, columns: Column[] = ['*']): Promise<KArray<T>> {
        return query(this).get(columns)
    }

    static select<T extends Model>(this: ModelStatic<T>, ...columns: Parameters<QueryBuilder['select']>): Builder<T> {
        return query(this).select(...columns)
    }

    static addSelect<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['addSelect']>): Builder<T> {
        return query(this).addSelect(...args)
    }

    static selectRaw<T extends Model>(this: ModelStatic<T>, expression: string, bindings?: unknown[]): Builder<T> {
        return query(this).selectRaw(expression, bindings)
    }

    static distinct<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['distinct']>): Builder<T> {
        return query(this).distinct(...args)
    }

    static where<T extends Model>(this: ModelStatic<T>, ...args: ModelWhereArgs<T>): Builder<T> {
        return query(this).where(...args)
    }

    static orWhere<T extends Model>(this: ModelStatic<T>, ...args: ModelWhereArgs<T>): Builder<T> {
        return query(this).orWhere(...args)
    }

    static whereNot<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereNot']>): Builder<T> {
        return query(this).whereNot(...args)
    }

    static whereKey<T extends Model>(this: ModelStatic<T>, id: unknown): Builder<T> {
        return query(this).whereKey(id)
    }

    static whereKeyNot<T extends Model>(this: ModelStatic<T>, id: unknown): Builder<T> {
        return query(this).whereKeyNot(id)
    }

    static whereIn<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereIn']>): Builder<T> {
        return query(this).whereIn(...args)
    }

    static whereNotIn<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereNotIn']>): Builder<T> {
        return query(this).whereNotIn(...args)
    }

    static whereNull<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereNull']>): Builder<T> {
        return query(this).whereNull(...args)
    }

    static whereNotNull<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereNotNull']>): Builder<T> {
        return query(this).whereNotNull(...args)
    }

    static whereBetween<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereBetween']>): Builder<T> {
        return query(this).whereBetween(...args)
    }

    static whereNotBetween<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereNotBetween']>): Builder<T> {
        return query(this).whereNotBetween(...args)
    }

    static whereColumn<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereColumn']>): Builder<T> {
        return query(this).whereColumn(...args)
    }

    static whereRaw<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereRaw']>): Builder<T> {
        return query(this).whereRaw(...args)
    }

    static whereLike<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereLike']>): Builder<T> {
        return query(this).whereLike(...args)
    }

    static whereDate<T extends Model>(this: ModelStatic<T>, column: Column, ...args: OperatorArgs): Builder<T> {
        return query(this).whereDate(column, ...args)
    }

    static whereTime<T extends Model>(this: ModelStatic<T>, column: Column, ...args: OperatorArgs): Builder<T> {
        return query(this).whereTime(column, ...args)
    }

    static whereDay<T extends Model>(this: ModelStatic<T>, column: Column, ...args: OperatorArgs): Builder<T> {
        return query(this).whereDay(column, ...args)
    }

    static whereMonth<T extends Model>(this: ModelStatic<T>, column: Column, ...args: OperatorArgs): Builder<T> {
        return query(this).whereMonth(column, ...args)
    }

    static whereYear<T extends Model>(this: ModelStatic<T>, column: Column, ...args: OperatorArgs): Builder<T> {
        return query(this).whereYear(column, ...args)
    }

    static whereExists<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereExists']>): Builder<T> {
        return query(this).whereExists(...args)
    }

    static whereAny<T extends Model>(this: ModelStatic<T>, columns: Column[], ...args: OperatorArgs): Builder<T> {
        return query(this).whereAny(columns, ...args)
    }

    static whereAll<T extends Model>(this: ModelStatic<T>, columns: Column[], ...args: OperatorArgs): Builder<T> {
        return query(this).whereAll(columns, ...args)
    }

    static whereNone<T extends Model>(this: ModelStatic<T>, columns: Column[], ...args: OperatorArgs): Builder<T> {
        return query(this).whereNone(columns, ...args)
    }

    static whereJsonContains<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereJsonContains']>): Builder<T> {
        return query(this).whereJsonContains(...args)
    }

    static whereJsonLength<T extends Model>(this: ModelStatic<T>, column: string, ...args: OperatorArgs): Builder<T> {
        return query(this).whereJsonLength(column, ...args)
    }

    static whereFullText<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['whereFullText']>): Builder<T> {
        return query(this).whereFullText(...args)
    }

    static join<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['join']>): Builder<T> {
        return query(this).join(...args)
    }

    static leftJoin<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['leftJoin']>): Builder<T> {
        return query(this).leftJoin(...args)
    }

    static rightJoin<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['rightJoin']>): Builder<T> {
        return query(this).rightJoin(...args)
    }

    static crossJoin<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['crossJoin']>): Builder<T> {
        return query(this).crossJoin(...args)
    }

    static groupBy<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['groupBy']>): Builder<T> {
        return query(this).groupBy(...args)
    }

    static having<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['having']>): Builder<T> {
        return query(this).having(...args)
    }

    static havingRaw<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['havingRaw']>): Builder<T> {
        return query(this).havingRaw(...args)
    }

    static orderBy<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['orderBy']>): Builder<T> {
        return query(this).orderBy(...args)
    }

    static orderByDesc<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['orderByDesc']>): Builder<T> {
        return query(this).orderByDesc(...args)
    }

    static orderByRaw<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['orderByRaw']>): Builder<T> {
        return query(this).orderByRaw(...args)
    }

    static latest<T extends Model>(this: ModelStatic<T>, column?: Column | SubQuery): Builder<T> {
        return query(this).latest(column)
    }

    static oldest<T extends Model>(this: ModelStatic<T>, column?: Column | SubQuery): Builder<T> {
        return query(this).oldest(column)
    }

    static inRandomOrder<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['inRandomOrder']>): Builder<T> {
        return query(this).inRandomOrder(...args)
    }

    static limit<T extends Model>(this: ModelStatic<T>, value: number): Builder<T> {
        return query(this).limit(value)
    }

    static take<T extends Model>(this: ModelStatic<T>, value: number): Builder<T> {
        return query(this).take(value)
    }

    static offset<T extends Model>(this: ModelStatic<T>, value: number): Builder<T> {
        return query(this).offset(value)
    }

    static skip<T extends Model>(this: ModelStatic<T>, value: number): Builder<T> {
        return query(this).skip(value)
    }

    static forPage<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['forPage']>): Builder<T> {
        return query(this).forPage(...args)
    }

    static lockForUpdate<T extends Model>(this: ModelStatic<T>): Builder<T> {
        return query(this).lockForUpdate()
    }

    static sharedLock<T extends Model>(this: ModelStatic<T>): Builder<T> {
        return query(this).sharedLock()
    }

    static when<T extends Model, V>(this: ModelStatic<T>, value: V | (() => V), callback: (query: Builder<T>, value: V) => unknown, fallback?: (query: Builder<T>, value: V) => unknown): Builder<T> {
        return query(this).when(value, callback, fallback)
    }

    static unless<T extends Model, V>(this: ModelStatic<T>, value: V | (() => V), callback: (query: Builder<T>, value: V) => unknown, fallback?: (query: Builder<T>, value: V) => unknown): Builder<T> {
        return query(this).unless(value, callback, fallback)
    }

    static find<T extends Model>(this: ModelStatic<T>, id: unknown[], columns?: Column[]): Promise<KArray<T>>
    static find<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T | null>
    static find<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T | KArray<T> | null> {
        return query(this).find(id, columns)
    }

    static findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown[], columns?: Column[]): Promise<KArray<T>>
    static findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T>
    static findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T | KArray<T>> {
        return query(this).findOrFail(id, columns)
    }

    static findMany<T extends Model>(this: ModelStatic<T>, ids: unknown[], columns?: Column[]): Promise<KArray<T>> {
        return query(this).findMany(ids, columns)
    }

    static findOr<T extends Model, U>(this: ModelStatic<T>, id: unknown, columns: Column[] | (() => U), callback?: () => U): Promise<T | U> {
        return query(this).findOr(id, columns, callback)
    }

    static findOrNew<T extends Model>(this: ModelStatic<T>, id: unknown, columns?: Column[]): Promise<T> {
        return query(this).findOrNew(id, columns)
    }

    static first<T extends Model>(this: ModelStatic<T>, columns?: Column[]): Promise<T | null> {
        return query(this).first(columns)
    }

    static firstOrFail<T extends Model>(this: ModelStatic<T>, columns?: Column[]): Promise<T> {
        return query(this).firstOrFail(columns)
    }

    static firstOr<T extends Model, U>(this: ModelStatic<T>, columns: Column[] | (() => U), callback?: () => U): Promise<T | U> {
        return query(this).firstOr(columns, callback)
    }

    static firstWhere<T extends Model>(this: ModelStatic<T>, ...args: ModelWhereArgs<T>): Promise<T | null> {
        return query(this).firstWhere(...args)
    }

    static firstOrNew<T extends Model>(this: ModelStatic<T>, attributes?: Row, values?: Row): Promise<T> {
        return query(this).firstOrNew(attributes, values)
    }

    static firstOrCreate<T extends Model>(this: ModelStatic<T>, attributes?: Row, values?: Row): Promise<T> {
        return query(this).firstOrCreate(attributes, values)
    }

    static createOrFirst<T extends Model>(this: ModelStatic<T>, attributes?: Row, values?: Row): Promise<T> {
        return query(this).createOrFirst(attributes, values)
    }

    static updateOrCreate<T extends Model>(this: ModelStatic<T>, attributes: Row, values?: Row): Promise<T> {
        return query(this).updateOrCreate(attributes, values)
    }

    static sole<T extends Model>(this: ModelStatic<T>, columns?: Column[]): Promise<T> {
        return query(this).sole(columns)
    }

    static value<T extends Model>(this: ModelStatic<T>, column: Column): Promise<unknown> {
        return query(this).value(column)
    }

    static pluck<T extends Model>(this: ModelStatic<T>, column: string): Promise<KArray<unknown>>
    static pluck<T extends Model>(this: ModelStatic<T>, column: string, key: string): Promise<KObject<unknown>>
    static pluck<T extends Model>(this: ModelStatic<T>, column: string, key?: string): Promise<KArray<unknown> | KObject<unknown>> {
        return key === undefined ? query(this).pluck(column) : query(this).pluck(column, key)
    }

    static count<T extends Model>(this: ModelStatic<T>, columns?: Column | Column[]): Promise<number> {
        return query(this).count(columns)
    }

    static max<T extends Model>(this: ModelStatic<T>, column: Column): Promise<unknown> {
        return query(this).max(column)
    }

    static min<T extends Model>(this: ModelStatic<T>, column: Column): Promise<unknown> {
        return query(this).min(column)
    }

    static sum<T extends Model>(this: ModelStatic<T>, column: Column): Promise<unknown> {
        return query(this).sum(column)
    }

    static avg<T extends Model>(this: ModelStatic<T>, column: Column): Promise<unknown> {
        return query(this).avg(column)
    }

    static exists<T extends Model>(this: ModelStatic<T>): Promise<boolean> {
        return query(this).exists()
    }

    static doesntExist<T extends Model>(this: ModelStatic<T>): Promise<boolean> {
        return query(this).doesntExist()
    }

    static chunk<T extends Model>(this: ModelStatic<T>, count: number, callback: (models: T[], page: number) => unknown): Promise<boolean> {
        return query(this).chunk(count, callback)
    }

    static chunkById<T extends Model>(this: ModelStatic<T>, count: number, callback: (models: T[], page: number) => unknown, column?: string, alias?: string): Promise<boolean> {
        return query(this).chunkById(count, callback, column, alias)
    }

    static each<T extends Model>(this: ModelStatic<T>, callback: (model: T, index: number) => unknown, count?: number): Promise<boolean> {
        return query(this).each(callback, count)
    }

    static lazy<T extends Model>(this: ModelStatic<T>, chunkSize?: number): AsyncGenerator<T> {
        return query(this).lazy(chunkSize)
    }

    static lazyById<T extends Model>(this: ModelStatic<T>, chunkSize?: number, column?: string, alias?: string): AsyncGenerator<T> {
        return query(this).lazyById(chunkSize, column, alias)
    }

    static cursor<T extends Model>(this: ModelStatic<T>): AsyncGenerator<T> {
        return query(this).cursor()
    }

    static paginate<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['paginate']>): Promise<LengthAwarePaginator<T>> {
        return query(this).paginate(...args)
    }

    static simplePaginate<T extends Model>(this: ModelStatic<T>, ...args: Parameters<QueryBuilder['simplePaginate']>): Promise<Paginator<T>> {
        return query(this).simplePaginate(...args)
    }

    static cursorPaginate<T extends Model>(this: ModelStatic<T>, perPage?: number | null, columns?: Column[], cursorName?: string, cursor?: Cursor | string | null): Promise<CursorPaginator<T>> {
        return query(this).cursorPaginate(perPage, columns, cursorName, cursor)
    }

    /** Creates and saves a model through mass assignment. */
    static create<T extends Model>(this: ModelStatic<T>, attributes?: Row): Promise<T> {
        return query(this).create(attributes)
    }

    static forceCreate<T extends Model>(this: ModelStatic<T>, attributes: Row): Promise<T> {
        return query(this).forceCreate(attributes)
    }

    static make<T extends Model>(this: ModelStatic<T>, attributes?: Row): T {
        return query(this).make(attributes)
    }

    /** Plain inserts, without models or timestamps (as in Laravel). */
    static insert<T extends Model>(this: ModelStatic<T>, values: Row | Row[]): Promise<boolean> {
        return query(this).insert(values)
    }

    static insertGetId<T extends Model>(this: ModelStatic<T>, values: Row, sequence?: string): Promise<number | string | bigint | null> {
        return query(this).insertGetId(values, sequence)
    }

    static insertOrIgnore<T extends Model>(this: ModelStatic<T>, values: Row | Row[]): Promise<number> {
        return query(this).insertOrIgnore(values)
    }

    static upsert<T extends Model>(this: ModelStatic<T>, values: Row | Row[], uniqueBy: string | string[], update?: string[] | Row | null): Promise<number> {
        return query(this).upsert(values, uniqueBy, update)
    }

    static truncate<T extends Model>(this: ModelStatic<T>): Promise<void> {
        return query(this).truncate()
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

    /** A new model of the same class, connection and table. */
    newInstance(attributes: Row = {}, exists = false): this {
        const model = new (this.constructor as new () => this)()
        model.exists = exists
        model.setConnection(this[CONNECTION])
        model[TABLE] = this[TABLE]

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
            } else if (totallyGuarded || Model.preventsSilentlyDiscardingAttributes()) {
                throw new MassAssignmentException(`Add [${key}] to fillable property to allow mass assignment on [${this.constructor.name}].`)
            }
        }

        const discarded = Object.keys(attributes).filter(key => !(key in fillable))

        if (discarded.length > 0 && Model.preventsSilentlyDiscardingAttributes()) {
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
        if (Model.isUnguarded() || this.getFillable().includes(key)) {
            return true
        }

        if (this.isGuarded(key)) {
            return false
        }

        return this.getFillable().length === 0 && !key.includes('.') && !key.startsWith('_')
    }

    /** ⚠ Laravel also guards columns missing from the table (a schema query); not done here. */
    isGuarded(key: string): boolean {
        const guarded = this.getGuarded()

        if (guarded.length === 0) {
            return false
        }

        return (guarded.length === 1 && guarded[0] === '*') || guarded.some(column => column.toLowerCase() === key.toLowerCase())
    }

    totallyGuarded(): boolean {
        const guarded = this.getGuarded()

        return this.getFillable().length === 0 && guarded.length === 1 && guarded[0] === '*'
    }

    protected fillableFromArray(attributes: Row): Row {
        const fillable = this.getFillable()

        if (fillable.length > 0 && !Model.isUnguarded()) {
            return Object.fromEntries(Object.entries(attributes).filter(([key]) => fillable.includes(key)))
        }

        return attributes
    }

    // Attributes

    /** Laravel returns `null` for a missing attribute (or throws in strict mode). */
    getAttribute(key: string): unknown {
        if (key in this.attributes) {
            return this.attributes[key]
        }

        if (this.exists && !this.wasRecentlyCreated && Model.preventsAccessingMissingAttributes()) {
            throw new MissingAttributeException(this.constructor.name, key)
        }

        return null
    }

    setAttribute(key: string, value: unknown): this {
        this.attributes[key] = value

        return this
    }

    getAttributes(): Row {
        return { ...this.attributes }
    }

    setRawAttributes(attributes: Row, sync = false): this {
        this.attributes = { ...attributes }

        if (sync) {
            this.syncOriginal()
        }

        return this
    }

    /** The given attributes, missing ones as `null`. */
    only(...keys: (string | string[])[]): Row {
        return Object.fromEntries(keys.flat().map(key => [key, this.getAttribute(key)]))
    }

    getOriginal(): Row
    getOriginal(key: string, fallback?: unknown): unknown
    getOriginal(key?: string, fallback: unknown = null): unknown {
        if (key === undefined) {
            return { ...this.original }
        }

        return key in this.original ? this.original[key] : fallback
    }

    /** ⚠ Same as `getOriginal` until casts (phase 3). */
    getRawOriginal(): Row
    getRawOriginal(key: string, fallback?: unknown): unknown
    getRawOriginal(key?: string, fallback: unknown = null): unknown {
        return key === undefined ? this.getOriginal() : this.getOriginal(key, fallback)
    }

    syncOriginal(): this {
        this.original = { ...this.attributes }

        return this
    }

    syncOriginalAttribute(attribute: string): this {
        return this.syncOriginalAttributes(attribute)
    }

    syncOriginalAttributes(...attributes: (string | string[])[]): this {
        for (const key of attributes.flat()) {
            this.original[key] = this.attributes[key]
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

        for (const [key, value] of Object.entries(this.attributes)) {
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

    /** Laravel's comparison: the same value, or numbers with the same text; dates by time. */
    originalIsEquivalent(key: string): boolean {
        if (!(key in this.original)) {
            return false
        }

        const value = this.attributes[key]
        const original = this.original[key]

        if (value === original) {
            return true
        }

        if (value === null || value === undefined || original === null || original === undefined) {
            return false
        }

        if (value instanceof Date && original instanceof Date) {
            return value.getTime() === original.getTime()
        }

        return isNumeric(value) && isNumeric(original) && String(value) === String(original)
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
        return this.modelClass().timestamps && !Model.isIgnoringTimestamps(this.constructor)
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

    freshTimestamp(): Date {
        return new Date()
    }

    freshTimestampString(): string {
        return this.fromDateTime(this.freshTimestamp())
    }

    /** A date as the database stores it, in `dateFormat` (UTC). Other values are returned as they are. */
    fromDateTime(value: Date): string
    fromDateTime<V>(value: V): V | string
    fromDateTime(value: unknown): unknown {
        return value instanceof Date ? formatDate(value, this.getDateFormat()) : value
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
        model.setRawAttributes(Object.fromEntries(Object.entries(this.attributes).filter(([key]) => !skip.includes(key))))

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

    /** ⚠ The attributes as they are; `hidden`, casts and appends come in phase 3. */
    toArray(): Row {
        return this.getAttributes()
    }

    toJSON(): Row {
        return this.toArray()
    }

    // Internals

    protected modelClass(): typeof Model {
        return this.constructor as typeof Model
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

function query<T extends Model>(model: ModelStatic<T>): Builder<T> {
    return new model().newQuery() as Builder<T>
}

function hasChanges(changes: Row, attributes: string[]): boolean {
    return attributes.length === 0 ? Object.keys(changes).length > 0 : attributes.some(key => key in changes)
}
