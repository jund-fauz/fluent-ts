import { KObject } from "@jund-fauz/j-kompact"
import type { Connection } from "../Database/Connection.ts"
import type { Row } from "../Database/Driver.ts"
import { Expression } from "../Database/Expression.ts"
import { UniqueConstraintViolationException } from "../Database/QueryException.ts"
import type { Cursor, CursorPaginator } from "../Pagination/CursorPaginator.ts"
import type { LengthAwarePaginator } from "../Pagination/LengthAwarePaginator.ts"
import type { Paginator } from "../Pagination/Paginator.ts"
import { Builder as QueryBuilder, type Bool, type CollectionResult, type Column, type KeyedResult, type Operator, type SubQuery } from "../Query/Builder.ts"
import { RecordsNotFoundException } from "../Query/Exceptions.ts"
import { ModelNotFoundException } from "./Exceptions.ts"
import type { CastType } from "./Casts/CastsAttributes.ts"
import type { Attributes, Model } from "./Model.ts"
import type { Models, ModelsResult } from "./Models.ts"

/**
 * The arguments of `where`, typed per column. Like Laravel, with three arguments the second one is an
 * operator, or a value when it is not a known operator: then the third argument is ignored.
 */
export type WhereArgs<T> = {
    [K in keyof T & string]:
        | [column: K, operatorOrValue: T[K]]
        | [column: K, operatorOrValue: Operator | T[K], value: T[K]]
}[keyof T & string]

/** A column the model does not declare: qualified (`users.id`) or a JSON path (`meta.lang`). */
export type QualifiedColumn = `${string}.${string}`

/** Every form of `where` on a model's builder; plain column names are checked against the model. */
export type ModelWhereArgs<T extends Model> =
    | WhereArgs<Attributes<T>>
    | [column: QualifiedColumn | Expression, operatorOrValue?: unknown, value?: unknown, boolean?: Bool]
    | [column: (keyof Attributes<T> & string) | QualifiedColumn, operator: string, value: (query: QueryBuilder) => unknown, boolean?: Bool]
    | [column: (query: Builder<T>) => unknown, operatorOrValue?: undefined, value?: undefined, boolean?: Bool]
    | [column: Partial<Attributes<T>> | [string, ...unknown[]][], operatorOrValue?: undefined, value?: undefined, boolean?: Bool]

type PerPage = number | ((total: number) => number) | null

const afterLast = (value: string, search: string): string => value.slice(value.lastIndexOf(search) + 1)

/**
 * Laravel's Eloquent `Builder`: a query builder that returns models. ⚠ In Laravel it wraps a
 * `Query\Builder` and forwards calls through `__call`; here it extends it, so every query method is
 * available with its type, and `getQuery()` returns the builder itself (decision 0010).
 */
export class Builder<T extends Model> extends QueryBuilder<T, ModelWhereArgs<T>> {
    constructor(connection: Connection, public model: T) {
        super(connection)
        this.fromTable(model.getTable())
    }

    // The model

    getModel(): T {
        return this.model
    }

    setModel(model: T): this {
        this.model = model

        return this.fromTable(model.getTable())
    }

    /** ⚠ The builder itself (Laravel returns the wrapped query builder); use `toBase()` for a plain copy. */
    getQuery(): QueryBuilder<T, ModelWhereArgs<T>> {
        return this
    }

    /** A plain query builder with this query's clauses, returning rows. */
    toBase(): QueryBuilder {
        const base = Object.assign(new QueryBuilder(this.connection), this.clone()) as QueryBuilder & { model?: unknown }
        delete base.model

        return base
    }

    newModelInstance(attributes: Row = {}): T {
        return this.model.newInstance(attributes).setConnection(this.connection.getName())
    }

    /** Models for rows, as `Models` (or an array with `returnPlainObject`), like Laravel's `hydrate`. */
    hydrate(rows: Row[]): ModelsResult<T> {
        return this.collectModels(rows.map(row => this.model.newFromBuilder(row, this.connection.getName())))
    }

    /** Hydrates the rows of a raw `select`, like Laravel's `fromQuery`. */
    async fromQuery(query: string, bindings: unknown[] = []): Promise<ModelsResult<T>> {
        return this.hydrate(await this.connection.select(query, bindings))
    }

    // Wheres

    /** `where <table>.<key> = ?`, or `in (...)` for several ids or models. */
    whereKey(id: unknown): this {
        return this.addKeyWhere(id, false)
    }

    whereKeyNot(id: unknown): this {
        return this.addKeyWhere(id, true)
    }

    // Reading

    override async get(columns: Column[] = ['*']): Promise<ModelsResult<T>> {
        return this.hydrate(await this.getRows(columns))
    }

    getModels(columns: Column[] = ['*']): Promise<ModelsResult<T>> {
        return this.get(columns)
    }

    override find(id: unknown[], columns?: Column[]): Promise<ModelsResult<T>>
    override find(id: unknown, columns?: Column[]): Promise<T | null>
    override async find(id: unknown, columns: Column[] = ['*']): Promise<T | ModelsResult<T> | null> {
        if (Array.isArray(id)) {
            return this.findMany(id, columns)
        }

        return this.whereKey(id).first(columns)
    }

    async findMany(ids: unknown[], columns: Column[] = ['*']): Promise<ModelsResult<T>> {
        return ids.length === 0 ? this.collectModels([]) : this.whereKey(ids).get(columns)
    }

    /** Throws `ModelNotFoundException` when the model, or any of the models, is missing. */
    findOrFail(id: unknown[], columns?: Column[]): Promise<ModelsResult<T>>
    findOrFail(id: unknown, columns?: Column[]): Promise<T>
    async findOrFail(id: unknown, columns: Column[] = ['*']): Promise<T | ModelsResult<T>> {
        if (Array.isArray(id)) {
            const ids = [...new Set(id)]
            const models = await this.findMany(ids, columns)

            if (models.length !== ids.length) {
                const found = models.map(model => String(model.getKey()))

                throw new ModelNotFoundException().setModel(this.modelName(), ids.filter(key => !found.includes(String(key))))
            }

            return models
        }

        const model = await this.find(id, columns)

        if (model === null) {
            throw new ModelNotFoundException().setModel(this.modelName(), id)
        }

        return model
    }

    async findOrNew(id: unknown, columns: Column[] = ['*']): Promise<T> {
        return (await this.find(id, columns)) ?? this.newModelInstance()
    }

    override async findOr<U>(id: unknown, columns: Column[] | (() => U), callback?: () => U): Promise<T | U> {
        const [list, fallback] = typeof columns === 'function' ? [['*'], columns] : [columns, callback!]

        return (await this.find(id, list)) ?? fallback()
    }

    override async firstOrFail(columns: Column[] = ['*']): Promise<T> {
        const model = await this.first(columns)

        if (model === null) {
            throw new ModelNotFoundException().setModel(this.modelName())
        }

        return model
    }

    async firstOr<U>(columns: Column[] | (() => U), callback?: () => U): Promise<T | U> {
        const [list, fallback] = typeof columns === 'function' ? [['*'], columns] : [columns, callback!]

        return (await this.first(list)) ?? fallback()
    }

    firstWhere(...args: ModelWhereArgs<T>): Promise<T | null> {
        return this.where(...args).first()
    }

    override async sole(columns: Column[] = ['*']): Promise<T> {
        try {
            return await super.sole(columns)
        } catch (error) {
            if (error instanceof RecordsNotFoundException) {
                throw new ModelNotFoundException().setModel(this.modelName())
            }

            throw error
        }
    }

    /** Casts for this query only, Laravel's `withCasts`: the models it returns get them too. */
    withCasts(casts: Record<string, CastType>): this {
        this.model.mergeCasts(casts)

        return this
    }

    /** Like Laravel, the values go through the model's accessor, cast or date handling when it has one. */
    override pluck(column: string): Promise<CollectionResult<unknown>>
    override pluck(column: string, key: string): Promise<KeyedResult<unknown>>
    override async pluck(column: string, key?: string): Promise<CollectionResult<unknown> | KeyedResult<unknown>> {
        const results = key === undefined ? await super.pluck(column) : await super.pluck(column, key)
        const name = column.startsWith(`${this.model.getTable()}.`) ? column.slice(this.model.getTable().length + 1) : column

        if (!this.model.hasAnyGetMutator(name) && !this.model.hasCast(name) && !this.model.getDates().includes(name)) {
            return results
        }

        const transform = (value: unknown): unknown => this.model.newFromBuilder({ [name]: value }).getAttribute(name)

        if (Array.isArray(results)) {
            return this.collect(results.map(transform))
        }

        const entries = results instanceof KObject ? Object.entries(results.toJSON()) : Object.entries(results)

        return this.collectKeyed(Object.fromEntries(entries.map(([each, value]) => [each, transform(value)])))
    }

    /** The attribute of the first model, like Laravel (a raw expression is read from the row). */
    override async value(column: Column): Promise<unknown> {
        if (column instanceof Expression) {
            return super.value(column)
        }

        return (await this.first([column]))?.getAttribute(afterLast(column, '.')) ?? null
    }

    override async soleValue(column: Column): Promise<unknown> {
        if (column instanceof Expression) {
            return super.soleValue(column)
        }

        return (await this.sole([column])).getAttribute(afterLast(column, '.'))
    }

    // Creating

    make(attributes: Row = {}): T {
        return this.newModelInstance(attributes)
    }

    async create(attributes: Row = {}): Promise<T> {
        const model = this.newModelInstance(attributes)
        await model.save()

        return model
    }

    /** `create` without mass assignment checks. */
    async forceCreate(attributes: Row): Promise<T> {
        const model = this.newModelInstance().forceFill(attributes)
        await model.save()

        return model
    }

    /** The first model matching `attributes`, or a new unsaved one with `attributes` and `values`. */
    async firstOrNew(attributes: Row = {}, values: Row = {}): Promise<T> {
        return (await this.clone().addWhereMap(attributes).first()) ?? this.newModelInstance({ ...attributes, ...values })
    }

    /** The first model matching `attributes`, or a new saved one (through `createOrFirst`, like Laravel 11). */
    async firstOrCreate(attributes: Row = {}, values: Row = {}): Promise<T> {
        return (await this.clone().addWhereMap(attributes).first()) ?? this.createOrFirst(attributes, values)
    }

    /**
     * Creates the model; if a unique index refuses it, returns the existing one instead. Inside a
     * transaction the insert runs in a savepoint, so the failure does not abort the transaction.
     */
    async createOrFirst(attributes: Row = {}, values: Row = {}): Promise<T> {
        try {
            return await this.withSavepointIfNeeded(() => this.clone().create({ ...attributes, ...values }))
        } catch (error) {
            if (error instanceof UniqueConstraintViolationException) {
                return this.clone().addWhereMap(attributes).firstOrFail()
            }

            throw error
        }
    }

    async updateOrCreate(attributes: Row, values: Row = {}): Promise<T> {
        const model = await this.firstOrCreate(attributes, values)

        if (!model.wasRecentlyCreated) {
            await model.fill(values).save()
        }

        return model
    }

    // Writing

    /** Also sets `updated_at`, like Laravel. `increment` and `decrement` go through here too. */
    override update(values: Row): Promise<number> {
        return super.update(this.addUpdatedAtColumn(values))
    }

    /** Adds `created_at` and `updated_at` to each row, and `updated_at` to the updated columns. */
    override upsert(values: Row | Row[], uniqueBy: string | string[], update?: string[] | Row | null): Promise<number> {
        const rows = [values].flat()

        if (rows.length === 0) {
            return Promise.resolve(0)
        }

        return super.upsert(this.addTimestampsToUpsertValues(rows), uniqueBy, this.addUpdatedAtToUpsertColumns(update ?? Object.keys(rows[0]!)))
    }

    override delete(): Promise<number> {
        return super.delete()
    }

    forceDelete(): Promise<number> {
        return super.delete()
    }

    // Order and pagination defaults from the model

    override latest(column?: Column | SubQuery): this {
        return super.latest(column ?? this.model.getCreatedAtColumn() ?? 'created_at')
    }

    override oldest(column?: Column | SubQuery): this {
        return super.oldest(column ?? this.model.getCreatedAtColumn() ?? 'created_at')
    }

    override paginate(perPage?: PerPage, columns: Column[] = ['*'], pageName = 'page', page?: number, total?: number | (() => number | Promise<number>)): Promise<LengthAwarePaginator<T>> {
        return super.paginate(perPage ?? this.model.getPerPage(), columns, pageName, page, total)
    }

    override simplePaginate(perPage?: number | null, columns: Column[] = ['*'], pageName = 'page', page?: number): Promise<Paginator<T>> {
        return super.simplePaginate(perPage ?? this.model.getPerPage(), columns, pageName, page)
    }

    override cursorPaginate(perPage?: number | null, columns: Column[] = ['*'], cursorName = 'cursor', cursor?: Cursor | string | null): Promise<CursorPaginator<T>> {
        return super.cursorPaginate(perPage ?? this.model.getPerPage(), columns, cursorName, cursor)
    }

    override chunkById(count: number, callback: (models: T[], page: number) => unknown, column?: string, alias?: string): Promise<boolean> {
        return super.chunkById(count, callback, column ?? this.model.getKeyName(), alias)
    }

    override chunkByIdDesc(count: number, callback: (models: T[], page: number) => unknown, column?: string, alias?: string): Promise<boolean> {
        return super.chunkByIdDesc(count, callback, column ?? this.model.getKeyName(), alias)
    }

    override eachById(callback: (model: T, index: number) => unknown, count = 1000, column?: string, alias?: string): Promise<boolean> {
        return super.eachById(callback, count, column ?? this.model.getKeyName(), alias)
    }

    override lazyById(chunkSize = 1000, column?: string, alias?: string): AsyncGenerator<T> {
        return super.lazyById(chunkSize, column ?? this.model.getKeyName(), alias)
    }

    override lazyByIdDesc(chunkSize = 1000, column?: string, alias?: string): AsyncGenerator<T> {
        return super.lazyByIdDesc(chunkSize, column ?? this.model.getKeyName(), alias)
    }

    // Internals

    /** Nested wheres get a builder of the same model, like Laravel's `newQueryWithoutRelationships`. */
    protected override forNestedWhere(): QueryBuilder {
        const query = this.model.newQueryWithoutScopes()

        if (this.from !== undefined) {
            query.fromTable(this.from)
        }

        return query as unknown as QueryBuilder
    }

    /** A list of models as `Models` (the model's `newCollection`), or the array itself with `returnPlainObject`. */
    protected collectModels(models: T[]): ModelsResult<T> {
        return (this.returnsPlainObjects() ? models : this.model.newCollection(models)) as ModelsResult<T>
    }

    protected addWhereMap(attributes: Row): this {
        return Object.keys(attributes).length === 0 ? this : this.addWhere(attributes)
    }

    protected addKeyWhere(id: unknown, not: boolean): this {
        const key = this.model.getQualifiedKeyName()
        const normalize = (value: unknown): unknown => {
            const resolved = typeof (value as Model | null)?.getKey === 'function' ? (value as Model).getKey() : value

            return this.model.getKeyType() === 'string' && resolved !== null && resolved !== undefined ? String(resolved) : resolved
        }

        if (Array.isArray(id)) {
            return not ? this.whereNotIn(key, id.map(normalize)) : this.whereIn(key, id.map(normalize))
        }

        return this.addWhere(key, not ? '!=' : '=', normalize(id))
    }

    protected addUpdatedAtColumn(values: Row): Row {
        const column = this.model.getUpdatedAtColumn()

        if (!this.model.usesTimestamps() || column === null || column in values) {
            return values
        }

        return { [column]: this.model.freshTimestampString(), ...values }
    }

    protected addTimestampsToUpsertValues(rows: Row[]): Row[] {
        if (!this.model.usesTimestamps()) {
            return rows
        }

        const timestamp = this.model.freshTimestampString()
        const columns = [this.model.getCreatedAtColumn(), this.model.getUpdatedAtColumn()].filter(column => column !== null)

        return rows.map(row => ({ ...Object.fromEntries(columns.map(column => [column, timestamp])), ...row }))
    }

    /** ⚠ Only for a list of columns; an object of new values is left as is. */
    protected addUpdatedAtToUpsertColumns(update: string[] | Row): string[] | Row {
        const column = this.model.getUpdatedAtColumn()

        if (!this.model.usesTimestamps() || column === null || !Array.isArray(update) || update.includes(column)) {
            return update
        }

        return [...update, column]
    }

    protected withSavepointIfNeeded<R>(callback: () => Promise<R>): Promise<R> {
        return this.connection.transactionLevel() > 0 ? this.connection.transaction(callback) : callback()
    }

    protected modelName(): string {
        return this.model.constructor.name
    }
}
