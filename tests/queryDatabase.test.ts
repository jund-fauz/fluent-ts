import { KObject } from "@jund-fauz/j-kompact"
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { Cursor, DB, MultipleRecordsFoundException, RecordNotFoundException, RecordsNotFoundException, type Connection, type Row } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

// Remote test servers answer in about 300 ms per query.
setDefaultTimeout(60_000)

const databases = [
    ['sqlite', 'sqlite://:memory:'],
    ['mariadb', process.env.FLUENT_TEST_MARIADB_URL],
    ['mysql', process.env.FLUENT_TEST_MYSQL_URL],
    ['pgsql', process.env.FLUENT_TEST_POSTGRES_URL],
] as const

const ddl = {
    sqlite: { id: 'integer primary key autoincrement', json: 'text', time: 'text' },
    mariadb: { id: 'integer auto_increment primary key', json: 'json', time: 'datetime' },
    mysql: { id: 'integer auto_increment primary key', json: 'json', time: 'datetime' },
    pgsql: { id: 'serial primary key', json: 'jsonb', time: 'timestamp' },
}

const ids = (rows: Row[]) => rows.map(row => Number(row.id))

for (const [name, url] of databases) {
    describe.skipIf(!url)(`query builder on ${name}`, () => {
        const suffix = crypto.randomUUID().slice(0, 8)
        const users = `fluent_qb_users_${suffix}`
        const posts = `fluent_qb_posts_${suffix}`
        const types = ddl[name]
        let db: Connection

        const seed = [
            { name: 'Ana', email: 'ana@x.test', votes: 5, team: 'red', meta: JSON.stringify({ lang: 'id', tags: ['php', 'js'] }), created_at: '2026-01-15 08:00:00' },
            { name: 'budi', email: 'budi@x.test', votes: 10, team: 'red', meta: JSON.stringify({ lang: 'en', tags: ['go'] }), created_at: '2026-03-02 09:30:00' },
            { name: 'Cici', email: 'cici@x.test', votes: 0, team: 'blue', meta: JSON.stringify({ lang: 'id', tags: [] }), created_at: '2026-03-20 10:00:00' },
            { name: 'Dodi', email: 'dodi@x.test', votes: 7, team: 'blue', meta: null, created_at: '2025-12-31 23:00:00' },
        ]

        beforeAll(async () => {
            db = DB.addConnection(new BunDriver(url!), `qb-${name}`)

            await db.statement(`create table ${users} (id ${types.id}, name varchar(50) not null, email varchar(100) not null unique, votes integer not null default 0, team varchar(20), meta ${types.json}, created_at ${types.time})`)
            await db.statement(`create table ${posts} (id ${types.id}, user_id integer not null, title varchar(100) not null)`)
            await db.table(users).insert(seed)

            const [ana, budi] = await db.table(users).orderBy('id').limit(2).pluck('id')
            await db.table(posts).insert([
                { user_id: ana, title: 'Belajar PHP' },
                { user_id: ana, title: 'Belajar TypeScript' },
                { user_id: budi, title: 'Go cepat' },
            ])
        })

        afterAll(async () => {
            await db?.statement(`drop table if exists ${posts}`)
            await db?.statement(`drop table if exists ${users}`)
            await DB.purge(`qb-${name}`)
        })

        const t = () => db.table(users)

        test('insertGetId returns the new id', async () => {
            const id = await t().insertGetId({ name: 'Eko', email: 'eko@x.test', votes: 1 })

            expect(typeof id).toBe('number')
            expect((await t().find(id))?.name).toBe('Eko')
            expect(await t().delete(id)).toBe(1)
        })

        test('insertOrIgnore skips duplicates', async () => {
            expect(await t().insertOrIgnore({ name: 'Ana 2', email: 'ana@x.test' })).toBe(0)
            expect(await t().insertOrIgnore([{ name: 'Fajar', email: 'fajar@x.test' }])).toBe(1)
            await t().where('email', 'fajar@x.test').delete()
        })

        test('upsert inserts and updates by a unique column', async () => {
            await t().upsert([
                { name: 'Ana Baru', email: 'ana@x.test', votes: 5 },
                { name: 'Gita', email: 'gita@x.test', votes: 3 },
            ], 'email', ['name'])

            expect(await t().where('email', 'ana@x.test').value('name')).toBe('Ana Baru')
            expect(await t().where('email', 'gita@x.test').value('votes')).toBe(3)

            await t().where('email', 'ana@x.test').update({ name: 'Ana' })
            await t().where('email', 'gita@x.test').delete()
        })

        test('update, increment and decrement', async () => {
            expect(await t().where('name', 'Cici').increment('votes', 3, { team: 'green' })).toBe(1)
            expect(await t().where('name', 'Cici').first()).toMatchObject({ votes: 3, team: 'green' })
            await t().where('name', 'Cici').decrementEach({ votes: 3 }, { team: 'blue' })
            expect(await t().where('name', 'Cici').value('votes')).toBe(0)
        })

        test('updateOrInsert', async () => {
            expect(await t().updateOrInsert({ email: 'hana@x.test' }, { name: 'Hana' })).toBe(true)
            expect(await t().updateOrInsert({ email: 'hana@x.test' }, { name: 'Hana 2' })).toBe(true)
            expect(await t().where('email', 'hana@x.test').value('name')).toBe('Hana 2')
            await t().where('email', 'hana@x.test').delete()
        })

        test('where variants', async () => {
            // Sorted here: the database's own order of mixed-case names depends on its collation.
            const names = async (query: ReturnType<typeof t>) => ((await query.pluck('name')) as string[]).sort((a, b) => a.localeCompare(b))

            expect(await names(t().whereIn('votes', [5, 7]))).toEqual(['Ana', 'Dodi'])
            expect(await names(t().whereBetween('votes', [5, 10]).whereNot('team', 'red'))).toEqual(['Dodi'])
            expect(await names(t().where('team', 'blue').where(q => q.where('votes', 0).orWhere('votes', '>', 6)))).toEqual(['Cici', 'Dodi'])
            expect(await names(t().whereNull('meta'))).toEqual(['Dodi'])
            expect(await names(t().whereColumn('name', '!=', 'team').whereAny(['name', 'team'], 'like', 'b%'))).toEqual(['budi', 'Cici', 'Dodi'])
            expect(await names(t().whereExists(q => q.fromTable(posts).whereColumn(`${posts}.user_id`, `${users}.id`)))).toEqual(['Ana', 'budi'])
            expect(await names(t().whereIn('id', q => q.fromTable(posts).select('user_id').where('title', 'like', 'Go%')))).toEqual(['budi'])
        })

        test('whereLike ignores case unless asked', async () => {
            expect(await t().whereLike('name', 'BUDI').count()).toBe(1)
            expect(await t().whereLike('name', 'BUDI', true).count()).toBe(0)
            expect(await t().whereLike('name', 'bu%', true).count()).toBe(1)
        })

        test('date wheres', async () => {
            expect(await t().whereYear('created_at', 2026).count()).toBe(3)
            expect(await t().whereMonth('created_at', 3).count()).toBe(2)
            expect(await t().whereDate('created_at', '2026-03-20').value('name')).toBe('Cici')
            expect(await t().whereDate('created_at', '<', new Date(Date.UTC(2026, 0, 1))).value('name')).toBe('Dodi')
        })

        test('JSON columns', async () => {
            expect(await t().where('meta->lang', 'en').value('name')).toBe('budi')

            if (name === 'sqlite') {
                return
            }

            expect(await t().whereJsonContains('meta->tags', 'php').value('name')).toBe('Ana')
            expect(await t().whereJsonLength('meta->tags', 0).value('name')).toBe('Cici')
        })

        test('joins, group by and having', async () => {
            const rows = await t()
                .join(posts, `${users}.id`, '=', `${posts}.user_id`)
                .select(`${users}.name`)
                .selectRaw('count(*) as total')
                .groupBy(`${users}.name`)
                .havingRaw('count(*) > ?', [1])
                .get()

            expect([...rows.map(row => [row.name, Number(row.total)])]).toEqual([['Ana', 2]])

            const left = await t().leftJoin(posts, join => join.on(`${users}.id`, `${posts}.user_id`).where(`${posts}.title`, 'like', 'Go%'))
                .whereNotNull(`${posts}.id`)
                .pluck(`${users}.name`)
            expect([...left]).toEqual(['budi'])
        })

        test('aggregates', async () => {
            expect(await t().count()).toBe(4)
            expect(Number(await t().max('votes'))).toBe(10)
            expect(Number(await t().sum('votes'))).toBe(22)
            expect(Number(await t().avg('votes'))).toBe(5.5)
            expect(await t().where('votes', '>', 100).sum('votes')).toBe(0)
            expect(await t().where('name', 'Ana').exists()).toBe(true)
            expect(await t().where('name', 'Zed').doesntExist()).toBe(true)
        })

        test('first, find, value, sole and failures', async () => {
            expect((await t().orderBy('id').first())?.name).toBe('Ana')
            expect(await t().where('name', 'Zed').first()).toBeNull()
            expect(await t().where('team', 'red').orderBy('votes', 'desc').value('name')).toBe('budi')
            expect((await t().where('name', 'Ana').sole()).email).toBe('ana@x.test')
            await expect(t().where('team', 'red').sole()).rejects.toBeInstanceOf(MultipleRecordsFoundException)
            await expect(t().where('name', 'Zed').sole()).rejects.toBeInstanceOf(RecordsNotFoundException)
            await expect(t().where('name', 'Zed').firstOrFail()).rejects.toBeInstanceOf(RecordNotFoundException)
            const votesByName = await t().orderBy('name').pluck('votes', 'name')
            expect(votesByName).toBeInstanceOf(KObject)
            expect((votesByName as KObject<unknown>).toJSON()).toEqual({ Ana: 5, Cici: 0, Dodi: 7, budi: 10 })
        })

        test('order, limit, offset and union', async () => {
            expect(ids(await t().orderBy('votes', 'desc').skip(1).take(2).get())).toEqual(ids(await t().orderBy('votes', 'desc').forPage(1, 3).get()).slice(1))

            const union = await t().select('name').where('team', 'red').union(t().select('name').where('votes', 0)).get()
            expect([...union.map(row => row.name)].sort()).toEqual(['Ana', 'Cici', 'budi'])

            const all = await t().select('team').where('team', 'red').unionAll(t().select('team').where('team', 'red')).get()
            expect(all).toHaveLength(4)
        })

        test('chunk, chunkById, each, lazy and cursor', async () => {
            const chunks: number[][] = []
            await t().orderBy('id').chunk(3, rows => { chunks.push(ids(rows)) })
            expect(chunks.map(chunk => chunk.length)).toEqual([3, 1])

            const byId: number[] = []
            await t().chunkById(2, rows => { byId.push(...ids(rows)) })
            expect(byId).toEqual(chunks.flat())

            let stopped = 0
            await t().orderBy('id').each(() => { stopped++; return stopped < 2 ? undefined : false })
            expect(stopped).toBe(2)

            const lazy: number[] = []
            for await (const row of t().orderBy('id').lazy(3)) lazy.push(Number(row.id))
            expect(lazy).toEqual(byId)

            const lazyById: number[] = []
            for await (const row of t().lazyByIdDesc(3)) lazyById.push(Number(row.id))
            expect(lazyById).toEqual([...byId].reverse())

            let count = 0
            for await (const _ of t().cursor()) count++
            expect(count).toBe(4)

            await expect(t().chunk(2, () => {})).rejects.toThrow('You must specify an orderBy clause')
        })

        test('paginate, simplePaginate and cursorPaginate', async () => {
            const page = await t().orderBy('id').paginate(3, ['*'], 'page', 2)
            expect(page.total()).toBe(4)
            expect(page.lastPage()).toBe(2)
            expect(page.items()).toHaveLength(1)
            expect(page.toArray()).toMatchObject({ current_page: 2, from: 4, to: 4, total: 4, next_page_url: null, prev_page_url: '/?page=1' })

            const grouped = await t().select('team').groupBy('team').paginate(1)
            expect(grouped.total()).toBe(2)

            const simple = await t().orderBy('id').simplePaginate(3)
            expect(simple.hasMorePages()).toBe(true)
            expect(simple.items()).toHaveLength(3)

            const first = await t().orderBy('team').orderBy('id').cursorPaginate(3)
            expect(first.items()).toHaveLength(3)
            const next = await t().orderBy('team').orderBy('id').cursorPaginate(3, ['*'], 'cursor', first.nextCursor())
            expect(next.items()).toHaveLength(1)
            expect(next.nextCursor()).toBeNull()
            const back = await t().orderBy('team').orderBy('id').cursorPaginate(3, ['*'], 'cursor', next.previousCursor()!.encode())
            expect(ids(back.items())).toEqual(ids(first.items()))
            expect(Cursor.fromEncoded(first.toArray().next_cursor as string)).not.toBeNull()
        })

        test('update and delete through a join', async () => {
            const query = () => t().join(posts, `${posts}.user_id`, '=', `${users}.id`).where(`${posts}.title`, 'Go cepat')

            expect(await query().update({ team: 'go' })).toBeGreaterThanOrEqual(1)
            expect(await t().where('name', 'budi').value('team')).toBe('go')
            await t().where('name', 'budi').update({ team: 'red' })

            const id = await t().insertGetId({ name: 'Ilham', email: 'ilham@x.test' })
            await db.table(posts).insert({ user_id: id, title: 'Hapus saya' })
            expect(await t().join(posts, `${posts}.user_id`, '=', `${users}.id`).where(`${posts}.title`, 'Hapus saya').delete()).toBe(1)
            await db.table(posts).where('title', 'Hapus saya').delete()
        })

        test.skipIf(name === 'sqlite')('locks inside a transaction', async () => {
            await db.transaction(async () => {
                expect((await t().where('name', 'Ana').lockForUpdate().first())?.name).toBe('Ana')
                // PostgreSQL refuses a lock with an aggregate (FOR SHARE ... count(*)), in Laravel too.
                expect(await t().sharedLock().get()).toHaveLength(4)
            })
        })

        test.skipIf(name !== 'pgsql')('lateral join and full text on PostgreSQL', async () => {
            const latest = await t()
                .joinLateral(q => q.fromTable(posts).select('title').whereColumn(`${posts}.user_id`, `${users}.id`).orderByDesc('id').limit(1), 'p')
                .orderBy('name')
                .pluck('title')
            expect([...latest]).toEqual(['Belajar TypeScript', 'Go cepat'])

            expect(await db.table(posts).whereFullText('title', 'belajar', { language: 'simple' }).count()).toBe(2)
        })

        test('truncate empties the table', async () => {
            await db.table(posts).truncate()
            expect(await db.table(posts).count()).toBe(0)
        })
    })
}
