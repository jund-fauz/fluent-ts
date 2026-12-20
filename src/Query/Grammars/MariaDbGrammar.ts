import { Grammar } from "./Grammar.ts"

export class MariaDbGrammar extends Grammar {
    readonly dialect: 'mariadb' | 'mysql' = 'mariadb'

    protected override readonly quote = '`'

    override readonly operators = ['sounds like']
}
