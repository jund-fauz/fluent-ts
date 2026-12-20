import type { Builder, Where } from "../Builder.ts"
import { Grammar, replacePlaceholders } from "./Grammar.ts"

export class PostgresGrammar extends Grammar {
    readonly dialect = 'pgsql'

    override readonly operators = [
        '=', '<', '>', '<=', '>=', '<>', '!=',
        'like', 'not like', 'between', 'ilike', 'not ilike',
        '~', '&', '|', '#', '<<', '>>', '<<=', '>>=',
        '&&', '@>', '<@', '?', '?|', '?&', '||', '-', '@?', '@@', '#-',
        'is distinct from', 'is not distinct from',
    ]

    /** Like Laravel, `like` compares the column as text, so it also works on non-text columns. */
    protected override whereBasic(query: Builder, where: Extract<Where, { type: 'Basic' }>): string {
        if (where.operator.toLowerCase().includes('like')) {
            return `${this.wrap(where.column)}::text ${where.operator} ${this.parameter(where.value)}`
        }

        return super.whereBasic(query, where)
    }

    override compilePlaceholders(sql: string): string {
        let position = 0

        return replacePlaceholders(sql, true, () => `$${++position}`)
    }
}
