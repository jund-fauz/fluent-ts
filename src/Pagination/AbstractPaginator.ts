export type PaginatorOptions = {
    path?: string
    pageName?: string
    query?: Record<string, string | number>
    fragment?: string
}

/**
 * The shared part of Laravel's paginators. Without an HTTP request, the current page, path and cursor
 * come from resolvers (Laravel's `currentPageResolver` and friends); by default page 1 and path `/`.
 */
export abstract class AbstractPaginator<T> implements Iterable<T> {
    static #currentPathResolver: () => string = () => '/'
    static #currentPageResolver: (pageName: string) => unknown = () => 1
    static #currentCursorResolver: (cursorName: string) => string | null = () => null

    protected list: T[] = []
    protected path: string
    protected pageName: string
    protected query: Record<string, string | number>
    protected fragmentValue: string | null
    onEachSide = 3

    constructor(options: PaginatorOptions = {}) {
        this.path = options.path === undefined || options.path === '/' ? options.path ?? '/' : options.path.replace(/\/$/, '')
        this.pageName = options.pageName ?? 'page'
        this.query = { ...options.query }
        this.fragmentValue = options.fragment ?? null
    }

    static currentPathResolver(resolver: () => string): void {
        AbstractPaginator.#currentPathResolver = resolver
    }

    static currentPageResolver(resolver: (pageName: string) => unknown): void {
        AbstractPaginator.#currentPageResolver = resolver
    }

    static currentCursorResolver(resolver: (cursorName: string) => string | null): void {
        AbstractPaginator.#currentCursorResolver = resolver
    }

    static resolveCurrentPath(fallback = '/'): string {
        return AbstractPaginator.#currentPathResolver() || fallback
    }

    /** Laravel's rule: a page that is not an integer of at least 1 becomes `fallback`. */
    static resolveCurrentPage(pageName = 'page', fallback = 1): number {
        const page = Number(AbstractPaginator.#currentPageResolver(pageName))

        return Number.isInteger(page) && page >= 1 ? page : fallback
    }

    static resolveCursor(cursorName = 'cursor'): string | null {
        return AbstractPaginator.#currentCursorResolver(cursorName)
    }

    /** The URL of a page or cursor, with the appended query string and fragment. */
    protected buildUrl(parameters: Record<string, string | number>): string {
        const search = new URLSearchParams()

        for (const [key, value] of Object.entries({ ...this.query, ...parameters })) {
            search.set(key, String(value))
        }

        return `${this.path}${this.path.includes('?') ? '&' : '?'}${search.toString()}${this.fragmentValue ? `#${this.fragmentValue}` : ''}`
    }

    /** Adds query string values to every URL. */
    appends(key: string | Record<string, string | number>, value?: string | number): this {
        Object.assign(this.query, typeof key === 'string' ? { [key]: value ?? '' } : key)

        return this
    }

    fragment(fragment: string | null): this {
        this.fragmentValue = fragment

        return this
    }

    withPath(path: string): this {
        this.path = path

        return this
    }

    setPath(path: string): this {
        return this.withPath(path)
    }

    getPageName(): string {
        return this.pageName
    }

    getPath(): string {
        return this.path
    }

    /** Laravel's `getCollection`: the page's items as the query returned them (`Models` for a model query). */
    getCollection(): T[] {
        return this.list
    }

    items(): T[] {
        return [...this.list]
    }

    count(): number {
        return this.list.length
    }

    isEmpty(): boolean {
        return this.list.length === 0
    }

    isNotEmpty(): boolean {
        return this.list.length > 0
    }

    /** Replaces each item, like Laravel's `through`. */
    through<U>(callback: (item: T, index: number) => U): this {
        ;(this as unknown as { list: U[] }).list = this.list.map(callback)

        return this
    }

    [Symbol.iterator](): Iterator<T> {
        return this.list[Symbol.iterator]()
    }

    abstract toArray(): Record<string, unknown>

    toJSON(): Record<string, unknown> {
        return this.toArray()
    }
}
