// Checked by `tsc`, never executed: each line below must be a type error.
import { KArray, KObject } from "@jund-fauz/j-kompact"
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

export function modelBuilderUsage() {
    // Qualified columns and JSON paths are not checked against the model.
    User.where('users.id', 1)
    User.query().where('meta->lang', 'id')
    // A nested where gets the model's builder.
    User.where(query => query.where('id', 1).orWhere('name', 'x'))
    // @ts-expect-error unknown column inside a nested where
    User.where(query => query.where('nope', 1))
    // @ts-expect-error orWhere is checked too
    User.query().orWhere('nope', 1)
    // Builder methods chain and keep the model type.
    const first: Promise<User | null> = User.orderBy('id').where('id', '>', 1).first()
    const found: Promise<User[]> = User.find([1, 2])
    return [first, found]
}

export async function resultTypes() {
    // A list is a KArray or, with returnPlainObject, a plain array: array methods work on both.
    const users = await User.all()
    const names: string[] = users.map(user => user.name)
    // @ts-expect-error a KArray-only method needs narrowing first
    users.unique()
    if (users instanceof KArray) users.unique()
    // A keyed result is a KObject or a plain object.
    const byId = await User.pluck('name', 'id')
    // @ts-expect-error toJSON is KObject-only
    byId.toJSON()
    if (byId instanceof KObject) byId.toJSON()
    return names
}
