import { SQL } from "bun"
import type { Driver, DriverResult, DriverSession } from "../Database/Driver.ts"
import type { Dialect } from "../Query/Dialect.ts"

const dialects: Record<string, Dialect> = {
    sqlite: 'sqlite',
    mysql: 'mysql',
    mariadb: 'mariadb',
    postgres: 'pgsql',
}

export type BunDriverOptions = Omit<SQL.Options, 'url'> & {
    /** Overrides the dialect read from the URL, for example a MySQL server behind a `mariadb://` URL. */
    dialect?: Dialect
}

type Unsafe = Pick<SQL, 'unsafe'>

async function run(sql: Unsafe, query: string, bindings: unknown[]): Promise<DriverResult> {
    const result = await sql.unsafe(query, bindings) as unknown[] & { affectedRows?: number; count?: number; lastInsertRowid?: number | bigint | null }

    return {
        rows: [...result] as DriverResult['rows'],
        affectedRows: Number(result.affectedRows ?? result.count ?? 0),
        lastInsertId: result.lastInsertRowid ?? null,
    }
}

/**
 * Runtime driver for bun through `Bun.sql`: `postgres://`, `mariadb://`, `mysql://` or `sqlite://`.
 * The URL scheme decides the dialect, because the server type cannot be told from the URL alone.
 */
export class BunDriver implements Driver {
    readonly dialect: Dialect
    readonly #sql: SQL

    constructor(url: string, { dialect: override, ...options }: BunDriverOptions = {}) {
        this.#sql = new SQL(url, options as SQL.Options)

        // With cached prepared statements, Bun.sql learns the parameter types from PostgreSQL and
        // encodes a string bound to a json/jsonb column as a JSON string ('"{...}"'), not an object.
        // Unnamed statements send strings untyped, so PostgreSQL parses them, as PDO does for Laravel.
        // The first client has not connected yet (Bun.sql connects on the first query).
        if (this.#sql.options.adapter === 'postgres' && (options as { prepare?: boolean }).prepare === undefined) {
            void this.#sql.close()
            this.#sql = new SQL(url, { ...options, prepare: false } as SQL.Options)
        }

        const adapter = String(this.#sql.options.adapter)
        const dialect = override ?? dialects[adapter]

        if (!dialect) {
            throw new Error(`Unsupported Bun.sql adapter: ${adapter}`)
        }

        this.dialect = dialect
    }

    run(query: string, bindings: unknown[]): Promise<DriverResult> {
        return run(this.#sql, query, bindings)
    }

    async unprepared(query: string): Promise<void> {
        await this.#sql.unsafe(query)
    }

    async reserve(): Promise<DriverSession & { release(): void }> {
        // Bun.sql keeps SQLite on a single connection and cannot reserve one.
        if (this.#sql.options.adapter === 'sqlite') {
            return { run: (q, b) => this.run(q, b), unprepared: q => this.unprepared(q), release() {} }
        }

        const reserved = await this.#sql.reserve()

        return {
            run: (query, bindings) => run(reserved, query, bindings),
            unprepared: async query => { await reserved.unsafe(query) },
            release: () => reserved.release(),
        }
    }

    async close(): Promise<void> {
        await this.#sql.close()
    }
}
