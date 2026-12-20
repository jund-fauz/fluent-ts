import { Expression } from "../../Database/Expression.ts"

/** Joins the column and the steps of a JSON path once `resolveColumn` has told them apart. */
export const JSON_PATH = '\u0000'

type Scoped = { from?: unknown; joins: { table: unknown; joins: Scoped['joins'] }[] }

/** The table names and aliases of the queries being compiled, outer ones included (correlated subqueries). */
const scopes: Set<string>[] = []

function addTable(tables: Set<string>, table: unknown): void {
    const text = table instanceof Expression ? String(table.getValue()) : typeof table === 'string' ? table : ''
    const alias = /\s+as\s+([`"]?)([^\s`"]+)\1\s*$/i.exec(text)

    if (alias !== null) {
        tables.add(alias[2]!)
    }

    if (!(table instanceof Expression) && text !== '') {
        tables.add(text.split(/\s+as\s+/i)[0]!.trim())
    }
}

function tablesOf(query: Scoped): Set<string> {
    const tables = new Set<string>()
    const joins = (list: Scoped['joins']) => list.forEach(join => { addTable(tables, join.table); joins(join.joins) })

    addTable(tables, query.from)
    joins(query.joins)

    return tables
}

/** Runs `compile` with the tables of `query` in scope, so `resolveColumn` can tell `table.column` from a JSON path. */
export function inQueryScope<T>(query: Scoped, compile: () => T): T {
    scopes.push(tablesOf(query))

    try {
        return compile()
    } finally {
        scopes.pop()
    }
}

/**
 * Tells `table.column` from a JSON path, both written with `.` (decision 0019): when the leading steps name a
 * table or alias of the query, they qualify the column (`users.meta.lang` is the column `users.meta`, path
 * `lang`); otherwise the first step is the column and the rest is the path (`meta.lang`). The column and the
 * steps come back joined by `JSON_PATH`. Outside a query (no scope) or ending in `*`, a name stays as it is.
 */
export function resolveColumn(value: string): string {
    const segments = value.split('.')

    if (segments.length === 1 || segments.at(-1) === '*' || scopes.length === 0) {
        return value
    }

    const tables = new Set(scopes.flatMap(scope => [...scope]))

    for (let qualifier = segments.length - 1; qualifier >= 1; qualifier--) {
        if (tables.has(segments.slice(0, qualifier).join('.'))) {
            return [segments.slice(0, qualifier + 1).join('.'), ...segments.slice(qualifier + 1)].join(JSON_PATH)
        }
    }

    return segments.join(JSON_PATH)
}
