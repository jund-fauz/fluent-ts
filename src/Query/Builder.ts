import { KObject } from "@jund-fauz/j-kompact"
import { Collection } from "../Support/Array/Collection.ts"
import type { Connection, ConnectionOptions } from "../Database/Connection.ts"
import type { Row } from "../Database/Driver.ts"
import { Expression } from "../Database/Expression.ts"
import { Cursor, CursorPaginator } from "../Pagination/CursorPaginator.ts"
import { LengthAwarePaginator } from "../Pagination/LengthAwarePaginator.ts"
import { Paginator } from "../Pagination/Paginator.ts"
import { MultipleRecordsFoundException, RecordNotFoundException, RecordsNotFoundException } from "./Exceptions.ts"
import type { Grammar } from "./Grammars/Grammar.ts"
import { inQueryScope } from "./Grammars/scope.ts"

/** A query builder of any row type, e.g. a model builder used as a subquery. */
export type AnyBuilder = Builder<any, any>

/**
 * Type-level settings the app declares to match its runtime options (decision 0014). TypeScript cannot
 * read `returnPlainObject` from `addConnection`, so an app that turns it on says so here, in a `.d.ts`
 * file that `bun fluent config:types` writes:
 *
 * ```ts
 * declare module "fluent-ts" {
 *     interface FluentConfig { returnPlainObject: true } // `boolean` when only some connections use it
 * }
 * ```
 */
export interface FluentConfig {}

/** The `returnPlainObject` setting `FluentConfig` declares: `true`, `false` (not declared) or `boolean`. */
export type PlainSetting = FluentConfig extends { returnPlainObject: infer P } ? P : false

/**
 * A list result, Laravel's Collection: a {@link Collection} (decision 0021), or a plain array when
 * `FluentConfig` declares `returnPlainObject: true`. Declared `boolean`, it is either one, so narrow
 * with `instanceof Collection` before Collection methods.
 */
export type CollectionResult<T> = [PlainSetting] extends [true] ? T[]
    : [PlainSetting] extends [false] ? Collection<T>
    : Collection<T> | T[]

/** A keyed result: a `KObject`, or a plain object per `FluentConfig`, like {@link CollectionResult}. */
export type KeyedResult<T> = [PlainSetting] extends [true] ? Record<string, T>
    : [PlainSetting] extends [false] ? KObject<T>
    : KObject<T> | Record<string, T>

/** Laravel's `Builder::$operators`; a grammar may add its own. Compared case-insensitively. */
export const operators = [
    '=', '<', '>', '<=', '>=', '<>', '!=', '<=>',
    'like', 'like binary', 'not like', 'ilike',
    '&', '&~', '|', '^', '<<', '>>',
    'rlike', 'not rlike', 'regexp', 'not regexp',
    '~', '~*', '!~', '!~*', 'similar to', 'not similar to', 'not ilike', '~~*', '!~~*',
] as const

export type Operator = typeof operators[number] | Uppercase<typeof operators[number]>

export type Column = string | Expression
export type Bool = 'and' | 'or' | 'and not' | 'or not'
export type SubQuery = AnyBuilder | ((query: AnyBuilder) => unknown)
export type DateWhereType = 'Date' | 'Time' | 'Day' | 'Month' | 'Year'

export type Where =
    | { type: 'Basic'; column: Column; operator: string; value: unknown; boolean: Bool }
    | { type: 'Null' | 'NotNull'; column: Column; boolean: Bool }
    | { type: 'In' | 'NotIn'; column: Column; values: unknown[]; boolean: Bool }
    | { type: 'InSub' | 'NotInSub'; column: Column; query: AnyBuilder; boolean: Bool }
    | { type: 'Between'; column: Column; values: [unknown, unknown]; not: boolean; boolean: Bool }
    | { type: 'BetweenColumns'; column: Column; values: [Column, Column]; not: boolean; boolean: Bool }
    | { type: 'Column'; first: Column; operator: string; second: Column; boolean: Bool }
    | { type: 'Nested'; query: AnyBuilder; boolean: Bool }
    | { type: 'Sub'; column: Column; operator: string; query: AnyBuilder; boolean: Bool }
    | { type: 'Exists' | 'NotExists'; query: AnyBuilder; boolean: Bool }
    | { type: DateWhereType; column: Column; operator: string; value: unknown; boolean: Bool }
    | { type: 'Raw'; sql: string; boolean: Bool }
    | { type: 'Like'; column: Column; value: unknown; caseSensitive: boolean; not: boolean; boolean: Bool }
    | { type: 'JsonContains'; column: string; value: unknown; not: boolean; boolean: Bool }
    | { type: 'JsonLength'; column: string; operator: string; value: unknown; boolean: Bool }
    | { type: 'Fulltext'; columns: Column[]; value: string; options: FulltextOptions; boolean: Bool }

export type FulltextOptions = {
    /** MariaDB/MySQL: `natural` (default) or `boolean`. PostgreSQL: `plain` (default), `phrase` or `websearch`. */
    mode?: 'natural' | 'boolean' | 'plain' | 'phrase' | 'websearch'
    /** MariaDB/MySQL: `with query expansion`. */
    expanded?: boolean
    /** PostgreSQL text search configuration, default `english`. */
    language?: string
}

export type Having =
    | { type: 'Basic'; column: Column; operator: string; value: unknown; boolean: Bool }
    | { type: 'Null' | 'NotNull'; column: Column; boolean: Bool }
    | { type: 'Between'; column: Column; values: [unknown, unknown]; not: boolean; boolean: Bool }
    | { type: 'Raw'; sql: string; boolean: Bool }

export type Order =
    | { type?: undefined; column: Column; direction: 'asc' | 'desc' }
    | { type: 'Raw'; sql: string }

export type BindingType = 'select' | 'from' | 'join' | 'where' | 'groupBy' | 'having' | 'order' | 'union' | 'unionOrder'

export type Aggregate = { function: string; columns: Column[] }

/** `where({ a: 1, b: 2 })` or `where([['a', 1], ['b', '>', 2]])`. */
export type WhereMap = Record<string, unknown> | [string, ...unknown[]][]

/** Any value `where` compares with; `object` covers dates, arrays, expressions and subquery builders. */
export type WhereValue = string | number | boolean | bigint | null | undefined | object

/**
 * The arguments of `where` and `orWhere` on a query builder. With two arguments `operatorOrValue`
 * is the value; a closure as the value is a subquery. A subclass narrows them (the model builder
 * checks columns against the model).
 */
export type QueryWhereArgs = [
    column: Column | SubQuery | WhereMap,
    operatorOrValue?: WhereValue | ((query: Builder) => unknown),
    value?: WhereValue | ((query: Builder) => unknown),
    boolean?: Bool,
]

type JoinFirst = Column | ((join: JoinClause) => unknown)

/** The two optional forms of `whereDate`, `whereJsonLength`, `whereAny`, ...: `(value)` or `(operator, value)`. */
export type OperatorArgs = [value: unknown] | [operatorOrValue: unknown, value: unknown]

const isSubQuery = (value: unknown): value is SubQuery => value instanceof Builder || typeof value === 'function'

const isWhereMap = (value: unknown): value is WhereMap =>
    typeof value === 'object' && value !== null && !(value instanceof Expression) && !(value instanceof Builder)

/**
 * Laravel's `Query\Builder`: works on tables and returns plain rows.
 * Method names, arguments and defaults follow Laravel (decision 0007).
 */
export class Builder<TRow = Row, TWhere extends unknown[] = QueryWhereArgs> {
    columns: Column[] | null = null
    distinctColumns: boolean | Column[] = false
    from?: Column
    joins: JoinClause[] = []
    wheres: Where[] = []
    groups: Column[] = []
    havings: Having[] = []
    orders: Order[] = []
    limitValue?: number
    offsetValue?: number
    unions: { query: Builder; all: boolean }[] = []
    unionOrders: Order[] = []
    unionLimit?: number
    unionOffset?: number
    aggregateValue?: Aggregate
    lockValue?: boolean | string
    beforeQueryCallbacks: ((query: AnyBuilder) => void)[] = []

    bindings: Record<BindingType, unknown[]> = {
        select: [], from: [], join: [], where: [], groupBy: [], having: [], order: [], union: [], unionOrder: [],
    }

    readonly grammar: Grammar

    /** Options of this query; unset ones come from the connection (`ConnectionOptions`). */
    queryOptions: ConnectionOptions = {}

    constructor(readonly connection: Connection) {
        this.grammar = connection.getQueryGrammar()
    }

    /** Overrides the connection's options for this query: `DB.table('users').options({ returnPlainObject: true })`. */
    options(options: ConnectionOptions): this {
        this.queryOptions = { ...this.queryOptions, ...options }

        return this
    }

    /** Whether results are plain arrays and objects instead of `Collection` and `KObject`. */
    returnsPlainObjects(): boolean {
        return this.queryOptions.returnPlainObject ?? this.connection.options.returnPlainObject ?? false
    }

    // Select

    select(...columns: (Column | Column[] | Record<string, SubQuery>)[]): this {
        this.columns = []
        this.bindings.select = []

        return this.addSelect(...(columns.length === 0 ? ['*'] : columns))
    }

    /** Columns, or `{ alias: subquery }` for subquery columns. */
    addSelect(...columns: (Column | Column[] | Record<string, SubQuery>)[]): this {
        for (const column of columns.flat()) {
            if (typeof column === 'string' || column instanceof Expression) {
                this.columns = [...(this.columns ?? []), column]
            } else {
                for (const [as, query] of Object.entries(column)) {
                    this.selectSub(query, as)
                }
            }
        }

        return this
    }

    selectSub(query: SubQuery, as: string): this {
        const [sql, bindings] = this.createSub(query)

        return this.selectRaw(`(${sql}) as ${this.grammar.wrap(as)}`, bindings)
    }

    selectRaw(expression: string, bindings: unknown[] = []): this {
        this.columns = [...(this.columns ?? []), new Expression(expression)]

        return this.addBinding(bindings, 'select')
    }

    /** With columns, PostgreSQL compiles `distinct on (...)`. */
    distinct(...columns: Column[]): this {
        this.distinctColumns = columns.length > 0 ? columns : true

        return this
    }

    // From

    /** Laravel's `from($table, $as)`; a subquery needs `as`. */
    fromTable(table: Column | SubQuery, as?: string): this {
        if (isSubQuery(table)) {
            return this.fromSub(table, as ?? 'sub')
        }

        this.from = as === undefined || table instanceof Expression ? table : `${table} as ${as}`

        return this
    }

    fromSub(query: SubQuery, as: string): this {
        const [sql, bindings] = this.createSub(query)

        return this.fromRaw(`(${sql}) as ${this.grammar.wrapTable(as)}`, bindings)
    }

    fromRaw(expression: string, bindings: unknown[] = []): this {
        this.from = new Expression(expression)
        this.bindings.from = [...bindings]

        return this
    }

    // Joins

    join(table: Column, first: JoinFirst, operator?: string | null, second?: Column | null, type = 'inner', where = false): this {
        const join = new JoinClause(this, type, table)

        if (typeof first === 'function') {
            first(join)
        } else if (where) {
            join.where(first, operator ?? '=', second)
        } else {
            join.on(first, operator, second)
        }

        this.joins.push(join)

        return this.addBinding(join.getBindings(), 'join')
    }

    /** The join condition compares with a value (bound) instead of a column. */
    joinWhere(table: Column, first: Column, operator: string, second: unknown, type = 'inner'): this {
        return this.join(table, first, operator, second as Column, type, true)
    }

    leftJoin(table: Column, first: JoinFirst, operator?: string | null, second?: Column | null): this {
        return this.join(table, first, operator, second, 'left')
    }

    leftJoinWhere(table: Column, first: Column, operator: string, second: unknown): this {
        return this.joinWhere(table, first, operator, second, 'left')
    }

    rightJoin(table: Column, first: JoinFirst, operator?: string | null, second?: Column | null): this {
        return this.join(table, first, operator, second, 'right')
    }

    rightJoinWhere(table: Column, first: Column, operator: string, second: unknown): this {
        return this.joinWhere(table, first, operator, second, 'right')
    }

    crossJoin(table: Column, first?: JoinFirst, operator?: string | null, second?: Column | null): this {
        if (first !== undefined) {
            return this.join(table, first, operator, second, 'cross')
        }

        this.joins.push(new JoinClause(this, 'cross', table))

        return this
    }

    joinSub(query: SubQuery, as: string, first: JoinFirst, operator?: string | null, second?: Column | null, type = 'inner', where = false): this {
        const [sql, bindings] = this.createSub(query)
        this.addBinding(bindings, 'join')

        return this.join(new Expression(`(${sql}) as ${this.grammar.wrapTable(as)}`), first, operator, second, type, where)
    }

    leftJoinSub(query: SubQuery, as: string, first: JoinFirst, operator?: string | null, second?: Column | null): this {
        return this.joinSub(query, as, first, operator, second, 'left')
    }

    rightJoinSub(query: SubQuery, as: string, first: JoinFirst, operator?: string | null, second?: Column | null): this {
        return this.joinSub(query, as, first, operator, second, 'right')
    }

    /** `join lateral`: PostgreSQL and MySQL; not MariaDB or SQLite (feature `lateral`). */
    joinLateral(query: SubQuery, as: string, type: 'inner' | 'left' = 'inner'): this {
        const [sql, bindings] = this.createSub(query)
        const join = new JoinClause(this, type, new Expression(`(${sql}) as ${this.grammar.wrapTable(as)}`))
        join.lateral = true
        this.joins.push(join)

        return this.addBinding(bindings, 'join')
    }

    leftJoinLateral(query: SubQuery, as: string): this {
        return this.joinLateral(query, as, 'left')
    }

    // Where

    /**
     * Laravel's `where`. With two arguments `operatorOrValue` is the value. With three it is the
     * operator, or the value when it is not a known operator (then `value` is ignored).
     * A closure as the only argument nests the conditions in parentheses; an object or array adds
     * one condition per entry.
     */
    where(...args: TWhere): this {
        return this.addWhere(...(args as unknown as QueryWhereArgs))
    }

    orWhere(...args: TWhere): this {
        return this.addOrWhere(...(args as unknown as QueryWhereArgs))
    }

    /** `where` without the argument type of a subclass; internal calls go through here. */
    protected addWhere(column: Column | SubQuery | WhereMap, ...rest: [operatorOrValue?: unknown, value?: unknown, boolean?: Bool]): this {
        const boolean = rest[2] ?? 'and'

        if (rest.length === 0 && typeof column === 'function') {
            return this.whereNested(column, boolean)
        }

        if (isWhereMap(column)) {
            return this.addArrayOfWheres(column, boolean)
        }

        const [operator, value] = this.prepareValueAndOperator(rest.length + 1, rest[0], rest[1])

        // A subquery as the column: `where(fn, '>', 5)` compiles `(select ...) > ?`.
        if (isSubQuery(column)) {
            const [sql, bindings] = this.createSub(column)

            return this.addBinding(bindings, 'where').whereRaw(`(${sql}) ${operator} ?`, [value], boolean)
        }

        if (isSubQuery(value)) {
            return this.whereSub(column, operator, value, boolean)
        }

        if (value === null) {
            return this.whereNull(column, boolean, operator !== '=')
        }

        this.wheres.push({ type: 'Basic', column, operator, value, boolean })

        return value instanceof Expression ? this : this.addBinding(value, 'where')
    }

    protected addOrWhere(column: Column | SubQuery | WhereMap, ...rest: [operatorOrValue?: unknown, value?: unknown, boolean?: Bool]): this {
        if (rest.length === 0) {
            return typeof column === 'function' ? this.whereNested(column, 'or') : this.addArrayOfWheres(column as WhereMap, 'or')
        }

        return rest.length === 1 ? this.addWhere(column, '=', rest[0], 'or') : this.addWhere(column, rest[0], rest[1], 'or')
    }

    /** Negates the condition: `where not (...)`. */
    whereNot(column: Column | SubQuery | WhereMap, ...rest: [operatorOrValue?: unknown, value?: unknown]): this {
        return this.addNotWhere(column, rest, 'and not')
    }

    orWhereNot(column: Column | SubQuery | WhereMap, ...rest: [operatorOrValue?: unknown, value?: unknown]): this {
        return this.addNotWhere(column, rest, 'or not')
    }

    whereColumn(first: Column | [Column, Column, Column?][], operator?: string | null, second?: Column | null, boolean: Bool = 'and'): this {
        if (Array.isArray(first)) {
            return this.whereNested(query => {
                for (const [a, b, c] of first) {
                    query.whereColumn(a, b as string, c ?? null)
                }
            }, boolean)
        }

        let op = operator ?? '='
        let other = second

        if (other === undefined || other === null || this.invalidOperator(op)) {
            [op, other] = ['=', operator as Column]
        }

        this.wheres.push({ type: 'Column', first, operator: op, second: other, boolean })

        return this
    }

    orWhereColumn(first: Column | [Column, Column, Column?][], operator?: string | null, second?: Column | null): this {
        return this.whereColumn(first, operator, second, 'or')
    }

    whereRaw(sql: string, bindings: unknown[] = [], boolean: Bool = 'and'): this {
        this.wheres.push({ type: 'Raw', sql, boolean })

        return this.addBinding(bindings, 'where')
    }

    orWhereRaw(sql: string, bindings: unknown[] = []): this {
        return this.whereRaw(sql, bindings, 'or')
    }

    whereLike(column: Column, value: unknown, caseSensitive = false, boolean: Bool = 'and', not = false): this {
        this.wheres.push({ type: 'Like', column, value, caseSensitive, not, boolean })

        return value instanceof Expression ? this : this.addBinding(this.grammar.prepareLikeValue(value, caseSensitive), 'where')
    }

    orWhereLike(column: Column, value: unknown, caseSensitive = false): this {
        return this.whereLike(column, value, caseSensitive, 'or')
    }

    whereNotLike(column: Column, value: unknown, caseSensitive = false, boolean: Bool = 'and'): this {
        return this.whereLike(column, value, caseSensitive, boolean, true)
    }

    orWhereNotLike(column: Column, value: unknown, caseSensitive = false): this {
        return this.whereNotLike(column, value, caseSensitive, 'or')
    }

    /** An empty list matches nothing (`0 = 1`), like Laravel. */
    whereIn(column: Column, values: Iterable<unknown> | SubQuery, boolean: Bool = 'and', not = false): this {
        if (isSubQuery(values)) {
            const query = this.toSubQueryBuilder(values)
            this.wheres.push({ type: not ? 'NotInSub' : 'InSub', column, query, boolean })

            return this.addBinding(query.getBindings(), 'where')
        }

        const list = [...values]
        this.wheres.push({ type: not ? 'NotIn' : 'In', column, values: list, boolean })

        return this.addBinding(list.filter(value => !(value instanceof Expression)), 'where')
    }

    orWhereIn(column: Column, values: Iterable<unknown> | SubQuery): this {
        return this.whereIn(column, values, 'or')
    }

    whereNotIn(column: Column, values: Iterable<unknown> | SubQuery, boolean: Bool = 'and'): this {
        return this.whereIn(column, values, boolean, true)
    }

    orWhereNotIn(column: Column, values: Iterable<unknown> | SubQuery): this {
        return this.whereNotIn(column, values, 'or')
    }

    whereNull(columns: Column | Column[], boolean: Bool = 'and', not = false): this {
        for (const column of [columns].flat()) {
            this.wheres.push({ type: not ? 'NotNull' : 'Null', column, boolean })
        }

        return this
    }

    orWhereNull(columns: Column | Column[]): this {
        return this.whereNull(columns, 'or')
    }

    whereNotNull(columns: Column | Column[], boolean: Bool = 'and'): this {
        return this.whereNull(columns, boolean, true)
    }

    orWhereNotNull(columns: Column | Column[]): this {
        return this.whereNotNull(columns, 'or')
    }

    whereBetween(column: Column, values: Iterable<unknown>, boolean: Bool = 'and', not = false): this {
        const [from, to] = [...values]
        this.wheres.push({ type: 'Between', column, values: [from, to], not, boolean })

        return this.addBinding([from, to].filter(value => !(value instanceof Expression)), 'where')
    }

    orWhereBetween(column: Column, values: Iterable<unknown>): this {
        return this.whereBetween(column, values, 'or')
    }

    whereNotBetween(column: Column, values: Iterable<unknown>, boolean: Bool = 'and'): this {
        return this.whereBetween(column, values, boolean, true)
    }

    orWhereNotBetween(column: Column, values: Iterable<unknown>): this {
        return this.whereNotBetween(column, values, 'or')
    }

    whereBetweenColumns(column: Column, values: [Column, Column], boolean: Bool = 'and', not = false): this {
        this.wheres.push({ type: 'BetweenColumns', column, values, not, boolean })

        return this
    }

    orWhereBetweenColumns(column: Column, values: [Column, Column]): this {
        return this.whereBetweenColumns(column, values, 'or')
    }

    whereNotBetweenColumns(column: Column, values: [Column, Column], boolean: Bool = 'and'): this {
        return this.whereBetweenColumns(column, values, boolean, true)
    }

    orWhereNotBetweenColumns(column: Column, values: [Column, Column]): this {
        return this.whereNotBetweenColumns(column, values, 'or')
    }

    whereDate(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Date', column, args, 'and')
    }

    orWhereDate(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Date', column, args, 'or')
    }

    whereTime(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Time', column, args, 'and')
    }

    orWhereTime(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Time', column, args, 'or')
    }

    whereDay(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Day', column, args, 'and')
    }

    orWhereDay(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Day', column, args, 'or')
    }

    whereMonth(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Month', column, args, 'and')
    }

    orWhereMonth(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Month', column, args, 'or')
    }

    whereYear(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Year', column, args, 'and')
    }

    orWhereYear(column: Column, ...args: OperatorArgs): this {
        return this.addDateBasedWhere('Year', column, args, 'or')
    }

    whereNested(callback: (query: Builder) => unknown, boolean: Bool = 'and'): this {
        const query = this.forNestedWhere()
        callback(query)

        return this.addNestedWhereQuery(query, boolean)
    }

    addNestedWhereQuery(query: Builder, boolean: Bool = 'and'): this {
        if (query.wheres.length > 0) {
            this.wheres.push({ type: 'Nested', query, boolean })
            this.addBinding(query.bindings.where, 'where')
        }

        return this
    }

    whereExists(callback: SubQuery, boolean: Bool = 'and', not = false): this {
        const query = this.toSubQueryBuilder(callback)
        this.wheres.push({ type: not ? 'NotExists' : 'Exists', query, boolean })

        return this.addBinding(query.getBindings(), 'where')
    }

    orWhereExists(callback: SubQuery, not = false): this {
        return this.whereExists(callback, 'or', not)
    }

    whereNotExists(callback: SubQuery, boolean: Bool = 'and'): this {
        return this.whereExists(callback, boolean, true)
    }

    orWhereNotExists(callback: SubQuery): this {
        return this.orWhereExists(callback, true)
    }

    /** At least one of the columns matches. */
    whereAny(columns: Column[], ...args: OperatorArgs): this {
        return this.addMultiColumnWhere(columns, args, 'or', 'and')
    }

    orWhereAny(columns: Column[], ...args: OperatorArgs): this {
        return this.addMultiColumnWhere(columns, args, 'or', 'or')
    }

    /** Every column matches. */
    whereAll(columns: Column[], ...args: OperatorArgs): this {
        return this.addMultiColumnWhere(columns, args, 'and', 'and')
    }

    orWhereAll(columns: Column[], ...args: OperatorArgs): this {
        return this.addMultiColumnWhere(columns, args, 'and', 'or')
    }

    /** None of the columns matches. */
    whereNone(columns: Column[], ...args: OperatorArgs): this {
        return this.addMultiColumnWhere(columns, args, 'or', 'and not')
    }

    orWhereNone(columns: Column[], ...args: OperatorArgs): this {
        return this.addMultiColumnWhere(columns, args, 'or', 'or not')
    }

    /** JSON containment; `column` may be a path such as `options.languages`. Not SQLite. */
    whereJsonContains(column: string, value: unknown, boolean: Bool = 'and', not = false): this {
        this.wheres.push({ type: 'JsonContains', column, value, not, boolean })

        return value instanceof Expression ? this : this.addBinding(this.grammar.prepareBindingForJsonContains(value), 'where')
    }

    orWhereJsonContains(column: string, value: unknown): this {
        return this.whereJsonContains(column, value, 'or')
    }

    whereJsonDoesntContain(column: string, value: unknown, boolean: Bool = 'and'): this {
        return this.whereJsonContains(column, value, boolean, true)
    }

    orWhereJsonDoesntContain(column: string, value: unknown): this {
        return this.whereJsonDoesntContain(column, value, 'or')
    }

    whereJsonLength(column: string, ...args: OperatorArgs): this {
        return this.addJsonLengthWhere(column, args, 'and')
    }

    orWhereJsonLength(column: string, ...args: OperatorArgs): this {
        return this.addJsonLengthWhere(column, args, 'or')
    }

    /** Full-text search: MariaDB/MySQL `match ... against`, PostgreSQL `to_tsvector @@`; not SQLite. */
    whereFullText(columns: Column | Column[], value: string, options: FulltextOptions = {}, boolean: Bool = 'and'): this {
        this.wheres.push({ type: 'Fulltext', columns: [columns].flat(), value, options, boolean })

        return this.addBinding(value, 'where')
    }

    orWhereFullText(columns: Column | Column[], value: string, options: FulltextOptions = {}): this {
        return this.whereFullText(columns, value, options, 'or')
    }

    // Group and having

    groupBy(...groups: (Column | Column[])[]): this {
        this.groups.push(...groups.flat())

        return this
    }

    groupByRaw(sql: string, bindings: unknown[] = []): this {
        this.groups.push(new Expression(sql))

        return this.addBinding(bindings, 'groupBy')
    }

    having(column: Column, ...rest: [operatorOrValue: unknown, value?: unknown, boolean?: Bool]): this {
        const boolean = rest[2] ?? 'and'
        const [operator, value] = this.prepareValueAndOperator(rest.length + 1, rest[0], rest[1])

        if (value === null) {
            return this.havingNull(column, boolean, operator !== '=')
        }

        this.havings.push({ type: 'Basic', column, operator, value, boolean })

        return value instanceof Expression ? this : this.addBinding(value, 'having')
    }

    orHaving(column: Column, ...rest: [operatorOrValue: unknown, value?: unknown]): this {
        return rest.length === 1 ? this.having(column, '=', rest[0], 'or') : this.having(column, rest[0], rest[1], 'or')
    }

    havingNull(columns: Column | Column[], boolean: Bool = 'and', not = false): this {
        for (const column of [columns].flat()) {
            this.havings.push({ type: not ? 'NotNull' : 'Null', column, boolean })
        }

        return this
    }

    orHavingNull(column: Column): this {
        return this.havingNull(column, 'or')
    }

    havingNotNull(columns: Column | Column[], boolean: Bool = 'and'): this {
        return this.havingNull(columns, boolean, true)
    }

    orHavingNotNull(column: Column): this {
        return this.havingNotNull(column, 'or')
    }

    havingBetween(column: Column, values: Iterable<unknown>, boolean: Bool = 'and', not = false): this {
        const [from, to] = [...values]
        this.havings.push({ type: 'Between', column, values: [from, to], not, boolean })

        return this.addBinding([from, to].filter(value => !(value instanceof Expression)), 'having')
    }

    orHavingBetween(column: Column, values: Iterable<unknown>): this {
        return this.havingBetween(column, values, 'or')
    }

    havingNotBetween(column: Column, values: Iterable<unknown>, boolean: Bool = 'and'): this {
        return this.havingBetween(column, values, boolean, true)
    }

    havingRaw(sql: string, bindings: unknown[] = [], boolean: Bool = 'and'): this {
        this.havings.push({ type: 'Raw', sql, boolean })

        return this.addBinding(bindings, 'having')
    }

    orHavingRaw(sql: string, bindings: unknown[] = []): this {
        return this.havingRaw(sql, bindings, 'or')
    }

    // Order, limit, offset

    orderBy(column: Column | SubQuery, direction: string = 'asc'): this {
        const lower = direction.toLowerCase()

        if (lower !== 'asc' && lower !== 'desc') {
            throw new TypeError('Order direction must be "asc" or "desc".')
        }

        const union = this.unions.length > 0
        let target: Column

        if (isSubQuery(column)) {
            const [sql, bindings] = this.createSub(column)
            this.addBinding(bindings, union ? 'unionOrder' : 'order')
            target = new Expression(`(${sql})`)
        } else {
            target = column
        }

        this[union ? 'unionOrders' : 'orders'].push({ column: target, direction: lower })

        return this
    }

    orderByDesc(column: Column | SubQuery): this {
        return this.orderBy(column, 'desc')
    }

    latest(column: Column | SubQuery = 'created_at'): this {
        return this.orderBy(column, 'desc')
    }

    oldest(column: Column | SubQuery = 'created_at'): this {
        return this.orderBy(column, 'asc')
    }

    inRandomOrder(seed: string | number = ''): this {
        return this.orderByRaw(this.grammar.compileRandom(seed))
    }

    orderByRaw(sql: string, bindings: unknown[] = []): this {
        const union = this.unions.length > 0
        this[union ? 'unionOrders' : 'orders'].push({ type: 'Raw', sql })

        return this.addBinding(bindings, union ? 'unionOrder' : 'order')
    }

    /** Removes every order, then optionally orders by a new column. */
    reorder(column?: Column | SubQuery, direction = 'asc'): this {
        this.orders = []
        this.unionOrders = []
        this.bindings.order = []
        this.bindings.unionOrder = []

        return column === undefined ? this : this.orderBy(column, direction)
    }

    limit(value: number | null): this {
        const property = this.unions.length > 0 ? 'unionLimit' : 'limitValue'

        if (value === null) {
            this[property] = undefined
        } else if (value >= 0) {
            this[property] = Math.trunc(value)
        }

        return this
    }

    take(value: number | null): this {
        return this.limit(value)
    }

    offset(value: number | null): this {
        this[this.unions.length > 0 ? 'unionOffset' : 'offsetValue'] = value === null ? undefined : Math.max(0, Math.trunc(value))

        return this
    }

    skip(value: number | null): this {
        return this.offset(value)
    }

    forPage(page: number, perPage = 15): this {
        return this.offset((page - 1) * perPage).limit(perPage)
    }

    /** The page of rows with an id below `lastId`, newest first. */
    forPageBeforeId(perPage = 15, lastId: unknown = 0, column = 'id'): this {
        this.orders = this.removeExistingOrdersFor(column)

        if (lastId !== null && lastId !== undefined) {
            this.addWhere(column, '<', lastId)
        }

        return this.orderBy(column, 'desc').limit(perPage)
    }

    /** The page of rows with an id above `lastId`. */
    forPageAfterId(perPage = 15, lastId: unknown = 0, column = 'id'): this {
        this.orders = this.removeExistingOrdersFor(column)

        if (lastId !== null && lastId !== undefined) {
            this.addWhere(column, '>', lastId)
        }

        return this.orderBy(column, 'asc').limit(perPage)
    }

    // Union

    union(query: SubQuery, all = false): this {
        const builder = this.toSubQueryBuilder(query)
        this.unions.push({ query: builder, all })

        return this.addBinding(builder.getBindings(), 'union')
    }

    unionAll(query: SubQuery): this {
        return this.union(query, true)
    }

    // Locks

    /** `true` locks for update, `false` is a shared lock, a string is used as is. Ignored by SQLite. */
    lock(value: boolean | string = true): this {
        this.lockValue = value

        return this
    }

    lockForUpdate(): this {
        return this.lock(true)
    }

    sharedLock(): this {
        return this.lock(false)
    }

    // Conditional

    when<V>(value: V | ((query: this) => V), callback: (query: this, value: V) => unknown, otherwise?: (query: this, value: V) => unknown): this {
        const resolved = typeof value === 'function' ? (value as (query: this) => V)(this) : value

        if (resolved) {
            callback(this, resolved)
        } else if (otherwise) {
            otherwise(this, resolved)
        }

        return this
    }

    unless<V>(value: V | ((query: this) => V), callback: (query: this, value: V) => unknown, otherwise?: (query: this, value: V) => unknown): this {
        const resolved = typeof value === 'function' ? (value as (query: this) => V)(this) : value

        if (!resolved) {
            callback(this, resolved)
        } else if (otherwise) {
            otherwise(this, resolved)
        }

        return this
    }

    tap(callback: (query: this) => unknown): this {
        callback(this)

        return this
    }

    /** Runs `callback` on the builder right before its SQL is compiled. */
    beforeQuery(callback: (query: Builder) => void): this {
        this.beforeQueryCallbacks.push(callback)

        return this
    }

    // Reading

    /**
     * The rows as a `Collection` (decision 0021), or a plain array with
     * `returnPlainObject`; a row is a plain object, like Laravel's `stdClass`.
     */
    async get(columns: Column[] = ['*']): Promise<CollectionResult<TRow>> {
        return this.collect(await this.getRows(columns) as TRow[])
    }

    async first(columns: Column[] = ['*']): Promise<TRow | null> {
        return (await this.clone().limit(1).get(columns))[0] ?? null
    }

    async firstOrFail(columns: Column[] = ['*'], message?: string): Promise<TRow> {
        const row = await this.first(columns)

        if (row === null) {
            throw new RecordNotFoundException(message)
        }

        return row
    }

    /** Exactly one row, else `RecordsNotFoundException` or `MultipleRecordsFoundException`. */
    async sole(columns: Column[] = ['*']): Promise<TRow> {
        const rows = await this.clone().limit(2).get(columns)

        if (rows.length === 0) {
            throw new RecordsNotFoundException()
        }

        if (rows.length > 1) {
            throw new MultipleRecordsFoundException(rows.length)
        }

        return rows[0]!
    }

    async find(id: unknown, columns: Column[] = ['*']): Promise<TRow | null> {
        return this.clone().addWhere('id', '=', id).first(columns)
    }

    async findOr<T>(id: unknown, columns: Column[] | (() => T), callback?: () => T): Promise<TRow | T> {
        const [list, fallback] = typeof columns === 'function' ? [['*'], columns] : [columns, callback!]

        return (await this.find(id, list)) ?? fallback()
    }

    async value(column: Column): Promise<unknown> {
        const row = (await this.clone().limit(1).getRows([column]))[0]

        return row === undefined ? null : Object.values(row)[0] ?? null
    }

    async soleValue(column: Column): Promise<unknown> {
        const rows = await this.clone().limit(2).getRows([column])

        if (rows.length === 0) {
            throw new RecordsNotFoundException()
        }

        if (rows.length > 1) {
            throw new MultipleRecordsFoundException(rows.length)
        }

        return Object.values(rows[0]!)[0] ?? null
    }

    async rawValue(expression: string, bindings: unknown[] = []): Promise<unknown> {
        const row = (await this.clone().selectRaw(expression, bindings).limit(1).getRows())[0]

        return row === undefined ? null : Object.values(row)[0] ?? null
    }

    /**
     * Values of one column as a list, or keyed by another column (a `KObject`, or a plain object
     * with `returnPlainObject`).
     */
    pluck(column: string): Promise<CollectionResult<unknown>>
    pluck(column: string, key: string): Promise<KeyedResult<unknown>>
    async pluck(column: string, key?: string): Promise<CollectionResult<unknown> | KeyedResult<unknown>> {
        const valueName = this.stripTableForPluck(column)
        const rows = await this.onceWithColumns(key === undefined ? [column] : [column, key], () => this.runSelect())

        if (key === undefined) {
            return this.collect(rows.map(row => row[valueName]))
        }

        const keyName = this.stripTableForPluck(key)

        return this.collectKeyed(Object.fromEntries(rows.map(row => [String(row[keyName]), row[valueName]])))
    }

    async implode(column: string, glue = ''): Promise<string> {
        return (await this.pluck(column)).map(String).join(glue)
    }

    async exists(): Promise<boolean> {
        this.applyBeforeQueryCallbacks()
        const row = await this.connection.selectOne(inQueryScope(this, () => this.grammar.compileExists(this)), this.getBindings())

        return row !== null && (row.exists === true || Number(row.exists) === 1)
    }

    async doesntExist(): Promise<boolean> {
        return !(await this.exists())
    }

    async existsOr<T>(callback: () => T): Promise<true | T> {
        return (await this.exists()) ? true : callback()
    }

    async doesntExistOr<T>(callback: () => T): Promise<true | T> {
        return (await this.doesntExist()) ? true : callback()
    }

    // Aggregates

    /** Always a number, like Laravel's `(int)` cast. */
    async count(columns: Column | Column[] = '*'): Promise<number> {
        return Number(await this.aggregate('count', [columns].flat()) ?? 0)
    }

    min(column: Column): Promise<unknown> {
        return this.aggregate('min', [column])
    }

    max(column: Column): Promise<unknown> {
        return this.aggregate('max', [column])
    }

    /** 0 when there are no rows, like Laravel. The value is what the driver returns (a string for decimals). */
    async sum(column: Column): Promise<unknown> {
        return (await this.aggregate('sum', [column])) || 0
    }

    avg(column: Column): Promise<unknown> {
        return this.aggregate('avg', [column])
    }

    average(column: Column): Promise<unknown> {
        return this.avg(column)
    }

    async aggregate(fn: string, columns: Column[] = ['*']): Promise<unknown> {
        const keepColumns = this.unions.length > 0 || this.havings.length > 0
        const query = this.cloneWithout(keepColumns ? [] : ['columns']).cloneWithoutBindings(keepColumns ? [] : ['select'])
        query.aggregateValue = { function: fn, columns }

        const rows = await query.getRows(columns)

        return rows[0]?.aggregate ?? null
    }

    /** The total for `paginate`: grouped or union queries are counted through a subquery, like Laravel. */
    async getCountForPagination(columns: Column[] = ['*']): Promise<number> {
        const without = ['orders', 'limitValue', 'offsetValue', 'unionOrders', 'unionLimit', 'unionOffset'] as const

        if (this.groups.length > 0 || this.havings.length > 0 || this.unions.length > 0) {
            const inner = this.cloneWithout([...without]).cloneWithoutBindings(['order', 'unionOrder'])

            if (inner.columns === null) {
                inner.columns = columns
            }

            return this.newQuery().fromSub(inner, 'aggregate_table').count()
        }

        return this.cloneWithout([...without, 'columns']).cloneWithoutBindings(['order', 'unionOrder', 'select']).count(columns)
    }

    // Big results

    /** Calls `callback` per chunk of rows; returning `false` stops. Needs an order, like Laravel. */
    async chunk(count: number, callback: (rows: TRow[], page: number) => unknown): Promise<boolean> {
        this.enforceOrderBy()

        for (let page = 1; ; page++) {
            const rows = await this.clone().forPage(page, count).get()

            if (rows.length === 0) {
                return true
            }

            if ((await callback(rows, page)) === false) {
                return false
            }

            if (rows.length !== count) {
                return true
            }
        }
    }

    chunkById(count: number, callback: (rows: TRow[], page: number) => unknown, column = 'id', alias?: string): Promise<boolean> {
        return this.orderedChunkById(count, callback, column, alias, false)
    }

    chunkByIdDesc(count: number, callback: (rows: TRow[], page: number) => unknown, column = 'id', alias?: string): Promise<boolean> {
        return this.orderedChunkById(count, callback, column, alias, true)
    }

    each(callback: (row: TRow, index: number) => unknown, count = 1000): Promise<boolean> {
        return this.chunk(count, async (rows, page) => {
            for (const [index, row] of rows.entries()) {
                if ((await callback(row, (page - 1) * count + index)) === false) return false
            }
        })
    }

    eachById(callback: (row: TRow, index: number) => unknown, count = 1000, column = 'id', alias?: string): Promise<boolean> {
        return this.chunkById(count, async (rows, page) => {
            for (const [index, row] of rows.entries()) {
                if ((await callback(row, (page - 1) * count + index)) === false) return false
            }
        }, column, alias)
    }

    /** ⚠ Laravel returns a LazyCollection; here an async iterable for `for await`. Needs an order. */
    async *lazy(chunkSize = 1000): AsyncGenerator<TRow> {
        if (chunkSize < 1) {
            throw new RangeError('The chunk size should be at least 1')
        }

        this.enforceOrderBy()

        for (let page = 1; ; page++) {
            const rows = await this.clone().forPage(page, chunkSize).get()

            yield* rows

            if (rows.length < chunkSize) {
                return
            }
        }
    }

    lazyById(chunkSize = 1000, column = 'id', alias?: string): AsyncGenerator<TRow> {
        return this.orderedLazyById(chunkSize, column, alias, false)
    }

    lazyByIdDesc(chunkSize = 1000, column = 'id', alias?: string): AsyncGenerator<TRow> {
        return this.orderedLazyById(chunkSize, column, alias, true)
    }

    /**
     * ⚠ Laravel streams rows of one query through an unbuffered cursor. Drivers here return the whole
     * result, so this runs one query and yields its rows: it saves no memory; use `lazy` for that.
     */
    async *cursor(): AsyncGenerator<TRow> {
        yield* await this.get()
    }

    // Pagination

    async paginate(perPage: number | ((total: number) => number) = 15, columns: Column[] = ['*'], pageName = 'page', page?: number, total?: number | (() => number | Promise<number>)): Promise<LengthAwarePaginator<TRow>> {
        const current = page ?? Paginator.resolveCurrentPage(pageName)
        const resolvedTotal = typeof total === 'function' ? await total() : total ?? await this.getCountForPagination(columns)
        const size = typeof perPage === 'function' ? perPage(resolvedTotal) : perPage
        const items = resolvedTotal > 0 ? await this.clone().forPage(current, size).get(columns) : []

        return new LengthAwarePaginator(items, resolvedTotal, size, current, { path: Paginator.resolveCurrentPath(), pageName })
    }

    async simplePaginate(perPage = 15, columns: Column[] = ['*'], pageName = 'page', page?: number): Promise<Paginator<TRow>> {
        const current = page ?? Paginator.resolveCurrentPage(pageName)
        const items = await this.clone().offset((current - 1) * perPage).limit(perPage + 1).get(columns)

        return new Paginator(items, perPage, current, { path: Paginator.resolveCurrentPath(), pageName })
    }

    /** Needs an order. The cursor holds the ordered columns' values of the last (or first) row of the page. */
    async cursorPaginate(perPage = 15, columns: Column[] = ['*'], cursorName = 'cursor', cursor?: Cursor | string | null): Promise<CursorPaginator<TRow>> {
        const resolved = cursor instanceof Cursor ? cursor : Cursor.fromEncoded(cursor ?? Paginator.resolveCursor(cursorName))
        const query = this.clone()
        query.enforceOrderBy()

        const orders = (query.unions.length > 0 ? query.unionOrders : query.orders).map(order => {
            if (order.type === 'Raw' || typeof order.column !== 'string') {
                throw new TypeError('Only orders by column name can be used with cursor pagination.')
            }

            return { column: order.column, direction: order.direction, key: this.stripTableForPluck(order.column) }
        })

        if (resolved) {
            const pointsToNext = resolved.pointsToNextItems()
            const add = (index: number, builder: Builder): void => {
                const { column, direction, key } = orders[index]!
                const value = resolved.parameter(key)

                builder.addWhere(column, (direction === 'asc') === pointsToNext ? '>' : '<', value)

                if (index + 1 < orders.length) {
                    builder.addOrWhere((nested: Builder) => nested.addWhere(column, '=', value).addWhere((inner: Builder) => add(index + 1, inner)))
                }
            }

            query.addWhere(builder => add(0, builder as Builder))

            if (!pointsToNext) {
                query.reorder()

                for (const { column, direction } of orders) {
                    query.orderBy(column, direction === 'asc' ? 'desc' : 'asc')
                }
            }
        }

        const rows = await query.limit(perPage + 1).get(columns)

        return new CursorPaginator(rows, perPage, resolved, {
            path: Paginator.resolveCurrentPath(),
            cursorName,
            parameters: orders.map(order => order.key),
        })
    }

    // Writing

    /** Inserts one row or many; like Laravel, the columns of each row are sorted by name. */
    async insert(values: Row | Row[]): Promise<boolean> {
        const rows = this.normalizeInsert(values)

        if (rows === null) {
            return true
        }

        this.applyBeforeQueryCallbacks()

        return this.connection.insert(inQueryScope(this, () => this.grammar.compileInsert(this, rows)), this.insertBindings(rows))
    }

    /** Inserts a row and returns its id: `RETURNING` on PostgreSQL, the driver's last insert id elsewhere. */
    async insertGetId(values: Row, sequence = 'id'): Promise<number | string | bigint | null> {
        const rows = this.normalizeInsert(values) ?? [{}]
        const sql = inQueryScope(this, () => this.grammar.compileInsertGetId(this, rows, sequence))
        const bindings = this.insertBindings(rows)

        if (this.grammar.insertGetIdUsesReturning) {
            return normalizeId((await this.connection.selectOne(sql, bindings))?.[sequence] ?? null)
        }

        return normalizeId((await this.connection.run(sql, bindings)).lastInsertId)
    }

    /** Returns the number of inserted rows; duplicates are skipped. */
    async insertOrIgnore(values: Row | Row[]): Promise<number> {
        const rows = this.normalizeInsert(values)

        if (rows === null) {
            return 0
        }

        return this.connection.affectingStatement(inQueryScope(this, () => this.grammar.compileInsertOrIgnore(this, rows)), this.insertBindings(rows))
    }

    async insertUsing(columns: string[], query: SubQuery): Promise<number> {
        const [sql, bindings] = this.createSub(query)

        return this.connection.affectingStatement(inQueryScope(this, () => this.grammar.compileInsertUsing(this, columns, sql)), bindings)
    }

    async insertOrIgnoreUsing(columns: string[], query: SubQuery): Promise<number> {
        const [sql, bindings] = this.createSub(query)

        return this.connection.affectingStatement(inQueryScope(this, () => this.grammar.compileInsertOrIgnoreUsing(this, columns, sql)), bindings)
    }

    /**
     * Inserts rows, or updates them when `uniqueBy` already exists. `update` lists the columns to
     * update (default: all inserted columns), or gives their new values. Returns the affected rows
     * as the driver counts them (MariaDB/MySQL count an updated row twice).
     */
    async upsert(values: Row | Row[], uniqueBy: string | string[], update?: string[] | Row | null): Promise<number> {
        const rows = this.normalizeInsert(values)

        if (rows === null) {
            return 0
        }

        if (Array.isArray(update) ? update.length === 0 : update !== undefined && update !== null && Object.keys(update).length === 0) {
            return this.insertOrIgnore(rows)
        }

        const columns = update ?? Object.keys(rows[0]!)
        const updateBindings = Array.isArray(columns) ? [] : Object.values(columns).filter(value => !(value instanceof Expression))

        this.applyBeforeQueryCallbacks()

        return this.connection.affectingStatement(
            inQueryScope(this, () => this.grammar.compileUpsert(this, rows, [uniqueBy].flat(), columns)),
            [...this.insertBindings(rows), ...updateBindings],
        )
    }

    async update(values: Row): Promise<number> {
        this.applyBeforeQueryCallbacks()

        return this.connection.update(inQueryScope(this, () => this.grammar.compileUpdate(this, values)), this.grammar.prepareBindingsForUpdate(this, values))
    }

    async updateOrInsert(attributes: Row, values: Row | ((exists: boolean) => Row) = {}): Promise<boolean> {
        const exists = await this.clone().addWhere(attributes).exists()
        const resolved = typeof values === 'function' ? values(exists) : values

        if (!exists) {
            return this.clone().insert({ ...attributes, ...resolved })
        }

        if (Object.keys(resolved).length === 0) {
            return true
        }

        return Boolean(await this.clone().addWhere(attributes).limit(1).update(resolved))
    }

    increment(column: string, amount = 1, extra: Row = {}): Promise<number> {
        return this.incrementEach({ [column]: amount }, extra)
    }

    incrementEach(columns: Record<string, number>, extra: Row = {}): Promise<number> {
        return this.update({ ...this.arithmetic(columns, '+', 'increment'), ...extra })
    }

    decrement(column: string, amount = 1, extra: Row = {}): Promise<number> {
        return this.decrementEach({ [column]: amount }, extra)
    }

    decrementEach(columns: Record<string, number>, extra: Row = {}): Promise<number> {
        return this.update({ ...this.arithmetic(columns, '-', 'decrement'), ...extra })
    }

    /** With an id, deletes that row (`where <table>.id = ?`). */
    async delete(id?: unknown): Promise<number> {
        if (id !== undefined && id !== null) {
            this.addWhere(`${this.grammar.tableName(this)}.id`, '=', id)
        }

        this.applyBeforeQueryCallbacks()

        return this.connection.delete(inQueryScope(this, () => this.grammar.compileDelete(this)), this.grammar.prepareBindingsForDelete(this))
    }

    async truncate(): Promise<void> {
        this.applyBeforeQueryCallbacks()

        for (const { sql, bindings, optional } of inQueryScope(this, () => this.grammar.compileTruncate(this))) {
            // SQLite only has sqlite_sequence after a table with AUTOINCREMENT was created.
            await this.connection.statement(sql, bindings).catch(error => {
                if (!optional) throw error
            })
        }
    }

    // Debugging

    toSql(): string {
        this.applyBeforeQueryCallbacks()

        return inQueryScope(this, () => this.grammar.compileSelect(this))
    }

    toRawSql(): string {
        return this.grammar.substituteBindingsIntoRawSql(this.toSql(), this.connection.prepareBindings(this.getBindings()))
    }

    dump(...args: unknown[]): this {
        console.log(this.toSql(), this.getBindings(), ...args)

        return this
    }

    dumpRawSql(): this {
        console.log(this.toRawSql())

        return this
    }

    /** Laravel's `dd`: prints the query and ends the process with exit code 1. */
    dd(): never {
        console.log(this.toSql(), this.getBindings())
        process.exit(1)
    }

    ddRawSql(): never {
        console.log(this.toRawSql())
        process.exit(1)
    }

    // Bindings

    addBinding(value: unknown, type: BindingType = 'where'): this {
        if (Array.isArray(value)) {
            this.bindings[type].push(...value)
        } else {
            this.bindings[type].push(value)
        }

        return this
    }

    setBindings(bindings: unknown[], type: BindingType = 'where'): this {
        this.bindings[type] = [...bindings]

        return this
    }

    mergeBindings(query: Builder): this {
        for (const type of Object.keys(this.bindings) as BindingType[]) {
            this.bindings[type].push(...query.bindings[type])
        }

        return this
    }

    getBindings(): unknown[] {
        return Object.values(this.bindings).flat()
    }

    getRawBindings(): Record<BindingType, unknown[]> {
        return this.bindings
    }

    // Copies

    newQuery(): Builder {
        return new Builder(this.connection)
    }

    forSubQuery(): Builder {
        return this.newQuery()
    }

    clone(): this {
        const copy = Object.assign(Object.create(Object.getPrototypeOf(this)) as this, this)

        copy.columns = this.columns && [...this.columns]
        copy.distinctColumns = Array.isArray(this.distinctColumns) ? [...this.distinctColumns] : this.distinctColumns
        copy.joins = [...this.joins]
        copy.wheres = [...this.wheres]
        copy.groups = [...this.groups]
        copy.havings = [...this.havings]
        copy.orders = [...this.orders]
        copy.unions = [...this.unions]
        copy.unionOrders = [...this.unionOrders]
        copy.beforeQueryCallbacks = [...this.beforeQueryCallbacks]
        copy.bindings = Object.fromEntries(Object.entries(this.bindings).map(([type, values]) => [type, [...values]])) as Record<BindingType, unknown[]>

        return copy
    }

    cloneWithout(properties: readonly string[]): this {
        const copy = this.clone() as unknown as Record<string, unknown>

        for (const property of properties) {
            copy[property] = Array.isArray(copy[property]) ? [] : property === 'columns' ? null : undefined
        }

        return copy as unknown as this
    }

    cloneWithoutBindings(types: BindingType[]): this {
        const copy = this.clone()

        for (const type of types) {
            copy.bindings[type] = []
        }

        return copy
    }

    applyBeforeQueryCallbacks(): void {
        const callbacks = this.beforeQueryCallbacks
        this.beforeQueryCallbacks = []

        for (const callback of callbacks) {
            callback(this)
        }
    }

    // Internals

    /** Plain rows, whatever `get` returns in a subclass (Eloquent hydrates models). */
    protected getRows(columns: Column[] = ['*']): Promise<Row[]> {
        return this.onceWithColumns(columns, () => this.runSelect())
    }

    /** A list as Laravel's Collection: a `Collection`, or the array itself with `returnPlainObject`. */
    protected collect<T>(items: T[]): CollectionResult<T> {
        // The type follows FluentConfig, which the app keeps in step with its runtime option.
        return (this.returnsPlainObjects() ? items : Collection.from(items)) as CollectionResult<T>
    }

    /** A keyed result as a `KObject`, or the object itself with `returnPlainObject`. */
    protected collectKeyed<T>(object: Record<string, T>): KeyedResult<T> {
        return (this.returnsPlainObjects() ? object : new KObject(object)) as KeyedResult<T>
    }

    protected runSelect(): Promise<Row[]> {
        return this.connection.select(this.toSql(), this.getBindings())
    }

    protected async onceWithColumns<T>(columns: Column[], callback: () => Promise<T>): Promise<T> {
        const original = this.columns

        if (original === null) {
            this.columns = columns
        }

        try {
            return await callback()
        } finally {
            this.columns = original
        }
    }

    protected enforceOrderBy(): void {
        if (this.orders.length === 0 && this.unionOrders.length === 0) {
            throw new Error('You must specify an orderBy clause when using this function.')
        }
    }

    protected forNestedWhere(): Builder {
        const query = this.newQuery()

        if (this.from !== undefined) {
            query.fromTable(this.from)
        }

        return query
    }

    protected toSubQueryBuilder(query: SubQuery): Builder {
        if (query instanceof Builder) {
            return query
        }

        const builder = this.forSubQuery()
        query(builder)

        return builder
    }

    /** Laravel's `createSub`: the SQL and bindings of a subquery. */
    protected createSub(query: SubQuery): [string, unknown[]] {
        const builder = this.toSubQueryBuilder(query)

        // The outer tables stay in scope: a correlated subquery may name them (`users.id`).
        return [inQueryScope(this, () => builder.toSql()), builder.getBindings()]
    }

    protected whereSub(column: Column, operator: string, query: SubQuery, boolean: Bool): this {
        const builder = this.toSubQueryBuilder(query)
        this.wheres.push({ type: 'Sub', column, operator, query: builder, boolean })

        return this.addBinding(builder.getBindings(), 'where')
    }

    protected addArrayOfWheres(wheres: WhereMap, boolean: Bool): this {
        return this.whereNested(query => {
            if (Array.isArray(wheres)) {
                for (const [column, ...rest] of wheres) {
                    query.addWhere(column, ...rest as [unknown, unknown?])
                }
            } else {
                for (const [column, value] of Object.entries(wheres)) {
                    query.addWhere(column, '=', value)
                }
            }
        }, boolean)
    }

    protected addNotWhere(column: Column | SubQuery | WhereMap, rest: unknown[], boolean: Bool): this {
        if (rest.length === 0 && typeof column === 'function') {
            return this.whereNested(column, boolean)
        }

        return this.whereNested(query => {
            if (rest.length === 0) query.addWhere(column)
            else if (rest.length === 1) query.addWhere(column, rest[0])
            else query.addWhere(column, rest[0], rest[1])
        }, boolean)
    }

    protected addDateBasedWhere(type: DateWhereType, column: Column, args: OperatorArgs, boolean: Bool): this {
        const [operator, raw] = this.prepareValueAndOperator(args.length + 1, args[0], args[1])
        const value = this.grammar.formatDateValue(type, raw)

        this.wheres.push({ type, column, operator, value, boolean })

        return value instanceof Expression ? this : this.addBinding(value, 'where')
    }

    protected addMultiColumnWhere(columns: Column[], args: OperatorArgs, inner: 'and' | 'or', boolean: Bool): this {
        const [operator, value] = this.prepareValueAndOperator(args.length + 1, args[0], args[1])

        return this.whereNested(query => {
            for (const column of columns) query.addWhere(column, operator, value, inner)
        }, boolean)
    }

    protected addJsonLengthWhere(column: string, args: OperatorArgs, boolean: Bool): this {
        const [operator, value] = this.prepareValueAndOperator(args.length + 1, args[0], args[1])
        this.wheres.push({ type: 'JsonLength', column, operator, value, boolean })

        return value instanceof Expression ? this : this.addBinding(Number(value), 'where')
    }

    /** Laravel's `prepareValueAndOperator`, with its "an unknown operator is the value" rule. */
    protected prepareValueAndOperator(argumentCount: number, operatorOrValue: unknown, value: unknown): [string, unknown] {
        if (argumentCount === 2 || this.invalidOperator(operatorOrValue)) {
            return ['=', this.checkDefined(operatorOrValue)]
        }

        if (this.invalidOperatorAndValue(operatorOrValue, value)) {
            throw new TypeError('Illegal operator and value combination.')
        }

        return [operatorOrValue as string, this.checkDefined(value)]
    }

    protected checkDefined(value: unknown): unknown {
        if (value === undefined) {
            throw new TypeError('A where value is undefined; use null for NULL.')
        }

        return value
    }

    protected invalidOperator(operator: unknown): boolean {
        if (typeof operator !== 'string') {
            return true
        }

        const lower = operator.toLowerCase()

        return !(operators as readonly string[]).includes(lower) && !this.grammar.operators.includes(lower)
    }

    protected invalidOperatorAndValue(operator: unknown, value: unknown): boolean {
        return value === null
            && !this.invalidOperator(operator)
            && !['=', '<=>', '<>', '!='].includes(String(operator))
    }

    protected normalizeInsert(values: Row | Row[]): Row[] | null {
        const rows = Array.isArray(values) ? values : [values]

        if (rows.length === 0) {
            return null
        }

        return rows.map(row => Object.fromEntries(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))))
    }

    protected insertBindings(rows: Row[]): unknown[] {
        return rows.flatMap(row => Object.values(row).filter(value => !(value instanceof Expression)))
    }

    protected arithmetic(columns: Record<string, number>, sign: '+' | '-', name: string): Row {
        const values: Row = {}

        for (const [column, amount] of Object.entries(columns)) {
            if (typeof amount !== 'number' || !Number.isFinite(amount)) {
                throw new TypeError(`Non-numeric value passed as ${name} amount for column: '${column}'.`)
            }

            values[column] = new Expression(`${this.grammar.wrap(column)} ${sign} ${amount}`)
        }

        return values
    }

    protected stripTableForPluck(column: string): string {
        const alias = column.split(/\s+as\s+/i)

        return (alias[1] ?? column.split('.').pop() ?? column).trim()
    }

    protected removeExistingOrdersFor(column: string): Order[] {
        return this.orders.filter(order => order.type === 'Raw' || order.column !== column)
    }

    protected async orderedChunkById(count: number, callback: (rows: TRow[], page: number) => unknown, column: string, alias: string | undefined, descending: boolean): Promise<boolean> {
        const key = alias ?? this.stripTableForPluck(column)
        let lastId: unknown = null

        for (let page = 1; ; page++) {
            const query = this.clone()
            const rows = await (descending ? query.forPageBeforeId(count, lastId, column) : query.forPageAfterId(count, lastId, column)).get()

            if (rows.length === 0) {
                return true
            }

            if ((await callback(rows, page)) === false) {
                return false
            }

            lastId = (rows.at(-1) as Row)[key]

            if (lastId === null || lastId === undefined) {
                throw new Error(`The chunkById operation was aborted because the [${key}] column is not present in the query result.`)
            }

            if (rows.length !== count) {
                return true
            }
        }
    }

    protected async *orderedLazyById(chunkSize: number, column: string, alias: string | undefined, descending: boolean): AsyncGenerator<TRow> {
        if (chunkSize < 1) {
            throw new RangeError('The chunk size should be at least 1')
        }

        const key = alias ?? this.stripTableForPluck(column)
        let lastId: unknown = null

        while (true) {
            const query = this.clone()
            const rows = await (descending ? query.forPageBeforeId(chunkSize, lastId, column) : query.forPageAfterId(chunkSize, lastId, column)).get()

            yield* rows

            if (rows.length < chunkSize) {
                return
            }

            lastId = (rows.at(-1) as Row)[key]
        }
    }
}

/** Laravel's `JoinClause`: the `on` conditions of one join. */
export class JoinClause extends Builder {
    lateral = false

    constructor(readonly parentQuery: AnyBuilder, readonly type: string, readonly table: Column) {
        super(parentQuery.connection)
    }

    on(first: Column | ((join: JoinClause) => unknown), operator?: string | null, second?: Column | null, boolean: Bool = 'and'): this {
        if (typeof first === 'function') {
            return this.whereNested(first as (query: Builder) => unknown, boolean)
        }

        return this.whereColumn(first, operator, second, boolean)
    }

    orOn(first: Column | ((join: JoinClause) => unknown), operator?: string | null, second?: Column | null): this {
        return this.on(first, operator, second, 'or')
    }

    override newQuery(): JoinClause {
        return new JoinClause(this.parentQuery, this.type, this.table)
    }

    override forSubQuery(): Builder {
        return this.parentQuery.newQuery()
    }

    protected override forNestedWhere(): Builder {
        return this.newQuery()
    }
}

function normalizeId(id: unknown): number | string | bigint | null {
    if (typeof id === 'bigint') {
        return id <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(id) : id
    }

    if (typeof id === 'string' && /^\d+$/.test(id)) {
        const number = Number(id)

        return Number.isSafeInteger(number) ? number : id
    }

    return id as number | string | null
}
