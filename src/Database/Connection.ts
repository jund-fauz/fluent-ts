import { AsyncLocalStorage } from "node:async_hooks"
import { Builder as QueryBuilder } from "../Query/Builder.ts"
import type { Dialect } from "../Query/Dialect.ts"
import { grammarFor, type Grammar } from "../Query/Grammars/index.ts"
import type { Driver, DriverResult, DriverSession, Row } from "./Driver.ts"
import { Expression } from "./Expression.ts"
import { asDateTime, formatDate, isDateValue } from "../Support/Date.ts"
import { QueryException, UniqueConstraintViolationException } from "./QueryException.ts"

/** Settings of a connection that are not part of the driver. */
export type ConnectionOptions = {
    /**
     * Return plain arrays and objects instead of `Collection` (lists, Laravel's Collection) and `KObject`
     * (keyed results, such as `pluck(column, key)`). A query can override it with `options()`.
     * Default `false`.
     */
    returnPlainObject?: boolean
}

export type QueryExecuted = {
    sql: string
    bindings: unknown[]
    /** Milliseconds. */
    time: number
    connectionName: string
    connection: Connection
}

type Transaction = {
    session: DriverSession & { release(): void }
    level: number
}

/** Messages of Laravel's `DetectsConcurrencyErrors`: a transaction with attempts left is retried after these. */
const concurrencyErrors = [
    'deadlock found when trying to get lock',
    'deadlock detected',
    'the database file is locked',
    'database is locked',
    'database table is locked',
    'a table in the database is locked',
    'has been chosen as the deadlock victim',
    'lock wait timeout exceeded; try restarting transaction',
    'wsrep detected deadlock/conflict and aborted the transaction. try restarting the transaction',
    'could not serialize access',
]

/**
 * Laravel's `Connection`: runs SQL written with `?` placeholders on every dialect, keeps transactions, and logs queries.
 *
 * A transaction started with `transaction(fn)` only covers the queries made inside `fn` (through async context),
 * so concurrent requests on one connection never share it. `beginTransaction()` has no callback to scope, so it
 * covers every query on this connection until `commit()` or `rollBack()`, as in Laravel.
 */
export class Connection {
    readonly #grammar: Grammar
    readonly #context = new AsyncLocalStorage<Transaction>()
    #manual?: Transaction
    #listeners: ((query: QueryExecuted) => void)[] = []
    #queryLog: QueryExecuted[] = []
    #loggingQueries = false

    constructor(readonly driver: Driver, readonly name = 'default', readonly options: ConnectionOptions = {}) {
        this.#grammar = grammarFor(driver.dialect)
    }

    getName(): string {
        return this.name
    }

    getDriverName(): Dialect {
        return this.driver.dialect
    }

    getQueryGrammar(): Grammar {
        return this.#grammar
    }

    table(table: string | Expression, as?: string): QueryBuilder {
        return this.query().fromTable(table, as)
    }

    query(): QueryBuilder {
        return new QueryBuilder(this)
    }

    raw(value: string | number): Expression {
        return new Expression(value)
    }

    async select(query: string, bindings: unknown[] = []): Promise<Row[]> {
        return (await this.run(query, bindings)).rows
    }

    async selectOne(query: string, bindings: unknown[] = []): Promise<Row | null> {
        return (await this.select(query, bindings))[0] ?? null
    }

    async insert(query: string, bindings: unknown[] = []): Promise<boolean> {
        return this.statement(query, bindings)
    }

    async update(query: string, bindings: unknown[] = []): Promise<number> {
        return this.affectingStatement(query, bindings)
    }

    async delete(query: string, bindings: unknown[] = []): Promise<number> {
        return this.affectingStatement(query, bindings)
    }

    async statement(query: string, bindings: unknown[] = []): Promise<boolean> {
        await this.run(query, bindings)

        return true
    }

    async affectingStatement(query: string, bindings: unknown[] = []): Promise<number> {
        return (await this.run(query, bindings)).affectedRows
    }

    async unprepared(query: string): Promise<boolean> {
        const start = performance.now()

        try {
            await this.#session().unprepared(query)
        } catch (error) {
            throw new QueryException(this.name, query, [], error, query)
        }

        this.#logQuery(query, [], start)

        return true
    }

    /** Runs a statement and returns the driver's result; the base of every other query method. */
    async run(query: string, bindings: unknown[] = []): Promise<DriverResult> {
        const prepared = this.prepareBindings(bindings)
        const start = performance.now()
        let result: DriverResult

        try {
            result = await this.#session().run(this.#grammar.compilePlaceholders(query), prepared)
        } catch (error) {
            const Exception = this.isUniqueConstraintError(error) ? UniqueConstraintViolationException : QueryException

            throw new Exception(this.name, query, prepared, error, this.#grammar.substituteBindingsIntoRawSql(query, prepared))
        }

        this.#logQuery(query, prepared, start)

        return result
    }

    /** Laravel's `prepareBindings`: dates (`Date`, Temporal) are written in the grammar's date format, booleans become 1/0 except on PostgreSQL. */
    prepareBindings(bindings: unknown[]): unknown[] {
        return bindings.map(value => {
            if (isDateValue(value)) {
                return formatDate(asDateTime(value), this.#grammar.getDateFormat())
            }

            if (typeof value === 'boolean' && this.driver.dialect !== 'pgsql') {
                return value ? 1 : 0
            }

            return value
        })
    }

    async transaction<T>(callback: (connection: this) => Promise<T> | T, attempts = 1): Promise<T> {
        for (let attempt = 1; ; attempt++) {
            const outer = this.#current()

            if (outer) {
                await this.#savepoint(outer)

                try {
                    const result = await callback(this)
                    outer.level--

                    return result
                } catch (error) {
                    await this.#rollBackTo(outer, outer.level - 1)
                    throw error
                }
            }

            const transaction = await this.#open()

            try {
                const result = await this.#context.run(transaction, () => callback(this))
                await this.#close(transaction, 'COMMIT')

                return result
            } catch (error) {
                await this.#close(transaction, 'ROLLBACK')

                if (attempt < attempts && this.causedByConcurrencyError(error)) {
                    continue
                }

                throw error
            }
        }
    }

    async beginTransaction(): Promise<void> {
        const current = this.#current()

        if (current) {
            await this.#savepoint(current)
        } else {
            this.#manual = await this.#open()
        }
    }

    async commit(): Promise<void> {
        const current = this.#current()

        if (!current) {
            return
        }

        if (current.level === 1) {
            await this.#close(current, 'COMMIT')
        } else {
            current.level--
        }
    }

    /** Laravel's `rollBack($toLevel)`: without a level, undoes the innermost transaction. */
    async rollBack(toLevel?: number): Promise<void> {
        const current = this.#current()

        if (current) {
            await this.#rollBackTo(current, toLevel ?? current.level - 1)
        }
    }

    transactionLevel(): number {
        return this.#current()?.level ?? 0
    }

    /** Laravel's `isUniqueConstraintError`, per driver: the error a duplicate key raises. */
    isUniqueConstraintError(error: unknown): boolean {
        const { code, errno, message } = (error ?? {}) as { code?: unknown; errno?: unknown; message?: unknown }
        const text = String(message ?? '')

        switch (this.getDriverName()) {
            case 'sqlite':
                return /UNIQUE constraint failed|PRIMARY KEY must be unique|columns? .* (is|are) not unique/i.test(text)
            case 'pgsql':
                return code === '23505' || errno === '23505' || /duplicate key value violates unique constraint/i.test(text)
            default:
                return errno === 1062 || code === 'ER_DUP_ENTRY' || /Duplicate entry .+ for key/i.test(text)
        }
    }

    causedByConcurrencyError(error: unknown): boolean {
        const message = String(error instanceof QueryException ? (error.cause as Error)?.message : (error as Error)?.message).toLowerCase()

        return concurrencyErrors.some(text => message.includes(text))
    }

    listen(callback: (query: QueryExecuted) => void): void {
        this.#listeners.push(callback)
    }

    enableQueryLog(): void {
        this.#loggingQueries = true
    }

    disableQueryLog(): void {
        this.#loggingQueries = false
    }

    logging(): boolean {
        return this.#loggingQueries
    }

    getQueryLog(): QueryExecuted[] {
        return [...this.#queryLog]
    }

    flushQueryLog(): void {
        this.#queryLog = []
    }

    async disconnect(): Promise<void> {
        await this.driver.close()
    }

    #current(): Transaction | undefined {
        return this.#context.getStore() ?? this.#manual
    }

    #session(): DriverSession {
        return this.#current()?.session ?? this.driver
    }

    async #open(): Promise<Transaction> {
        const session = await this.driver.reserve()

        try {
            await session.unprepared('BEGIN')
        } catch (error) {
            session.release()
            throw new QueryException(this.name, 'BEGIN', [], error, 'BEGIN')
        }

        return { session, level: 1 }
    }

    async #close(transaction: Transaction, statement: 'COMMIT' | 'ROLLBACK'): Promise<void> {
        try {
            await transaction.session.unprepared(statement)
        } finally {
            transaction.level = 0
            transaction.session.release()

            if (this.#manual === transaction) {
                this.#manual = undefined
            }
        }
    }

    async #savepoint(transaction: Transaction): Promise<void> {
        await transaction.session.unprepared(`SAVEPOINT trans${transaction.level + 1}`)
        transaction.level++
    }

    async #rollBackTo(transaction: Transaction, toLevel: number): Promise<void> {
        if (toLevel < 0 || toLevel >= transaction.level) {
            return
        }

        if (toLevel === 0) {
            await this.#close(transaction, 'ROLLBACK')
        } else {
            await transaction.session.unprepared(`ROLLBACK TO SAVEPOINT trans${toLevel + 1}`)
            transaction.level = toLevel
        }
    }

    #logQuery(sql: string, bindings: unknown[], start: number): void {
        const query: QueryExecuted = { sql, bindings, time: performance.now() - start, connectionName: this.name, connection: this }

        if (this.#loggingQueries) {
            this.#queryLog.push(query)
        }

        for (const listener of this.#listeners) {
            listener(query)
        }
    }
}
