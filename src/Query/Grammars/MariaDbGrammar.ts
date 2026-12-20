import type { Row } from "../../Database/Driver.ts"
import { Expression } from "../../Database/Expression.ts"
import type { AnyBuilder as Builder, DateWhereType, Where } from "../Builder.ts"
import { Grammar, type CompiledStatement } from "./Grammar.ts"

type WhereOf<T extends Where['type']> = Extract<Where, { type: T }>

/** MariaDB, and MySQL through `MySqlGrammar` (decision 0002). */
export class MariaDbGrammar extends Grammar {
    readonly dialect: 'mariadb' | 'mysql' = 'mariadb'

    protected override readonly quote = '`'

    override readonly operators = ['sounds like']

    protected override whereLike(where: WhereOf<'Like'>): string {
        return `${this.wrap(where.column)} ${where.not ? 'not ' : ''}like ${where.caseSensitive ? 'binary ' : ''}${this.parameter(where.value)}`
    }

    protected override dateBasedWhere(type: DateWhereType, where: WhereOf<DateWhereType>): string {
        return `${type.toLowerCase()}(${this.wrap(where.column)}) ${where.operator} ${this.parameter(where.value)}`
    }

    protected override whereFullText(where: WhereOf<'Fulltext'>): string {
        const { mode, expanded } = where.options
        const modifier = mode === 'boolean'
            ? ' in boolean mode'
            : expanded ? ' in natural language mode with query expansion' : ' in natural language mode'

        return `match (${this.columnize(where.columns)}) against (${this.parameter(where.value)}${modifier})`
    }

    protected override compileJsonContains(column: string, value: string): string {
        const [field, path] = this.wrapJsonFieldAndPath(column)

        return `json_contains(${field}, ${value}${path})`
    }

    protected override compileJsonLength(column: string, operator: string, value: string): string {
        const [field, path] = this.wrapJsonFieldAndPath(column)

        return `json_length(${field}${path}) ${operator} ${value}`
    }

    protected override wrapJsonSelector(value: string): string {
        const [field, path] = this.wrapJsonFieldAndPath(value)

        return `json_unquote(json_extract(${field}${path}))`
    }

    override compileRandom(seed: string | number): string {
        return `RAND(${seed})`
    }

    /** MariaDB/MySQL need a limit before an offset; the largest unsigned bigint means no limit. */
    protected override compileLimit(limit: number | undefined, offset: number | undefined): string {
        if (limit !== undefined) {
            return `limit ${limit}`
        }

        return offset !== undefined ? 'limit 18446744073709551615' : ''
    }

    protected override compileLock(query: Builder): string {
        if (typeof query.lockValue === 'string') {
            return query.lockValue
        }

        return query.lockValue === undefined ? '' : query.lockValue ? 'for update' : 'lock in share mode'
    }

    protected override wrapUnion(sql: string): string {
        return `(${sql})`
    }

    protected override compileInsertDefaultValues(table: string): string {
        return `insert into ${table} () values ()`
    }

    override compileInsertOrIgnore(query: Builder, rows: Row[]): string {
        return this.compileInsert(query, rows).replace(/^insert/i, 'insert ignore')
    }

    override compileInsertOrIgnoreUsing(query: Builder, columns: string[], sql: string): string {
        return this.compileInsertUsing(query, columns, sql).replace(/^insert/i, 'insert ignore')
    }

    /** Like Laravel (without `use_upsert_alias`): `on duplicate key update col = values(col)`. */
    override compileUpsert(query: Builder, rows: Row[], _uniqueBy: string[], update: string[] | Row): string {
        const columns = Array.isArray(update)
            ? update.map(column => `${this.wrap(column)} = values(${this.wrap(column)})`)
            : Object.entries(update).map(([column, value]) => `${this.wrap(column)} = ${this.parameter(value)}`)

        return `${this.compileInsert(query, rows)} on duplicate key update ${columns.join(', ')}`
    }

    /** MariaDB/MySQL update joins directly, and accept `order by` and `limit` without joins. */
    override compileUpdate(query: Builder, values: Row): string {
        const table = this.wrapTable(query.from!)
        const columns = Object.entries(values).map(([column, value]) => `${this.wrap(this.updateColumn(column, true))} = ${this.parameter(value)}`).join(', ')
        const wheres = this.compileWheres(query)

        if (query.joins.length > 0) {
            return `update ${table} ${this.compileJoins(query)} set ${columns} ${wheres}`.trim()
        }

        return [`update ${table} set ${columns}`, wheres, this.compileOrders(query.orders), query.limitValue === undefined ? '' : `limit ${query.limitValue}`]
            .filter(part => part !== '')
            .join(' ')
    }

    /** Laravel's MySQL order: join bindings, the new values, then the other bindings. */
    override prepareBindingsForUpdate(query: Builder, values: Row): unknown[] {
        const { select: _select, join, ...rest } = query.bindings

        return [...join, ...Object.values(values).filter(value => !(value instanceof Expression)), ...Object.values(rest).flat()]
    }

    override compileDelete(query: Builder): string {
        const table = this.wrapTable(query.from!)
        const wheres = this.compileWheres(query)

        if (query.joins.length > 0) {
            return `delete ${this.wrapValue(this.tableAlias(query))} from ${table} ${this.compileJoins(query)} ${wheres}`.trim()
        }

        return [`delete from ${table}`, wheres, this.compileOrders(query.orders), query.limitValue === undefined ? '' : `limit ${query.limitValue}`]
            .filter(part => part !== '')
            .join(' ')
    }

    override compileTruncate(query: Builder): CompiledStatement[] {
        return [{ sql: `truncate table ${this.wrapTable(query.from!)}`, bindings: [] }]
    }
}
