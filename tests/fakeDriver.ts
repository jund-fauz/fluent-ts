import type { Dialect, Driver, DriverResult } from "fluent-ts"

/** A driver that runs nothing and records the SQL it receives. */
export function fakeDriver(dialect: Dialect, rows: Record<string, unknown>[] = []): Driver & { log: string[] } {
    const log: string[] = []
    const result = (): DriverResult => ({ rows, affectedRows: rows.length, lastInsertId: null })
    const session = {
        async run(sql: string) { log.push(sql); return result() },
        async unprepared(sql: string) { log.push(sql) },
    }

    return {
        dialect,
        log,
        ...session,
        async reserve() { return { ...session, release() {} } },
        async close() {},
    }
}
