import { Expression } from "../../Database/Expression.ts"
import type { Builder, Where } from "../Builder.ts"
import { supports, type Dialect, type Feature } from "../Dialect.ts"

/** Compiles a query builder into SQL, like Laravel's `Query\Grammars\Grammar`. Placeholders are always `?`. */
export abstract class Grammar {
    abstract readonly dialect: Dialect

    protected readonly quote: string = '"'

    /** Operators this grammar accepts in addition to the builder's. */
    readonly operators: readonly string[] = []

    supports(feature: Feature): boolean {
        return supports(this.dialect, feature)
    }

    compileSelect(query: Builder): string {
        const parts = [
            this.compileColumns(query),
            this.compileFrom(query),
            this.compileWheres(query),
        ]

        return parts.filter(part => part !== '').join(' ')
    }

    protected compileColumns(query: Builder): string {
        const select = query.distinct ? 'select distinct ' : 'select '

        return select + this.columnize(query.columns ?? ['*'])
    }

    protected compileFrom(query: Builder): string {
        return query.from === undefined ? '' : `from ${this.wrapTable(query.from)}`
    }

    compileWheres(query: Builder): string {
        if (query.wheres.length === 0) {
            return ''
        }

        const sql = query.wheres.map(where => `${where.boolean} ${this.compileWhere(query, where)}`).join(' ')

        return 'where ' + sql.replace(/^(and|or) /i, '')
    }

    protected compileWhere(query: Builder, where: Where): string {
        switch (where.type) {
            case 'Basic': return this.whereBasic(query, where)
            case 'Null': return `${this.wrap(where.column)} is null`
            case 'NotNull': return `${this.wrap(where.column)} is not null`
        }
    }

    protected whereBasic(_query: Builder, where: Extract<Where, { type: 'Basic' }>): string {
        return `${this.wrap(where.column)} ${where.operator} ${this.parameter(where.value)}`
    }

    parameter(value: unknown): string {
        return value instanceof Expression ? String(value.getValue()) : '?'
    }

    columnize(columns: (string | Expression)[]): string {
        return columns.map(column => this.wrap(column)).join(', ')
    }

    wrapTable(table: string | Expression): string {
        return this.wrap(table)
    }

    /** Wraps `table.column` and `column as alias`; `*` and expressions stay as they are. */
    wrap(value: string | Expression): string {
        if (value instanceof Expression) {
            return String(value.getValue())
        }

        const alias = value.split(/\s+as\s+/i)

        if (alias.length === 2) {
            return `${this.wrap(alias[0]!)} as ${this.wrapValue(alias[1]!)}`
        }

        return value.split('.').map(segment => this.wrapValue(segment)).join('.')
    }

    wrapValue(value: string): string {
        return value === '*' ? value : this.quote + value.replaceAll(this.quote, this.quote + this.quote) + this.quote
    }

    /** Turns `?` placeholders into what the driver expects. Only PostgreSQL changes them. */
    compilePlaceholders(sql: string): string {
        return sql
    }

    /** Laravel's `substituteBindingsIntoRawSql`, for `toRawSql()` and error messages. */
    substituteBindingsIntoRawSql(sql: string, bindings: unknown[]): string {
        let index = 0

        return replacePlaceholders(sql, this.dialect === 'pgsql', () => {
            return index < bindings.length ? this.escape(bindings[index++]) : '?'
        })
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
