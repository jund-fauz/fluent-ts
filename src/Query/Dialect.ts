/** Driver names, the same as Laravel's `getDriverName()`. */
export type Dialect = 'sqlite' | 'mariadb' | 'mysql' | 'pgsql'

/**
 * Features that differ between dialects. MySQL shares the MariaDB grammar,
 * so every place where the two disagree must be listed here, never inferred.
 */
export type Feature =
    /** `INSERT ... RETURNING`: MariaDB 10.5+, PostgreSQL, SQLite 3.35+; not MySQL. */
    | 'returning'

const features: Record<Dialect, ReadonlySet<Feature>> = {
    sqlite: new Set(['returning']),
    mariadb: new Set(['returning']),
    mysql: new Set(),
    pgsql: new Set(['returning']),
}

export function supports(dialect: Dialect, feature: Feature): boolean {
    return features[dialect].has(feature)
}
