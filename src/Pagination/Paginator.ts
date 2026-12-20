import { AbstractPaginator, type PaginatorOptions } from "./AbstractPaginator.ts"

/** Laravel's `Paginator` (`simplePaginate`): knows whether there is a next page, not the total. */
export class Paginator<T> extends AbstractPaginator<T> {
    protected readonly currentPageValue: number
    protected hasMore: boolean

    /** `items` may hold one item more than `perPage`: that extra item means there is a next page. */
    constructor(items: T[], protected readonly perPageValue: number, currentPage?: number, options: PaginatorOptions = {}) {
        super(options)
        this.currentPageValue = currentPage !== undefined && Number.isInteger(currentPage) && currentPage >= 1 ? currentPage : 1
        this.hasMore = items.length > perPageValue
        this.list = items.slice(0, perPageValue)
    }

    perPage(): number {
        return this.perPageValue
    }

    currentPage(): number {
        return this.currentPageValue
    }

    hasMorePages(): boolean {
        return this.hasMore
    }

    hasPages(): boolean {
        return this.currentPageValue !== 1 || this.hasMorePages()
    }

    onFirstPage(): boolean {
        return this.currentPageValue <= 1
    }

    onLastPage(): boolean {
        return !this.hasMorePages()
    }

    url(page: number): string {
        return this.buildUrl({ [this.pageName]: Math.max(page, 1) })
    }

    nextPageUrl(): string | null {
        return this.hasMorePages() ? this.url(this.currentPageValue + 1) : null
    }

    previousPageUrl(): string | null {
        return this.currentPageValue > 1 ? this.url(this.currentPageValue - 1) : null
    }

    firstItem(): number | null {
        return this.list.length > 0 ? (this.currentPageValue - 1) * this.perPageValue + 1 : null
    }

    lastItem(): number | null {
        const first = this.firstItem()

        return first === null ? null : first + this.list.length - 1
    }

    toArray(): Record<string, unknown> {
        return {
            current_page: this.currentPage(),
            current_page_url: this.url(this.currentPage()),
            data: this.items(),
            first_page_url: this.url(1),
            from: this.firstItem(),
            next_page_url: this.nextPageUrl(),
            path: this.path,
            per_page: this.perPage(),
            prev_page_url: this.previousPageUrl(),
            to: this.lastItem(),
        }
    }
}
