// Checked by tsconfig.plain.json only: the augmentation would change the types of every other file.
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { User } from "../models.ts"

declare module "fluent-ts" {
    interface FluentConfig {
        returnPlainObject: true
    }
}

export async function plainResults() {
    const users = await User.all()
    const list: User[] = users
    // @ts-expect-error a plain array has no Collection methods
    users.pluck('name')
    // @ts-expect-error nor does it have Models methods
    users.modelKeys()
    // @ts-expect-error nor is it a KArray
    const asKArray: KArray<User> = users
    const byId = await User.pluck('name', 'id')
    const record: Record<string, unknown> = byId
    // @ts-expect-error a plain object is not a KObject
    const asKObject: KObject<unknown> = byId
    return [list, record, asKArray, asKObject]
}
