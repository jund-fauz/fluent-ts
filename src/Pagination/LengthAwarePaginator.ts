import type { PaginatorOptions } from "./AbstractPaginator.ts"
import { Paginator } from "./Paginator.ts"

export type PaginationLink = { url: string | null; label: string; active: boolean }

/** Laravel's `LengthAwarePaginator` (`paginate`): knows the total and the last page. */
export class LengthAwarePaginator<T> extends Paginator<T> {
    protected readonly lastPageValue: number

    /** Unlike `Paginator`, `items` holds exactly the items of this page. */
    constructor(items: T[], protected readonly totalValue: number, perPage: number, currentPage?: number, options: PaginatorOptions = {}) {
        super(items, perPage, currentPage, options)
        this.list = items.slice(0, perPage)
        this.lastPageValue = Math.max(Math.ceil(totalValue / perPage), 1)
        this.hasMore = this.currentPage() < this.lastPageValue
    }

    total(): number {
        return this.totalValue
    }

    lastPage(): number {
        return this.lastPageValue
    }

    override hasPages(): boolean {
        return this.lastPageValue > 1
    }

    /** Laravel's `UrlWindow`: all pages when there are few, else first, slider and last with `...` between. */
    elements(): (string | Record<number, string>)[] {
        const pages = (from: number, to: number): Record<number, string> =>
            Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, this.url(from + i)]))

        const last = this.lastPageValue
        const current = this.currentPage()
        const side = this.onEachSide
        const window = side + 4

        let first: Record<number, string> | null
        let slider: Record<number, string> | null = null
        let end: Record<number, string> | null = null

        if (last < side * 2 + 8) {
            first = pages(1, last)
        } else if (current <= window) {
            first = pages(1, window + side)
            end = pages(last - 1, last)
        } else if (current > last - window) {
            first = pages(1, 2)
            end = pages(last - (window + (side - 1)), last)
        } else {
            first = pages(1, 2)
            slider = pages(current - side, current + side)
            end = pages(last - 1, last)
        }

        return [first, slider ? '...' : null, slider, end ? '...' : null, end].filter(part => part !== null)
    }

    /** The `links` of `toArray`, with Laravel's English labels. */
    linkCollection(): PaginationLink[] {
        const links: PaginationLink[] = [{ url: this.previousPageUrl(), label: '&laquo; Previous', active: false }]

        for (const element of this.elements()) {
            if (typeof element === 'string') {
                links.push({ url: null, label: element, active: false })
                continue
            }

            for (const [page, url] of Object.entries(element)) {
                links.push({ url, label: page, active: Number(page) === this.currentPage() })
            }
        }

        links.push({ url: this.nextPageUrl(), label: 'Next &raquo;', active: false })

        return links
    }

    override toArray(): Record<string, unknown> {
        return {
            current_page: this.currentPage(),
            data: this.items(),
            first_page_url: this.url(1),
            from: this.firstItem(),
            last_page: this.lastPage(),
            last_page_url: this.url(this.lastPage()),
            links: this.linkCollection(),
            next_page_url: this.nextPageUrl(),
            path: this.path,
            per_page: this.perPage(),
            prev_page_url: this.previousPageUrl(),
            to: this.lastItem(),
            total: this.total(),
        }
    }
}
