import type { Row } from "../Database/Driver.ts"
import type { Expression } from "../Database/Expression.ts"
import type { Builder as QueryBuilder, Operator } from "../Query/Builder.ts"
import type { Model, ModelStatic } from "./Model.ts"

/**
 * The arguments of `where`, typed per column. Like Laravel, with three arguments the second one is an
 * operator, or a value when it is not a known operator: then the third argument is ignored.
 */
export type WhereArgs<T> = {
    [K in keyof T & string]:
        | [column: K, operatorOrValue: T[K]]
        | [column: K, operatorOrValue: Operator | T[K], value: T[K]]
}[keyof T & string]

/** Laravel's Eloquent `Builder`: wraps a query builder and returns models instead of rows. */
export class Builder<T extends Model> {
    constructor(readonly query: QueryBuilder, readonly model: ModelStatic<T>) {}

    where(...args: WhereArgs<import("./Model.ts").Attributes<T>>): this {
        this.query.where(...(args as [string, string, unknown]))

        return this
    }

    async get(columns?: (string | Expression)[]): Promise<T[]> {
        return this.hydrate(await this.query.get(columns))
    }

    hydrate(rows: Row[]): T[] {
        const instance = new this.model()

        return rows.map(row => instance.newFromBuilder(row))
    }

    getQuery(): QueryBuilder {
        return this.query
    }

    getModel(): ModelStatic<T> {
        return this.model
    }

    toSql(): string {
        return this.query.toSql()
    }

    toRawSql(): string {
        return this.query.toRawSql()
    }

    getBindings(): unknown[] {
        return this.query.getBindings()
    }
}
