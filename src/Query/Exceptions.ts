/** Laravel's `RecordNotFoundException` (query builder `firstOrFail`). */
export class RecordNotFoundException extends Error {
    constructor(message = 'No record found for the given query.') {
        super(message)
        this.name = 'RecordNotFoundException'
    }
}

/** Laravel's `RecordsNotFoundException` (`sole` with no rows). */
export class RecordsNotFoundException extends Error {
    constructor(message = 'No records found.') {
        super(message)
        this.name = 'RecordsNotFoundException'
    }
}

/** Laravel's `MultipleRecordsFoundException` (`sole` with more than one row). */
export class MultipleRecordsFoundException extends Error {
    constructor(readonly count: number) {
        super(`${count} records were found.`)
        this.name = 'MultipleRecordsFoundException'
    }
}
