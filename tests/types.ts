// Checked by `tsc`, never executed: each line below must be a type error.
import { User } from "./models.ts"

export function invalidUsage() {
    // @ts-expect-error unknown column
    User.where('nope', 1)
    // @ts-expect-error wrong value type
    User.where('id', 'x')
    // @ts-expect-error column is not nullable
    User.where('name', null)
    // @ts-expect-error neither an operator nor a number
    User.query().where('id', 'nope', 1)
    // @ts-expect-error with two arguments an operator is the value, and '>' is not a number
    User.where('id', '>')
    // @ts-expect-error the ignored third argument still has the column's type
    User.where('name', 'Jundi', 1)
    // @ts-expect-error a method is not a column
    User.where('greeting', 'x')
    // @ts-expect-error a Model member is not a column
    User.where('exists', true)
}

// Each line below must type check.
export function validUsage() {
    User.where('id', 1)
    User.where('id', '>=', 1)
    User.where('name', 'like', 'Ju%')
    User.where('deleted_at', '!=', null)
    // Not an operator, so it is the value and the third argument is ignored (Laravel).
    User.where('name', 'Jundi', 'ignored')
}
