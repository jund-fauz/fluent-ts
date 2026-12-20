import { Model } from "fluent-ts"

export class User extends Model {
    declare id: number
    declare name: string
    declare deleted_at: string | null

    greeting(): string {
        return `Hi ${this.name}`
    }
}

export class SalesPerson extends Model {
    declare id: number
}
