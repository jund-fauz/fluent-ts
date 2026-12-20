import { Grammar } from "./Grammar.ts"

export class SQLiteGrammar extends Grammar {
    readonly dialect = 'sqlite'

    override readonly operators = ['=', '<', '>', '<=', '>=', '<>', '!=', 'like', 'not like', 'ilike', '&', '|', '<<', '>>']
}
