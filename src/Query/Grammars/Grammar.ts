import type { Row } from "../../Database/Driver.ts"
import { Expression } from "../../Database/Expression.ts"
import { JoinClause, type AnyBuilder as Builder, type Column, type DateWhereType, type Having, type Order, type Where } from "../Builder.ts"
import { supports, type Dialect, type Feature } from "../Dialect.ts"
import { JSON_PATH, resolveColumn } from "./scope.ts"

type WhereOf<T extends Where['type']> = Extract<Where, { type: T }>

export type CompiledStatement = { sql: string; bindings: unknown[]; optional?: boolean }

/**
 * Compiles a query builder into SQL, like Laravel's `Query\Grammars\Grammar`. Placeholders are always `?`.
 * The base class follows SQLite where dialects differ; the other grammars override those parts.
 */
export abstract class Grammar {
    abstract readonly dialect: Dialect

    protected readonly quote: string = '"'

    /** Operators this grammar accepts on top of the builder's. */
    readonly operators: readonly string[] = []

    /** `insertGetId` reads the id from `RETURNING` (PostgreSQL) instead of the driver's last insert id. */
    readonly insertGetIdUsesReturning: boolean = false

    /** Laravel's `getDateFormat`: how dates are written to the database (PHP `date` tokens). */
    getDateFormat(): string {
        return 'Y-m-d H:i:s'
    }

    supports(feature: Feature): boolean {
        return supports(this.dialect, feature)
    }

    // Select

    compileSelect(query: Builder): string {
        if (query.unions.length > 0 && query.aggregateValue) {
            return this.compileUnionAggregate(query)
        }

        const sql = [
            this.compileAggregate(query),
            this.compileColumns(query),
            this.compileFrom(query),
            this.compileJoins(query),
            this.compileWheres(query),
            this.compileGroups(query),
            this.compileHavings(query),
            this.compileOrders(query.orders),
            this.compileLimit(query.limitValue, query.offsetValue),
            this.compileOffset(query.offsetValue),
            this.compileLock(query),
        ].filter(part => part !== '').join(' ')

        return query.unions.length > 0 ? `${this.wrapUnion(sql)} ${this.compileUnions(query)}` : sql
    }

    protected compileAggregate(query: Builder): string {
        const aggregate = query.aggregateValue

        if (!aggregate) {
            return ''
        }

        let column = this.columnize(aggregate.columns)

        if (Array.isArray(query.distinctColumns)) {
            column = `distinct ${this.columnize(query.distinctColumns)}`
        } else if (query.distinctColumns && column !== '*') {
            column = `distinct ${column}`
        }

        return `select ${aggregate.function}(${column}) as aggregate`
    }

    protected compileColumns(query: Builder): string {
        if (query.aggregateValue) {
            return ''
        }

        const select = query.distinctColumns ? 'select distinct ' : 'select '

        return select + this.columnize(query.columns ?? ['*'])
    }

    protected compileFrom(query: Builder): string {
        return query.from === undefined ? '' : `from ${this.wrapTable(query.from)}`
    }

    protected compileJoins(query: Builder): string {
        return query.joins.map(join => {
            const table = this.wrapTable(join.table)

            if (join.lateral) {
                if (!this.supports('lateral')) {
                    throw new Error('This database engine does not support lateral joins.')
                }

                return `${join.type} join lateral ${table} on true`
            }

            const nested = join.joins.length > 0 ? ` ${this.compileJoins(join)}` : ''
            const conditions = join.wheres.length > 0 ? ` ${this.compileWheres(join)}` : ''

            return `${join.type} join ${table}${nested}${conditions}`.trim()
        }).join(' ')
    }

    compileWheres(query: Builder): string {
        if (query.wheres.length === 0) {
            return ''
        }

        const sql = query.wheres.map(where => `${where.boolean} ${this.compileWhere(query, where)}`).join(' ')
        const keyword = query instanceof JoinClause ? 'on' : 'where'

        return `${keyword} ${this.removeLeadingBoolean(sql)}`
    }

    protected compileWhere(query: Builder, where: Where): string {
        switch (where.type) {
            case 'Basic': return this.whereBasic(query, where)
            case 'Null': return `${this.wrap(where.column)} is null`
            case 'NotNull': return `${this.wrap(where.column)} is not null`
            case 'In': return where.values.length === 0 ? '0 = 1' : `${this.wrap(where.column)} in (${this.parameterize(where.values)})`
            case 'NotIn': return where.values.length === 0 ? '1 = 1' : `${this.wrap(where.column)} not in (${this.parameterize(where.values)})`
            case 'InSub': return `${this.wrap(where.column)} in (${where.query.toSql()})`
            case 'NotInSub': return `${this.wrap(where.column)} not in (${where.query.toSql()})`
            case 'Between': return `${this.wrap(where.column)} ${where.not ? 'not ' : ''}between ${this.parameter(where.values[0])} and ${this.parameter(where.values[1])}`
            case 'BetweenColumns': return `${this.wrap(where.column)} ${where.not ? 'not ' : ''}between ${this.wrap(where.values[0])} and ${this.wrap(where.values[1])}`
            case 'Column': return `${this.wrap(where.first)} ${where.operator} ${this.wrap(where.second)}`
            case 'Nested': return `(${this.compileWheres(where.query).slice(where.query instanceof JoinClause ? 3 : 6)})`
            case 'Sub': return `${this.wrap(where.column)} ${where.operator} (${where.query.toSql()})`
            case 'Exists': return `exists (${where.query.toSql()})`
            case 'NotExists': return `not exists (${where.query.toSql()})`
            case 'Raw': return where.sql
            case 'Like': return this.whereLike(where)
            case 'JsonContains': return `${where.not ? 'not ' : ''}${this.compileJsonContains(resolveColumn(where.column), this.parameter(where.value))}`
            case 'JsonLength': return this.compileJsonLength(resolveColumn(where.column), where.operator, this.parameter(where.value))
            case 'Fulltext': return this.whereFullText(where)
            default: return this.dateBasedWhere(where.type, where)
        }
    }

    protected whereBasic(_query: Builder, where: WhereOf<'Basic'>): string {
        return `${this.wrap(where.column)} ${where.operator} ${this.parameter(where.value)}`
    }

    /** SQLite: `like` ignores case for ASCII; case-sensitive uses `glob` (the value is translated). */
    protected whereLike(where: WhereOf<'Like'>): string {
        const operator = where.caseSensitive ? 'glob' : 'like'

        return `${this.wrap(where.column)} ${where.not ? 'not ' : ''}${operator} ${this.parameter(where.value)}`
    }

    /** The binding for `whereLike`; SQLite's case-sensitive `glob` uses `*` and `?` instead of `%` and `_`. */
    prepareLikeValue(value: unknown, caseSensitive: boolean): unknown {
        if (!caseSensitive || this.dialect !== 'sqlite' || typeof value !== 'string') {
            return value
        }

        return value.replace(/[*?[\]%_]/g, char => ({ '*': '[*]', '?': '[?]', '[': '[[]', ']': '[]]', '%': '*', '_': '?' })[char]!)
    }

    protected dateBasedWhere(type: DateWhereType, where: WhereOf<DateWhereType>): string {
        const format = { Date: '%Y-%m-%d', Time: '%H:%M:%S', Day: '%d', Month: '%m', Year: '%Y' }[type]

        return `strftime('${format}', ${this.wrap(where.column)}) ${where.operator} cast(${this.parameter(where.value)} as text)`
    }

    /** Laravel formats dates for date wheres, and pads days and months to two digits. */
    formatDateValue(type: DateWhereType, value: unknown): unknown {
        if (value instanceof Date) {
            const iso = value.toISOString()

            return { Date: iso.slice(0, 10), Time: iso.slice(11, 19), Day: iso.slice(8, 10), Month: iso.slice(5, 7), Year: iso.slice(0, 4) }[type]
        }

        if ((type === 'Day' || type === 'Month') && !(value instanceof Expression)) {
            return String(value).padStart(2, '0')
        }

        return value
    }

    protected whereFullText(_where: WhereOf<'Fulltext'>): string {
        throw new Error('This database engine does not support fulltext search operations.')
    }

    protected compileJsonContains(_column: string, _value: string): string {
        throw new Error('This database engine does not support JSON contains operations.')
    }

    prepareBindingForJsonContains(value: unknown): string {
        return JSON.stringify(value)
    }

    protected compileJsonLength(column: string, operator: string, value: string): string {
        const [field, path] = this.wrapJsonFieldAndPath(column)

        return `json_array_length(${field}${path}) ${operator} ${value}`
    }

    protected compileGroups(query: Builder): string {
        return query.groups.length === 0 ? '' : `group by ${this.columnize(query.groups)}`
    }

    protected compileHavings(query: Builder): string {
        if (query.havings.length === 0) {
            return ''
        }

        const sql = query.havings.map(having => `${having.boolean} ${this.compileHaving(having)}`).join(' ')

        return `having ${this.removeLeadingBoolean(sql)}`
    }

    protected compileHaving(having: Having): string {
        switch (having.type) {
            case 'Raw': return having.sql
            case 'Null': return `${this.wrap(having.column)} is null`
            case 'NotNull': return `${this.wrap(having.column)} is not null`
            case 'Between': return `${this.wrap(having.column)} ${having.not ? 'not ' : ''}between ${this.parameter(having.values[0])} and ${this.parameter(having.values[1])}`
            case 'Basic': return `${this.wrap(having.column)} ${having.operator} ${this.parameter(having.value)}`
        }
    }

    protected compileOrders(orders: Order[]): string {
        if (orders.length === 0) {
            return ''
        }

        return 'order by ' + orders.map(order => order.type === 'Raw' ? order.sql : `${this.wrap(order.column)} ${order.direction}`).join(', ')
    }

    compileRandom(_seed: string | number): string {
        return 'RANDOM()'
    }

    /** SQLite needs a limit before an offset; `-1` means no limit. */
    protected compileLimit(limit: number | undefined, offset: number | undefined): string {
        if (limit !== undefined) {
            return `limit ${limit}`
        }

        return offset !== undefined ? 'limit -1' : ''
    }

    protected compileOffset(offset: number | undefined): string {
        return offset === undefined ? '' : `offset ${offset}`
    }

    /** SQLite has no row locks. */
    protected compileLock(query: Builder): string {
        return typeof query.lockValue === 'string' ? query.lockValue : ''
    }

    protected compileUnions(query: Builder): string {
        const sql = query.unions.map(union => `${union.all ? 'union all' : 'union'} ${this.wrapUnion(union.query.toSql())}`)

        return [
            ...sql,
            this.compileOrders(query.unionOrders),
            this.compileLimit(query.unionLimit, query.unionOffset),
            this.compileOffset(query.unionOffset),
        ].filter(part => part !== '').join(' ')
    }

    protected wrapUnion(sql: string): string {
        return `select * from (${sql})`
    }

    protected compileUnionAggregate(query: Builder): string {
        const inner = query.cloneWithout(['aggregateValue'])

        return `${this.compileAggregate(query)} from (${this.compileSelect(inner)}) as ${this.wrapTable('temp_table')}`
    }

    compileExists(query: Builder): string {
        return `select exists(${this.compileSelect(query)}) as ${this.wrap('exists')}`
    }

    // Insert

    compileInsert(query: Builder, rows: Row[]): string {
        const table = this.wrapTable(query.from!)
        const columns = Object.keys(rows[0] ?? {})

        if (columns.length === 0) {
            return this.compileInsertDefaultValues(table)
        }

        const values = rows.map(row => `(${this.parameterize(Object.values(row))})`).join(', ')

        return `insert into ${table} (${this.columnize(columns)}) values ${values}`
    }

    protected compileInsertDefaultValues(table: string): string {
        return `insert into ${table} default values`
    }

    compileInsertGetId(query: Builder, rows: Row[], _sequence: string): string {
        return this.compileInsert(query, rows)
    }

    compileInsertOrIgnore(query: Builder, rows: Row[]): string {
        return this.compileInsert(query, rows).replace(/^insert/i, 'insert or ignore')
    }

    compileInsertUsing(query: Builder, columns: string[], sql: string): string {
        const list = columns.length === 0 ? '' : ` (${this.columnize(columns)})`

        return `insert into ${this.wrapTable(query.from!)}${list} ${sql}`
    }

    compileInsertOrIgnoreUsing(query: Builder, columns: string[], sql: string): string {
        return this.compileInsertUsing(query, columns, sql).replace(/^insert/i, 'insert or ignore')
    }

    /** SQLite and PostgreSQL: `on conflict (...) do update set`. */
    compileUpsert(query: Builder, rows: Row[], uniqueBy: string[], update: string[] | Row): string {
        const columns = Array.isArray(update)
            ? update.map(column => `${this.wrap(column)} = ${this.wrapValue('excluded')}.${this.wrap(column)}`)
            : Object.entries(update).map(([column, value]) => `${this.wrap(column)} = ${this.parameter(value)}`)

        return `${this.compileInsert(query, rows)} on conflict (${this.columnize(uniqueBy)}) do update set ${columns.join(', ')}`
    }

    // Update and delete

    /** SQLite and PostgreSQL update joined or limited rows through a subquery on the row id. */
    compileUpdate(query: Builder, values: Row): string {
        const table = this.wrapTable(query.from!)
        const columns = this.compileUpdateColumns(values)

        if (query.joins.length > 0 || query.limitValue !== undefined) {
            return `update ${table} set ${columns} where ${this.rowIdIn(query)}`
        }

        return `update ${table} set ${columns} ${this.compileWheres(query)}`.trim()
    }

    protected compileUpdateColumns(values: Row): string {
        return Object.entries(values)
            .map(([column, value]) => `${this.wrap(this.updateColumn(column))} = ${this.parameter(value)}`)
            .join(', ')
    }

    /** A column to update, without its table unless `qualified`; a JSON path (`meta.lang`) is not supported yet. */
    protected updateColumn(column: string, qualified = false): string {
        const resolved = resolveColumn(column)

        if (resolved.includes(JSON_PATH)) {
            throw new Error(`Updating a JSON path [${column}] is not supported yet; update the whole column.`)
        }

        return qualified ? resolved : resolved.split('.').pop()!
    }

    /** Laravel's order for SQLite/PostgreSQL: the new values, then the query's bindings. */
    prepareBindingsForUpdate(query: Builder, values: Row): unknown[] {
        const { select: _select, ...rest } = query.bindings

        return [...Object.values(values).filter(value => !(value instanceof Expression)), ...Object.values(rest).flat()]
    }

    compileDelete(query: Builder): string {
        const table = this.wrapTable(query.from!)

        if (query.joins.length > 0 || query.limitValue !== undefined) {
            return `delete from ${table} where ${this.rowIdIn(query)}`
        }

        return `delete from ${table} ${this.compileWheres(query)}`.trim()
    }

    prepareBindingsForDelete(query: Builder): unknown[] {
        const { select: _select, ...rest } = query.bindings

        return Object.values(rest).flat()
    }

    protected readonly rowId: string = 'rowid'

    /** `<row id> in (select <table>.<row id> from ... )`, keeping joins, wheres, orders and the limit. */
    protected rowIdIn(query: Builder): string {
        const alias = this.tableAlias(query)
        const inner = query.cloneWithout(['columns', 'aggregateValue', 'unions', 'lockValue'])
        inner.columns = [new Expression(`${this.wrapValue(alias)}.${this.wrapValue(this.rowId)}`)]

        return `${this.wrapValue(this.rowId)} in (${this.compileSelect(inner)})`
    }

    compileTruncate(query: Builder): CompiledStatement[] {
        return [
            { sql: 'delete from sqlite_sequence where name = ?', bindings: [this.tableName(query)], optional: true },
            { sql: `delete from ${this.wrapTable(query.from!)}`, bindings: [] },
        ]
    }

    // Helpers

    /** The table name without its alias. */
    tableName(query: Builder): string {
        const from = query.from instanceof Expression ? String(query.from.getValue()) : query.from ?? ''

        return from.split(/\s+as\s+/i)[0]!.trim()
    }

    /** The alias of the table, or its name. */
    protected tableAlias(query: Builder): string {
        const from = query.from instanceof Expression ? String(query.from.getValue()) : query.from ?? ''
        const parts = from.split(/\s+as\s+/i)

        return (parts[1] ?? parts[0]!).trim()
    }

    protected removeLeadingBoolean(sql: string): string {
        return sql.replace(/^(and |or )/i, '')
    }

    parameter(value: unknown): string {
        return value instanceof Expression ? String(value.getValue()) : '?'
    }

    parameterize(values: unknown[]): string {
        return values.map(value => this.parameter(value)).join(', ')
    }

    columnize(columns: Column[]): string {
        return columns.map(column => this.wrap(column)).join(', ')
    }

    /** A table name: `schema.table` and `table as alias`, never a JSON path. */
    wrapTable(table: Column): string {
        if (table instanceof Expression) {
            return String(table.getValue())
        }

        const alias = table.split(/\s+as\s+/i)

        return alias.length === 2 ? `${this.wrapSegments(alias[0]!)} as ${this.wrapValue(alias[1]!)}` : this.wrapSegments(table)
    }

    /**
     * Wraps `table.column`, `column as alias` and JSON paths (`meta.lang`, decision 0019: `.` where Laravel
     * writes `->`); `*` and expressions stay as they are.
     */
    wrap(value: Column): string {
        if (value instanceof Expression) {
            return String(value.getValue())
        }

        const alias = value.split(/\s+as\s+/i)

        if (alias.length === 2) {
            return `${this.wrap(alias[0]!)} as ${this.wrapValue(alias[1]!)}`
        }

        const column = resolveColumn(value)

        return column.includes(JSON_PATH) ? this.wrapJsonSelector(column) : this.wrapSegments(column)
    }

    protected wrapSegments(value: string): string {
        return value.split('.').map(segment => this.wrapValue(segment)).join('.')
    }

    wrapValue(value: string): string {
        return value === '*' ? value : this.quote + value.replaceAll(this.quote, this.quote + this.quote) + this.quote
    }

    /** SQLite: `json_extract("meta", '$."lang"')`. */
    protected wrapJsonSelector(value: string): string {
        const [field, path] = this.wrapJsonFieldAndPath(value)

        return `json_extract(${field}${path})`
    }

    /** `meta.a.b` (resolved) becomes the wrapped field and `, '$."a"."b"'`. */
    protected wrapJsonFieldAndPath(column: string): [string, string] {
        const [field, ...segments] = column.split(JSON_PATH)
        const path = segments.length === 0 ? '' : `, ${this.wrapJsonPath(segments)}`

        return [this.wrapSegments(field!), path]
    }

    protected wrapJsonPath(segments: string[]): string {
        const path = segments.map(segment => /^\d+$/.test(segment) ? `[${segment}]` : `."${segment.replaceAll("'", "''").replaceAll('"', '\\"')}"`).join('')

        return `'$${path}'`
    }

    /** Turns `?` placeholders into what the driver expects. Only PostgreSQL changes them. */
    compilePlaceholders(sql: string): string {
        return sql
    }

    /** Laravel's `substituteBindingsIntoRawSql`, for `toRawSql()` and error messages. */
    substituteBindingsIntoRawSql(sql: string, bindings: unknown[]): string {
        let index = 0

        return replacePlaceholders(sql, this.dialect === 'pgsql', () => (index < bindings.length ? this.escape(bindings[index++]) : '?'))
    }

    escape(value: unknown): string {
        if (value === null || value === undefined) return 'null'
        if (typeof value === 'boolean') return this.dialect === 'pgsql' ? String(value) : value ? '1' : '0'
        if (typeof value === 'number' || typeof value === 'bigint') return String(value)

        return `'${String(value).replaceAll("'", "''")}'`
    }
}

/**
 * Calls `replace` for every `?` outside quotes and comments. With `escapedQuestionMarks`,
 * `??` is Laravel's PostgreSQL escape for a literal `?` (JSON operators) and becomes `?`.
 */
export function replacePlaceholders(sql: string, escapedQuestionMarks: boolean, replace: () => string): string {
    let result = ''

    for (let i = 0; i < sql.length; i++) {
        const char = sql[i]!
        const end = closingIndex(sql, i)

        if (end !== -1) {
            result += sql.slice(i, end)
            i = end - 1
        } else if (char === '?' && escapedQuestionMarks && sql[i + 1] === '?') {
            result += '?'
            i++
        } else {
            result += char === '?' ? replace() : char
        }
    }

    return result
}

/** If a quoted string, quoted identifier or comment starts at `start`, the index just after it; else -1. */
function closingIndex(sql: string, start: number): number {
    const char = sql[start]!

    if (char === "'" || char === '"' || char === '`') {
        let i = start + 1

        while (i < sql.length) {
            if (sql[i] === char) {
                if (sql[i + 1] === char) {
                    i += 2
                    continue
                }

                return i + 1
            }

            i++
        }

        return sql.length
    }

    if (char === '-' && sql[start + 1] === '-') {
        const end = sql.indexOf('\n', start)

        return end === -1 ? sql.length : end
    }

    if (char === '/' && sql[start + 1] === '*') {
        const end = sql.indexOf('*/', start + 2)

        return end === -1 ? sql.length : end + 2
    }

    return -1
}
