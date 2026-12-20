import { MariaDbGrammar } from "./MariaDbGrammar.ts"

/**
 * MySQL is not supported officially yet (decision 0002): it uses the MariaDB grammar,
 * and the differences are listed as features in `Dialect.ts`.
 */
export class MySqlGrammar extends MariaDbGrammar {
    override readonly dialect = 'mysql'
}
