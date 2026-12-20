import type { Row } from "../../Database/Driver.ts"
import { JSON_PATH } from "./scope.ts"
import type { AnyBuilder as Builder, DateWhereType, Where } from "../Builder.ts"
import { Grammar, replacePlaceholders, type CompiledStatement } from "./Grammar.ts"

type WhereOf<T extends Where['type']> = Extract<Where, { type: T }>

export class PostgresGrammar extends Grammar {
    readonly dialect = 'pgsql'

    override readonly operators = [
        '=', '<', '>', '<=', '>=', '<>', '!=',
        'like', 'not like', 'between', 'ilike', 'not ilike',
        '~', '&', '|', '#', '<<', '>>', '<<=', '>>=',
        '&&', '@>', '<@', '?', '?|', '?&', '||', '-', '@?', '@@', '#-',
        'is distinct from', 'is not distinct from',
    ]

    override readonly insertGetIdUsesReturning = true

    protected override readonly rowId = 'ctid'

    /** Like Laravel, `like` compares the column as text, so it also works on non-text columns. */
    protected override whereBasic(query: Builder, where: WhereOf<'Basic'>): string {
        if (where.operator.toLowerCase().includes('like')) {
            return `${this.wrap(where.column)}::text ${where.operator} ${this.parameter(where.value)}`
        }

        return super.whereBasic(query, where)
    }

    protected override whereLike(where: WhereOf<'Like'>): string {
        return `${this.wrap(where.column)}::text ${where.not ? 'not ' : ''}${where.caseSensitive ? 'like' : 'ilike'} ${this.parameter(where.value)}`
    }

    protected override dateBasedWhere(type: DateWhereType, where: WhereOf<DateWhereType>): string {
        const column = this.wrap(where.column)
        const value = this.parameter(where.value)

        switch (type) {
            case 'Date': return `${column}::date ${where.operator} ${value}`
            case 'Time': return `${column}::time ${where.operator} ${value}`
            default: return `extract(${type.toLowerCase()} from ${column}) ${where.operator} ${value}`
        }
    }

    protected override whereFullText(where: WhereOf<'Fulltext'>): string {
        const language = (where.options.language ?? 'english').replaceAll("'", "''")
        const fn = { phrase: 'phraseto_tsquery', websearch: 'websearch_to_tsquery' }[where.options.mode as string] ?? 'plainto_tsquery'
        const vectors = where.columns.map(column => `to_tsvector('${language}', ${this.wrap(column)})`).join(' || ')

        return `(${vectors}) @@ ${fn}('${language}', ${this.parameter(where.value)})`
    }

    protected override compileJsonContains(column: string, value: string): string {
        return `(${this.wrapJsonPathForContains(column)})::jsonb @> ${value}`
    }

    protected override compileJsonLength(column: string, operator: string, value: string): string {
        return `jsonb_array_length((${this.wrapJsonPathForContains(column)})::jsonb) ${operator} ${value}`
    }

    /** `"meta"->'a'->>'b'`: the last step returns text, like Laravel. */
    protected override wrapJsonSelector(value: string): string {
        const [field, ...segments] = value.split(JSON_PATH)
        const path = segments.map(segment => (/^\d+$/.test(segment) ? segment : `'${segment.replaceAll("'", "''")}'`))
        const last = path.pop()

        return [this.wrapSegments(field!), ...path].join('->') + (last === undefined ? '' : `->>${last}`)
    }

    /** The same path with `->` only, so the result stays JSON. */
    protected wrapJsonPathForContains(column: string): string {
        return column.includes(JSON_PATH) ? this.wrapJsonSelector(column).replace(/->>(?=[^>]*$)/, '->') : this.wrapSegments(column)
    }

    protected override compileColumns(query: Builder): string {
        if (Array.isArray(query.distinctColumns) && !query.aggregateValue) {
            return `select distinct on (${this.columnize(query.distinctColumns)}) ${this.columnize(query.columns ?? ['*'])}`
        }

        return super.compileColumns(query)
    }

    protected override compileLimit(limit: number | undefined, _offset: number | undefined): string {
        return limit === undefined ? '' : `limit ${limit}`
    }

    protected override compileLock(query: Builder): string {
        if (typeof query.lockValue === 'string') {
            return query.lockValue
        }

        return query.lockValue === undefined ? '' : query.lockValue ? 'for update' : 'for share'
    }

    protected override wrapUnion(sql: string): string {
        return `(${sql})`
    }

    override compileInsertGetId(query: Builder, rows: Row[], sequence: string): string {
        return `${this.compileInsert(query, rows)} returning ${this.wrap(sequence)}`
    }

    override compileInsertOrIgnore(query: Builder, rows: Row[]): string {
        return `${this.compileInsert(query, rows)} on conflict do nothing`
    }

    override compileInsertOrIgnoreUsing(query: Builder, columns: string[], sql: string): string {
        return `${this.compileInsertUsing(query, columns, sql)} on conflict do nothing`
    }

    override compileTruncate(query: Builder): CompiledStatement[] {
        return [{ sql: `truncate ${this.wrapTable(query.from!)} restart identity cascade`, bindings: [] }]
    }

    override compilePlaceholders(sql: string): string {
        let position = 0

        return replacePlaceholders(sql, true, () => `$${++position}`)
    }
}
