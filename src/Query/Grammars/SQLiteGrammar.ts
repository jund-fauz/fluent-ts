import { Grammar } from "./Grammar.ts"

/** SQLite; the base `Grammar` already follows SQLite where dialects differ. */
export class SQLiteGrammar extends Grammar {
    readonly dialect = 'sqlite'

    override readonly operators = ['=', '<', '>', '<=', '>=', '<>', '!=', 'like', 'not like', 'ilike', '&', '|', '<<', '>>']
}
