import type { Connection } from "../Database/Connection.ts"
import type { Row } from "../Database/Driver.ts"
import { Expression } from "../Database/Expression.ts"
import type { Grammar } from "./Grammars/Grammar.ts"

/** Laravel's `Builder::$operators`; a grammar may add its own. Compared case-insensitively. */
export const operators = [
    '=', '<', '>', '<=', '>=', '<>', '!=', '<=>',
    'like', 'like binary', 'not like', 'ilike',
    '&', '&~', '|', '^', '<<', '>>',
    'rlike', 'not rlike', 'regexp', 'not regexp',
    '~', '~*', '!~', '!~*', 'similar to', 'not similar to', 'not ilike', '~~*', '!~~*',
] as const

export type Operator = typeof operators[number] | Uppercase<typeof operators[number]>

export type Where =
    | { type: 'Basic'; column: string | Expression; operator: string; value: unknown; boolean: 'and' | 'or' }
    | { type: 'Null' | 'NotNull'; column: string | Expression; boolean: 'and' | 'or' }

export type BindingType = 'select' | 'from' | 'join' | 'where' | 'groupBy' | 'having' | 'order' | 'union' | 'unionOrder'

/**
 * With two arguments the second one is the value. With three it is the operator, or the value when it
 * is not a known operator (then `value` is ignored), like Laravel.
 */
type WhereArgs =
    | [column: string | Expression, operatorOrValue: unknown]
    | [column: string | Expression, operatorOrValue: unknown, value: unknown, boolean?: 'and' | 'or']

/** Laravel's `Query\Builder`: works on tables and returns plain rows. */
export class Builder {
    columns: (string | Expression)[] | null = null
    distinct = false
    from?: string | Expression
    wheres: Where[] = []

    readonly bindings: Record<BindingType, unknown[]> = {
        select: [], from: [], join: [], where: [], groupBy: [], having: [], order: [], union: [], unionOrder: [],
    }

    readonly grammar: Grammar

    constructor(readonly connection: Connection) {
        this.grammar = connection.getQueryGrammar()
    }

    /** Laravel's `from($table, $as)`. */
    fromTable(table: string | Expression, as?: string): this {
        this.from = as === undefined || table instanceof Expression ? table : `${table} as ${as}`

        return this
    }

    select(...columns: (string | Expression)[]): this {
        this.columns = columns.length === 0 ? ['*'] : columns
        this.bindings.select = []

        return this
    }

    where(...args: WhereArgs): this {
        const [column, operatorOrValue] = args
        const boolean = args[3] ?? 'and'
        let operator: unknown
        let value: unknown

        if (args.length === 2) {
            [operator, value] = ['=', operatorOrValue]
        } else if (this.invalidOperator(operatorOrValue)) {
            // Like Laravel, an unknown operator is the value: `where('id', 5, x)` means `id = 5`.
            [operator, value] = ['=', operatorOrValue]
        } else if (this.invalidOperatorAndValue(operatorOrValue, args[2])) {
            throw new TypeError('Illegal operator and value combination.')
        } else {
            [operator, value] = [operatorOrValue, args[2]]
        }

        if (value === undefined) {
            throw new TypeError(`Value for column "${String(column instanceof Expression ? column.getValue() : column)}" is undefined`)
        }

        if (value === null) {
            return this.whereNull(column, boolean, operator !== '=')
        }

        this.wheres.push({ type: 'Basic', column, operator: operator as string, value, boolean })

        if (!(value instanceof Expression)) {
            this.addBinding(value, 'where')
        }

        return this
    }

    whereNull(column: string | Expression, boolean: 'and' | 'or' = 'and', not = false): this {
        this.wheres.push({ type: not ? 'NotNull' : 'Null', column, boolean })

        return this
    }

    whereNotNull(column: string | Expression, boolean: 'and' | 'or' = 'and'): this {
        return this.whereNull(column, boolean, true)
    }

    addBinding(value: unknown, type: BindingType = 'where'): this {
        if (Array.isArray(value)) {
            this.bindings[type].push(...value)
        } else {
            this.bindings[type].push(value)
        }

        return this
    }

    getBindings(): unknown[] {
        return Object.values(this.bindings).flat()
    }

    toSql(): string {
        return this.grammar.compileSelect(this)
    }

    toRawSql(): string {
        return this.grammar.substituteBindingsIntoRawSql(this.toSql(), this.getBindings())
    }

    async get(columns?: (string | Expression)[]): Promise<Row[]> {
        const original = this.columns

        if (original === null && columns !== undefined) {
            this.columns = columns
        }

        try {
            return await this.connection.select(this.toSql(), this.getBindings())
        } finally {
            this.columns = original
        }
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
}
