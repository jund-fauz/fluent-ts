import type { Builder as QueryBuilder } from "../Query/Builder.ts"
import { Connection, type ConnectionOptions, type QueryExecuted } from "./Connection.ts"
import type { Driver, Row } from "./Driver.ts"
import { Expression } from "./Expression.ts"

/** Laravel's `DatabaseManager` (the `DB` facade): named connections, and shortcuts to the default one. */
export class DatabaseManager {
    #connections = new Map<string, Connection>()
    #default = 'default'

    /** Like Laravel's Capsule `addConnection($config, $name)`, with a runtime driver instead of a config array. */
    addConnection(driver: Driver, name = 'default', options: ConnectionOptions = {}): Connection {
        const connection = new Connection(driver, name, options)
        this.#connections.set(name, connection)

        return connection
    }

    connection(name?: string | null): Connection {
        const key = name ?? this.#default
        const connection = this.#connections.get(key)

        if (!connection) {
            throw new Error(`Database connection [${key}] not configured.`)
        }

        return connection
    }

    getDefaultConnection(): string {
        return this.#default
    }

    setDefaultConnection(name: string): void {
        this.#default = name
    }

    getConnections(): Connection[] {
        return [...this.#connections.values()]
    }

    /** Closes the connection and forgets it. */
    async purge(name?: string): Promise<void> {
        const connection = this.connection(name)
        this.#connections.delete(connection.name)
        await connection.disconnect()
    }

    raw(value: string | number): Expression {
        return new Expression(value)
    }

    table(table: string | Expression, as?: string): QueryBuilder {
        return this.connection().table(table, as)
    }

    select(query: string, bindings?: unknown[]): Promise<Row[]> {
        return this.connection().select(query, bindings)
    }

    selectOne(query: string, bindings?: unknown[]): Promise<Row | null> {
        return this.connection().selectOne(query, bindings)
    }

    insert(query: string, bindings?: unknown[]): Promise<boolean> {
        return this.connection().insert(query, bindings)
    }

    update(query: string, bindings?: unknown[]): Promise<number> {
        return this.connection().update(query, bindings)
    }

    delete(query: string, bindings?: unknown[]): Promise<number> {
        return this.connection().delete(query, bindings)
    }

    statement(query: string, bindings?: unknown[]): Promise<boolean> {
        return this.connection().statement(query, bindings)
    }

    affectingStatement(query: string, bindings?: unknown[]): Promise<number> {
        return this.connection().affectingStatement(query, bindings)
    }

    unprepared(query: string): Promise<boolean> {
        return this.connection().unprepared(query)
    }

    transaction<T>(callback: (connection: Connection) => Promise<T> | T, attempts?: number): Promise<T> {
        return this.connection().transaction(callback, attempts)
    }

    beginTransaction(): Promise<void> {
        return this.connection().beginTransaction()
    }

    commit(): Promise<void> {
        return this.connection().commit()
    }

    rollBack(toLevel?: number): Promise<void> {
        return this.connection().rollBack(toLevel)
    }

    transactionLevel(): number {
        return this.connection().transactionLevel()
    }

    listen(callback: (query: QueryExecuted) => void): void {
        this.connection().listen(callback)
    }

    enableQueryLog(): void {
        this.connection().enableQueryLog()
    }

    disableQueryLog(): void {
        this.connection().disableQueryLog()
    }

    getQueryLog(): QueryExecuted[] {
        return this.connection().getQueryLog()
    }

    flushQueryLog(): void {
        this.connection().flushQueryLog()
    }
}

export const DB = new DatabaseManager()
