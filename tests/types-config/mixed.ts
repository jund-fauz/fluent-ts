// Checked by tsconfig.mixed.json only: the augmentation would change the types of every other file.
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { Collection, Models } from "fluent-ts"
import { User } from "../models.ts"

declare module "fluent-ts" {
    interface FluentConfig {
        returnPlainObject: boolean
    }
}

export async function mixedResults() {
    // Some connections return plain values, so a result is either one: array methods work, Collection ones need narrowing.
    const users = await User.all()
    const names = users.map(user => user.name)
    // @ts-expect-error a Collection-only method needs narrowing first
    users.pluck('name')
    if (users instanceof Collection) users.pluck('name')
    if (users instanceof KArray) users.chunk(2)
    // @ts-expect-error Models methods need narrowing too
    users.modelKeys()
    if (users instanceof Models) users.modelKeys()
    const byId = await User.pluck('name', 'id')
    // @ts-expect-error toJSON is KObject-only
    byId.toJSON()
    if (byId instanceof KObject) byId.toJSON()
    return names
}
