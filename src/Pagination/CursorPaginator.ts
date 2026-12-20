import { Buffer } from "node:buffer"
import { AbstractPaginator, type PaginatorOptions } from "./AbstractPaginator.ts"

/** Laravel's `Cursor`: the ordered columns' values of one row, and the direction. */
export class Cursor {
    constructor(protected readonly parameters: Record<string, unknown>, protected readonly pointsToNext = true) {}

    parameter(name: string): unknown {
        if (!(name in this.parameters)) {
            throw new Error(`Unable to find parameter [${name}] in pagination item.`)
        }

        return this.parameters[name]
    }

    pointsToNextItems(): boolean {
        return this.pointsToNext
    }

    pointsToPreviousItems(): boolean {
        return !this.pointsToNext
    }

    toArray(): Record<string, unknown> {
        return { ...this.parameters, _pointsToNextItems: this.pointsToNext }
    }

    /** URL-safe base64 of the JSON, like Laravel. */
    encode(): string {
        return Buffer.from(JSON.stringify(this.toArray())).toString('base64url')
    }

    /** `null` for an empty or invalid cursor, like Laravel. */
    static fromEncoded(encoded: string | null | undefined): Cursor | null {
        if (!encoded) {
            return null
        }

        try {
            const { _pointsToNextItems, ...parameters } = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))

            return typeof _pointsToNextItems === 'boolean' ? new Cursor(parameters, _pointsToNextItems) : null
        } catch {
            return null
        }
    }
}

export type CursorPaginatorOptions = Omit<PaginatorOptions, 'pageName'> & {
    cursorName?: string
    /** The keys of the ordered columns in each item. */
    parameters: string[]
}

/** Laravel's `CursorPaginator` (`cursorPaginate`). */
export class CursorPaginator<T> extends AbstractPaginator<T> {
    protected readonly cursorName: string
    protected readonly parameters: string[]
    protected readonly hasMore: boolean

    /** `items` may hold one item more than `perPage`, which means there are more in the cursor's direction. */
    constructor(items: T[], protected readonly perPageValue: number, protected readonly cursorValue: Cursor | null, options: CursorPaginatorOptions) {
        super(options)
        this.cursorName = options.cursorName ?? 'cursor'
        this.parameters = options.parameters
        this.hasMore = items.length > perPageValue
        this.list = items.slice(0, perPageValue)

        if (cursorValue?.pointsToPreviousItems()) {
            this.list.reverse()
        }
    }

    perPage(): number {
        return this.perPageValue
    }

    cursor(): Cursor | null {
        return this.cursorValue
    }

    getCursorName(): string {
        return this.cursorName
    }

    hasMorePages(): boolean {
        return (this.cursorValue === null && this.hasMore)
            || (this.cursorValue !== null && this.cursorValue.pointsToNextItems() && this.hasMore)
            || (this.cursorValue !== null && this.cursorValue.pointsToPreviousItems())
    }

    hasPages(): boolean {
        return !this.onFirstPage() || this.hasMorePages()
    }

    onFirstPage(): boolean {
        return this.cursorValue === null || (this.cursorValue.pointsToPreviousItems() && !this.hasMore)
    }

    onLastPage(): boolean {
        return !this.hasMorePages()
    }

    nextCursor(): Cursor | null {
        if ((this.cursorValue === null && !this.hasMore) || (this.cursorValue?.pointsToNextItems() && !this.hasMore) || this.list.length === 0) {
            return null
        }

        return this.getCursorForItem(this.list.at(-1)!, true)
    }

    previousCursor(): Cursor | null {
        if (this.cursorValue === null || (this.cursorValue.pointsToPreviousItems() && !this.hasMore) || this.list.length === 0) {
            return null
        }

        return this.getCursorForItem(this.list[0]!, false)
    }

    getCursorForItem(item: T, isNext = true): Cursor {
        const row = item as Record<string, unknown>
        const read = (key: string): unknown => (typeof (row as { getAttribute?: unknown }).getAttribute === 'function'
            ? (row as { getAttribute(key: string): unknown }).getAttribute(key)
            : row[key])

        return new Cursor(Object.fromEntries(this.parameters.map(key => [key, read(key)])), isNext)
    }

    url(cursor: Cursor | null): string {
        return this.buildUrl(cursor === null ? {} : { [this.cursorName]: cursor.encode() })
    }

    nextPageUrl(): string | null {
        const cursor = this.nextCursor()

        return cursor === null ? null : this.url(cursor)
    }

    previousPageUrl(): string | null {
        const cursor = this.previousCursor()

        return cursor === null ? null : this.url(cursor)
    }

    toArray(): Record<string, unknown> {
        return {
            data: this.items(),
            path: this.path,
            per_page: this.perPage(),
            next_cursor: this.nextCursor()?.encode() ?? null,
            next_page_url: this.nextPageUrl(),
            prev_cursor: this.previousCursor()?.encode() ?? null,
            prev_page_url: this.previousPageUrl(),
        }
    }
}
