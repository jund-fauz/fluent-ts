import { RecordsNotFoundException } from "../Query/Exceptions.ts"

/** Laravel's `ModelNotFoundException`: `findOrFail`, `firstOrFail` and `sole` found no model. */
export class ModelNotFoundException extends RecordsNotFoundException {
    model = ''
    ids: unknown[] = []

    constructor(message = 'No query results for model.') {
        super(message)
        this.name = 'ModelNotFoundException'
    }

    /** Like Laravel: `No query results for model [User] 1, 2`. */
    setModel(model: string, ids: unknown | unknown[] = []): this {
        this.model = model
        this.ids = [ids].flat()
        this.message = `No query results for model [${model}]` + (this.ids.length > 0 ? ` ${this.ids.join(', ')}` : '.')

        return this
    }
}

/** Laravel's `MassAssignmentException`: `fill` got a key that is not fillable. */
export class MassAssignmentException extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'MassAssignmentException'
    }
}

/** Laravel's `MissingAttributeException` (`Model.preventAccessingMissingAttributes()`). */
export class MissingAttributeException extends Error {
    constructor(model: string, key: string) {
        super(`The attribute [${key}] either does not exist or was not retrieved for model [${model}].`)
        this.name = 'MissingAttributeException'
    }
}
