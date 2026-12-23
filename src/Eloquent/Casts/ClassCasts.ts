import { KObject } from "@jund-fauz/j-kompact"
import { Collection } from "../../Support/Array/Collection.ts"
import type { Row } from "../../Database/Driver.ts"
import type { Model } from "../Model.ts"
import type { CastsAttributes } from "./CastsAttributes.ts"
import { asJson, currentEncrypter, fromJson } from "./values.ts"

/** A decoded JSON list as a `Collection`, an object as a `KObject`. */
function collect(data: unknown): Collection<unknown> | KObject<unknown> | null {
    if (Array.isArray(data)) {
        return Collection.from(data)
    }

    return typeof data === 'object' && data !== null ? new KObject(data as Record<string, unknown>) : null
}

/**
 * Laravel's `AsCollection`: a JSON column as a `Collection` (a JSON object as a `KObject`, decision 0021).
 * The value is cached, so changing it in place (`model.tags.push('x')`) is saved.
 */
export class AsCollection implements CastsAttributes<Collection<unknown> | KObject<unknown> | null, unknown> {
    get(_model: Model, key: string, _value: unknown, attributes: Row) {
        return key in attributes ? collect(fromJson(attributes[key])) : null
    }

    set(_model: Model, key: string, value: unknown) {
        return { [key]: asJson(value) }
    }
}

/**
 * Laravel's `AsArrayObject`: a JSON column as an object or array that can be changed in place
 * (`model.options.theme = 'dark'` is saved). ⚠ A plain object, not PHP's `ArrayObject`.
 */
export class AsArrayObject implements CastsAttributes<Record<string, unknown> | unknown[] | null, unknown> {
    get(_model: Model, key: string, _value: unknown, attributes: Row) {
        const data = key in attributes ? fromJson(attributes[key]) : null

        return typeof data === 'object' ? data as Record<string, unknown> | unknown[] | null : null
    }

    set(_model: Model, key: string, value: unknown) {
        return { [key]: asJson(value) }
    }
}

/** Laravel's `AsEncryptedCollection`: `AsCollection`, encrypted with the `encrypted` casts' encrypter. */
export class AsEncryptedCollection implements CastsAttributes<Collection<unknown> | KObject<unknown> | null, unknown> {
    get(_model: Model, key: string, _value: unknown, attributes: Row) {
        const stored = attributes[key]

        return typeof stored === 'string' ? collect(fromJson(currentEncrypter().decryptString(stored))) : null
    }

    set(_model: Model, key: string, value: unknown) {
        return { [key]: value === null || value === undefined ? null : currentEncrypter().encryptString(asJson(value)) }
    }
}

/** Laravel's `AsEncryptedArrayObject`: `AsArrayObject`, encrypted. */
export class AsEncryptedArrayObject implements CastsAttributes<Record<string, unknown> | unknown[] | null, unknown> {
    get(_model: Model, key: string, _value: unknown, attributes: Row) {
        const stored = attributes[key]
        const data = typeof stored === 'string' ? fromJson(currentEncrypter().decryptString(stored)) : null

        return typeof data === 'object' ? data as Record<string, unknown> | unknown[] | null : null
    }

    set(_model: Model, key: string, value: unknown) {
        return { [key]: value === null || value === undefined ? null : currentEncrypter().encryptString(asJson(value)) }
    }
}
