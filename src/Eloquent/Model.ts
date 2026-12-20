import { DB, type DatabaseManager } from "../Database/DatabaseManager.ts"
import type { Connection } from "../Database/Connection.ts"
import type { Row } from "../Database/Driver.ts"
import { Str } from "../Support/Str.ts"
import { Builder } from "./Builder.ts"
import type { WhereArgs } from "./Builder.ts"

export interface ModelStatic<T extends Model> {
    new (): T
    readonly name: string
    getTable(): string
    getConnection(): Connection
}

/** The columns of a model: its properties, without methods and without `Model`'s own members. */
export type Attributes<T> = {
    [K in keyof T as K extends keyof Model ? never : T[K] extends (...args: any[]) => any ? never : K]: T[K]
}

/**
 * Columns live in `attributes`, as in Eloquent; `user.name` reads and writes them through a Proxy.
 * Declare columns with `declare` (`declare name: string`), never as class fields: a field would
 * hide the attribute behind its own value.
 */
const attributeAccess: ProxyHandler<Model> = {
    get(target, key, receiver) {
        if (typeof key === 'symbol' || key in target) {
            return Reflect.get(target, key, receiver)
        }

        return target.getAttribute(key)
    },

    set(target, key, value, receiver) {
        if (typeof key === 'symbol' || key in target) {
            return Reflect.set(target, key, value, receiver)
        }

        target.setAttribute(key, value)

        return true
    },

    has(target, key) {
        return key in target || (typeof key === 'string' && key in target.attributes)
    },

    deleteProperty(target, key) {
        if (typeof key === 'string' && !(key in target) && key in target.attributes) {
            delete target.attributes[key]

            return true
        }

        return Reflect.deleteProperty(target, key)
    },
}

/** Laravel's Eloquent `Model`. */
export abstract class Model {
    /** The table; by default the snake_case plural of the class name, like Laravel. */
    static table?: string

    /** The connection name; by default `DB`'s default connection. */
    static connection?: string

    /** Where models get their connections from (Laravel's connection resolver). */
    static resolver: DatabaseManager = DB

    attributes: Row = {}
    original: Row = {}
    exists = false

    constructor() {
        return new Proxy(this, attributeAccess)
    }

    static getTable(): string {
        return this.table ?? Str.snake(Str.pluralStudly(this.name))
    }

    static getConnectionName(): string | undefined {
        return this.connection
    }

    static getConnection(): Connection {
        return this.resolver.connection(this.connection)
    }

    static query<T extends Model>(this: ModelStatic<T>): Builder<T> {
        return new Builder<T>(this.getConnection().table(this.getTable()), this)
    }

    static where<T extends Model>(this: ModelStatic<T>, ...args: WhereArgs<Attributes<T>>): Builder<T> {
        return new Builder<T>(this.getConnection().table(this.getTable()), this).where(...args)
    }

    static all<T extends Model>(this: ModelStatic<T>): Promise<T[]> {
        return new Builder<T>(this.getConnection().table(this.getTable()), this).get()
    }

    /** Laravel returns `null` for a missing attribute. */
    getAttribute(key: string): unknown {
        return key in this.attributes ? this.attributes[key] : null
    }

    setAttribute(key: string, value: unknown): this {
        this.attributes[key] = value

        return this
    }

    getAttributes(): Row {
        return { ...this.attributes }
    }

    setRawAttributes(attributes: Row, sync = false): this {
        this.attributes = { ...attributes }

        if (sync) {
            this.syncOriginal()
        }

        return this
    }

    getOriginal(): Row
    getOriginal(key: string): unknown
    getOriginal(key?: string): unknown {
        if (key === undefined) {
            return { ...this.original }
        }

        return key in this.original ? this.original[key] : null
    }

    syncOriginal(): this {
        this.original = { ...this.attributes }

        return this
    }

    getDirty(): Row {
        const dirty: Row = {}

        for (const [key, value] of Object.entries(this.attributes)) {
            if (!(key in this.original) || !Object.is(this.original[key], value)) {
                dirty[key] = value
            }
        }

        return dirty
    }

    isDirty(attributes?: string | string[]): boolean {
        const dirty = Object.keys(this.getDirty())

        if (attributes === undefined) {
            return dirty.length > 0
        }

        return [attributes].flat().some(key => dirty.includes(key))
    }

    isClean(attributes?: string | string[]): boolean {
        return !this.isDirty(attributes)
    }

    /** Laravel's `newFromBuilder`: a model for a row that exists in the database. */
    newFromBuilder(attributes: Row): this {
        const model = new (this.constructor as new () => this)()
        model.setRawAttributes(attributes, true)
        model.exists = true

        return model
    }
}
