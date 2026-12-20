import type { Dialect } from "../Dialect.ts"
import type { Grammar } from "./Grammar.ts"
import { MariaDbGrammar } from "./MariaDbGrammar.ts"
import { MySqlGrammar } from "./MySqlGrammar.ts"
import { PostgresGrammar } from "./PostgresGrammar.ts"
import { SQLiteGrammar } from "./SQLiteGrammar.ts"

export { Grammar, type CompiledStatement } from "./Grammar.ts"
export { MariaDbGrammar, MySqlGrammar, PostgresGrammar, SQLiteGrammar }

export function grammarFor(dialect: Dialect): Grammar {
    switch (dialect) {
        case 'sqlite': return new SQLiteGrammar()
        case 'mariadb': return new MariaDbGrammar()
        case 'mysql': return new MySqlGrammar()
        case 'pgsql': return new PostgresGrammar()
    }
}
