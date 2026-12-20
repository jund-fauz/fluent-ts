/** Raw SQL that is put into a query as is, like Laravel's `Expression` (`DB.raw`). */
export class Expression {
    constructor(readonly value: string | number) {}

    getValue(): string | number {
        return this.value
    }
}
