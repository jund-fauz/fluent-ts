import type { Dialect } from "../Query/Dialect.ts"

export type Row = Record<string, unknown>

export type DriverResult = {
    rows: Row[]
    affectedRows: number
    /** The driver's last insert id; `null` when the driver has none (PostgreSQL). */
    lastInsertId: number | bigint | string | null
}

export interface DriverSession {
    /** Runs one statement with the driver's own placeholders (`?`, or `$1` for PostgreSQL). */
    run(sql: string, bindings: unknown[]): Promise<DriverResult>

    /** Runs SQL as is, without bindings or a prepared statement. */
    unprepared(sql: string): Promise<void>
}

/**
 * What a runtime has to provide; everything else (grammar, transactions, logging) is in `Connection`.
 * The core never imports a driver itself.
 */
export interface Driver extends DriverSession {
    readonly dialect: Dialect

    /** A session pinned to one physical connection, for a transaction. A single-connection driver returns itself. */
    reserve(): Promise<DriverSession & { release(): void }>

    close(): Promise<void>
}
