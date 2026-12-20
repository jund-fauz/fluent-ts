/** Laravel's `QueryException`: the driver error with the connection name and the SQL. */
export class QueryException extends Error {
    constructor(
        readonly connectionName: string,
        readonly sql: string,
        readonly bindings: unknown[],
        override readonly cause: unknown,
        rawSql: string,
    ) {
        super(`${cause instanceof Error ? cause.message : String(cause)} (Connection: ${connectionName}, SQL: ${rawSql})`, { cause })
        this.name = 'QueryException'
    }
}
