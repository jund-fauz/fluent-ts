// Checked by `tsc`, never executed: each line below must be a type error.
import { KArray } from "@jund-fauz/j-kompact"
import { collect, type Builder, type Collection, type MappedModels, type Models } from "fluent-ts"
import { collect as arrayCollect, type Collection as ArrayCollection } from "fluent-ts/array"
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
    User.query().where('meta.lang', 'id')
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
    // With nothing declared in FluentConfig a list is a Collection (Models for models) and a keyed result a
    // KObject (decisions 0014, 0021).
    const users = await User.all()
    const names: Collection<string> = users.map(user => user.name)
    const same: Models<User> = users.map(user => user)
    const unique: Models<User> = users.unique()
    const asKArray: KArray<User> = users
    const rows: Collection<Record<string, unknown>> = await User.query().toBase().get()
    const byId = await User.pluck('name', 'id')
    const plain: Record<string, unknown> = byId.toJSON()
    const keys: unknown[] = users.modelKeys()
    const one: User | null = users.find(1)
    const callback: User | undefined = users.find(user => user.id === 1)
    const several: Models<User> = users.find([1, 2])
    const query: Builder<User> = users.toQuery()
    void same, unique, asKArray, rows, plain, keys, one, callback, several, query
    return names
}

export function collectionTypes() {
    // The Laravel forms win over the KArray-shaped "shadow" overloads (decision 0021).
    const items = collect([{ id: 1, price: 2 }])
    const where: Collection<{ id: number, price: number }> = items.where('id', 1)
    const whereOperator: Collection<{ id: number, price: number }> = items.where('id', '>', 0)
    const whereItem: Collection<{ id: number, price: number }> = items.where('id', { id: 1, price: 2 })
    const max: number | null = collect([1, 2]).max()
    const min: number | null = collect([1, 2]).min()
    const sum: number = items.sum('price')
    const precise: string = items.sum('price', { needPrecision: true })
    const plucked: Collection<any> = items.pluck('id')
    const taken: Collection<{ id: number, price: number }> = items.take(1)
    // A Collection is still a KArray for TypeScript; through a KArray type, `where` is typed as KArray's.
    const asKArray: KArray<{ id: number, price: number }> = items
    // A Collection's max()/min() may be null (Laravel), checked without a suppression directive.
    const largest = collect([1]).max()
    const smallest = collect([1]).min()
    const maxNullable: null extends typeof largest ? true : false = true
    const minNullable: null extends typeof smallest ? true : false = true
    // The fluent-ts/array subpath gives the same class.
    const fromSubpath: ArrayCollection<number> = collect([1])
    const viaSubpath: Collection<number> = arrayCollect([1])
    return [where, whereOperator, whereItem, max, min, sum, precise, plucked, taken, asKArray, maxNullable, minNullable, fromSubpath, viaSubpath]
}

export async function modelsCollectionTypes() {
    // Models: unique/except per primary key stay Models; pluck, flatMap, zip, ... are base collections (Q8, Q9b).
    const users = await User.all()
    const except: Models<User> = users.except([1])
    const exceptArgs: Models<User> = users.except(1, 2)
    const uniqueBy: Models<User> = users.unique('name')
    const filtered: Models<User> = users.where('id', '>', 1)
    const names: Collection<any> = users.pluck('name')
    const flat: Collection<number> = users.flatMap(user => [user.id])
    const zipped: Collection<Collection<unknown>> = users.zip([1])
    const padded: Collection<User> = users.pad(3, users[0]!)
    const mapped: MappedModels<string> = users.map(user => user.name)
    // A map to non-models is not Models.
    const notModels: typeof mapped extends Models<any> ? false : true = true
    return [except, exceptArgs, uniqueBy, filtered, names, flat, zipped, padded, notModels]
}
