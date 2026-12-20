import { describe, expect, test } from "bun:test"
import { Connection, Cursor, LengthAwarePaginator, Paginator, type Dialect } from "fluent-ts"
import { fakeDriver } from "./fakeDriver.ts"

const connections = Object.fromEntries((['sqlite', 'mariadb', 'mysql', 'pgsql'] as const).map(d => [d, new Connection(fakeDriver(d), d)])) as Record<Dialect, Connection>
const sqlite = connections.sqlite
const maria = connections.mariadb
const pg = connections.pgsql

/** The SQL a write sends to the driver (PostgreSQL placeholders already numbered). */
async function sent(connection: Connection, run: (c: Connection) => Promise<unknown>): Promise<string[]> {
    const driver = connection.driver as ReturnType<typeof fakeDriver>
    driver.log.length = 0
    await run(connection)

    return [...driver.log]
}

describe('select', () => {
    test('columns, aliases, raw and subqueries', () => {
        const query = sqlite.table('users')
            .select('id', 'name as n')
            .addSelect({ posts: q => q.fromTable('posts').selectRaw('count(*)').whereColumn('posts.user_id', 'users.id') })
            .selectRaw('? as flag', [1])

        expect(query.toSql()).toBe('select "id", "name" as "n", (select count(*) from "posts" where "posts"."user_id" = "users"."id") as "posts", ? as flag from "users"')
        expect(query.getBindings()).toEqual([1])
    })

    test('distinct, and distinct on for PostgreSQL', () => {
        expect(sqlite.table('users').distinct().select('name').toSql()).toBe('select distinct "name" from "users"')
        expect(pg.table('users').distinct('team').select('team', 'name').toSql()).toBe('select distinct on ("team") "team", "name" from "users"')
    })

    test('from a subquery', () => {
        const query = sqlite.query().fromSub(q => q.fromTable('users').where('votes', '>', 5), 'u').where('u.id', 1)

        expect(query.toSql()).toBe('select * from (select * from "users" where "votes" > ?) as "u" where "u"."id" = ?')
        expect(query.getBindings()).toEqual([5, 1])
    })
})

describe('where', () => {
    test('an object and an array of conditions', () => {
        expect(sqlite.table('u').where({ a: 1, b: 2 }).toSql()).toBe('select * from "u" where ("a" = ? and "b" = ?)')
        expect(sqlite.table('u').where([['a', 1], ['b', '>', 2]]).getBindings()).toEqual([1, 2])
    })

    test('nested, or and not', () => {
        const query = sqlite.table('u').where('a', 1).where(q => q.where('b', 2).orWhere('c', '>', 3)).orWhere('d', 4).whereNot('e', 5).orWhereNot(q => q.where('f', 6))

        expect(query.toSql()).toBe('select * from "u" where "a" = ? and ("b" = ? or "c" > ?) or "d" = ? and not ("e" = ?) or not ("f" = ?)')
        expect(query.getBindings()).toEqual([1, 2, 3, 4, 5, 6])
    })

    test('in, not in, empty lists and subqueries', () => {
        expect(sqlite.table('u').whereIn('id', [1, 2]).whereNotIn('id', [3]).toSql()).toBe('select * from "u" where "id" in (?, ?) and "id" not in (?)')
        expect(sqlite.table('u').whereIn('id', []).orWhereNotIn('id', []).toSql()).toBe('select * from "u" where 0 = 1 or 1 = 1')

        const query = sqlite.table('u').whereIn('id', q => q.fromTable('p').select('user_id').where('x', 9))
        expect(query.toSql()).toBe('select * from "u" where "id" in (select "user_id" from "p" where "x" = ?)')
        expect(query.getBindings()).toEqual([9])
    })

    test('between, columns, exists, raw, null and a subquery value', () => {
        const query = sqlite.table('u')
            .whereBetween('votes', [1, 10])
            .orWhereNotBetween('votes', [20, 30])
            .whereBetweenColumns('n', ['lo', 'hi'])
            .whereColumn('a', '>', 'b')
            .whereColumn([['c', 'd'], ['e', '<', 'f']])
            .whereExists(q => q.fromTable('p').whereColumn('p.u', 'u.id'))
            .whereRaw('x = ? or y = ?', [7, 8])
            .whereNull(['g', 'h'])
            .where('id', '=', q => q.fromTable('p').selectRaw('max(u)'))

        expect(query.toSql()).toBe('select * from "u" where "votes" between ? and ? or "votes" not between ? and ? and "n" between "lo" and "hi" and "a" > "b" and ("c" = "d" and "e" < "f") and exists (select * from "p" where "p"."u" = "u"."id") and x = ? or y = ? and "g" is null and "h" is null and "id" = (select max(u) from "p")')
        expect(query.getBindings()).toEqual([1, 10, 20, 30, 7, 8])
    })

    test('a subquery as the column', () => {
        const query = sqlite.table('u').where(q => q.fromTable('p').selectRaw('count(*)'), '>', 2)

        expect(query.toSql()).toBe('select * from "u" where (select count(*) from "p") > ?')
        expect(query.getBindings()).toEqual([2])
    })

    test('any, all and none', () => {
        const query = sqlite.table('u').whereAny(['a', 'b'], 'like', 'x%').whereAll(['c', 'd'], 1).whereNone(['e', 'f'], '>', 2)

        expect(query.toSql()).toBe('select * from "u" where ("a" like ? or "b" like ?) and ("c" = ? and "d" = ?) and not ("e" > ? or "f" > ?)')
        expect(query.getBindings()).toEqual(['x%', 'x%', 1, 1, 2, 2])
    })

    test.each([
        ['sqlite', `select * from "u" where strftime('%Y-%m-%d', "at") = cast(? as text) and strftime('%m', "at") > cast(? as text)`],
        ['mariadb', 'select * from `u` where date(`at`) = ? and month(`at`) > ?'],
        ['pgsql', 'select * from "u" where "at"::date = ? and extract(month from "at") > ?'],
    ] as const)('dates on %s', (dialect, sql) => {
        const query = connections[dialect].table('u').whereDate('at', new Date(Date.UTC(2026, 11, 20, 8))).whereMonth('at', '>', 3)

        expect(query.toSql()).toBe(sql)
        expect(query.getBindings()).toEqual(['2026-12-20', '03'])
    })

    test.each([
        ['sqlite', 'select * from "u" where "n" like ? and "n" not glob ?', ['a%', '*b?[*]']],
        ['mariadb', 'select * from `u` where `n` like ? and `n` not like binary ?', ['a%', '%b_*']],
        ['pgsql', 'select * from "u" where "n"::text ilike ? and "n"::text not like ?', ['a%', '%b_*']],
    ] as const)('like on %s', (dialect, sql, bindings) => {
        const query = connections[dialect].table('u').whereLike('n', 'a%').whereNotLike('n', '%b_*', true)

        expect(query.toSql()).toBe(sql)
        expect(query.getBindings()).toEqual([...bindings])
    })

    test.each([
        ['sqlite', `select * from "u" where json_extract("meta", '$."lang"') = ? and json_extract("meta", '$."a"[0]') = ?`],
        ['mariadb', "select * from `u` where json_unquote(json_extract(`meta`, '$.\"lang\"')) = ? and json_unquote(json_extract(`meta`, '$.\"a\"[0]')) = ?"],
        ['pgsql', `select * from "u" where "meta"->>'lang' = ? and "meta"->'a'->>0 = ?`],
    ] as const)('JSON paths on %s', (dialect, sql) => {
        expect(connections[dialect].table('u').where('meta.lang', 'en').where('meta.a.0', 'x').toSql()).toBe(sql)
    })

    test("'.' tells table.column from a JSON path by the query's tables", () => {
        expect(sqlite.table('users').where('users.meta.lang', 'en').where('users.id', 1).toSql())
            .toBe(`select * from "users" where json_extract("users"."meta", '$."lang"') = ? and "users"."id" = ?`)
        expect(sqlite.table('users as u').join('posts as p', 'p.user_id', '=', 'u.id').where('p.meta.lang', 'en').orderBy('meta.rank').toSql())
            .toBe(`select * from "users" as "u" inner join "posts" as "p" on "p"."user_id" = "u"."id" where json_extract("p"."meta", '$."lang"') = ? order by json_extract("meta", '$."rank"') asc`)
        expect(sqlite.table('users').whereExists(q => q.fromTable('posts').whereColumn('posts.user_id', 'users.id').where('posts.meta.draft', true)).toSql())
            .toBe(`select * from "users" where exists (select * from "posts" where "posts"."user_id" = "users"."id" and json_extract("posts"."meta", '$."draft"') = ?)`)
        expect(sqlite.table('users').select('users.*', 'meta.lang as lang').toSql())
            .toBe(`select "users".*, json_extract("meta", '$."lang"') as "lang" from "users"`)
        expect(sqlite.table('main.users').where('main.users.id', 1).toSql()).toBe(`select * from "main"."users" where "main"."users"."id" = ?`)
    })

    test('updating a JSON path is refused', async () => {
        expect(sqlite.table('users').update({ 'meta.lang': 'en' })).rejects.toThrow('JSON path')
    })

    test('JSON contains and length', () => {
        expect(maria.table('u').whereJsonContains('meta.tags', 'php').whereJsonLength('meta.tags', '>', 1).toSql())
            .toBe("select * from `u` where json_contains(`meta`, ?, '$.\"tags\"') and json_length(`meta`, '$.\"tags\"') > ?")
        expect(pg.table('u').whereJsonDoesntContain('meta.tags', ['php']).whereJsonLength('meta.tags', 2).toSql())
            .toBe(`select * from "u" where not ("meta"->'tags')::jsonb @> ? and jsonb_array_length(("meta"->'tags')::jsonb) = ?`)
        expect(pg.table('u').whereJsonContains('meta.tags', ['php']).getBindings()).toEqual(['["php"]'])
        expect(() => sqlite.table('u').whereJsonContains('meta', 1).toSql()).toThrow('does not support JSON contains')
    })

    test('full text', () => {
        expect(maria.table('p').whereFullText(['title', 'body'], 'web', { mode: 'boolean' }).toSql())
            .toBe('select * from `p` where match (`title`, `body`) against (? in boolean mode)')
        expect(pg.table('p').whereFullText('body', 'web', { language: 'simple', mode: 'websearch' }).toSql())
            .toBe(`select * from "p" where (to_tsvector('simple', "body")) @@ websearch_to_tsquery('simple', ?)`)
        expect(() => sqlite.table('p').whereFullText('body', 'web').toSql()).toThrow('does not support fulltext')
    })
})

describe('joins', () => {
    test('inner, left with a closure, cross, and binding order', () => {
        const query = sqlite.table('users')
            .join('posts', 'users.id', '=', 'posts.user_id')
            .leftJoin('likes', join => join.on('likes.post_id', 'posts.id').orOn('likes.user_id', 'users.id').where('likes.kind', 'up'))
            .crossJoin('tags')
            .where('users.id', 1)

        expect(query.toSql()).toBe('select * from "users" inner join "posts" on "users"."id" = "posts"."user_id" left join "likes" on "likes"."post_id" = "posts"."id" or "likes"."user_id" = "users"."id" and "likes"."kind" = ? cross join "tags" where "users"."id" = ?')
        expect(query.getBindings()).toEqual(['up', 1])
    })

    test('a subquery join', () => {
        const query = sqlite.table('users').joinSub(q => q.fromTable('posts').where('draft', 0), 'p', 'p.user_id', '=', 'users.id').where('users.id', 2)

        expect(query.toSql()).toBe('select * from "users" inner join (select * from "posts" where "draft" = ?) as "p" on "p"."user_id" = "users"."id" where "users"."id" = ?')
        expect(query.getBindings()).toEqual([0, 2])
    })

    test('lateral joins only where supported', () => {
        const lateral = (c: Connection) => c.table('users').joinLateral(q => q.fromTable('posts').whereColumn('posts.user_id', 'users.id').limit(1), 'p').toSql()

        expect(lateral(pg)).toBe('select * from "users" inner join lateral (select * from "posts" where "posts"."user_id" = "users"."id" limit 1) as "p" on true')
        expect(lateral(connections.mysql)).toContain('inner join lateral')
        expect(() => lateral(maria)).toThrow('does not support lateral joins')
        expect(() => lateral(sqlite)).toThrow('does not support lateral joins')
    })
})

describe('group, order, limit, union, lock', () => {
    test('group by and having', () => {
        const query = sqlite.table('u').select('team').groupBy('team').having('total', '>', 5).orHavingRaw('count(*) > ?', [2]).havingBetween('avg', [1, 2])

        expect(query.toSql()).toBe('select "team" from "u" group by "team" having "total" > ? or count(*) > ? and "avg" between ? and ?')
        expect(query.getBindings()).toEqual([5, 2, 1, 2])
    })

    test('orders', () => {
        expect(sqlite.table('u').orderBy('a').orderByDesc('b').latest().oldest('d').toSql())
            .toBe('select * from "u" order by "a" asc, "b" desc, "created_at" desc, "d" asc')
        expect(sqlite.table('u').orderBy('a').reorder('b', 'desc').toSql()).toBe('select * from "u" order by "b" desc')
        expect(() => sqlite.table('u').orderBy('a', 'up')).toThrow('Order direction must be "asc" or "desc".')
    })

    test.each([['sqlite', 'RANDOM()'], ['mariadb', 'RAND()'], ['pgsql', 'RANDOM()']] as const)('random order on %s', (dialect, sql) => {
        expect(connections[dialect].table('u').inRandomOrder().toSql()).toEndWith(`order by ${sql}`)
    })

    test.each([
        ['sqlite', 'select * from "u" limit -1 offset 5'],
        ['mariadb', 'select * from `u` limit 18446744073709551615 offset 5'],
        ['pgsql', 'select * from "u" offset 5'],
    ] as const)('offset without a limit on %s', (dialect, sql) => {
        expect(connections[dialect].table('u').skip(5).toSql()).toBe(sql)
    })

    test('forPage', () => {
        expect(sqlite.table('u').forPage(3, 10).toSql()).toBe('select * from "u" limit 10 offset 20')
    })

    test.each([
        ['sqlite', 'select * from (select * from "a" where "x" = ?) union all select * from (select * from "b") order by "id" desc limit 5'],
        ['pgsql', '(select * from "a" where "x" = ?) union all (select * from "b") order by "id" desc limit 5'],
    ] as const)('union on %s', (dialect, sql) => {
        const query = connections[dialect].table('a').where('x', 1).unionAll(connections[dialect].table('b')).orderByDesc('id').limit(5)

        expect(query.toSql()).toBe(sql)
    })

    test.each([
        ['sqlite', '', ''],
        ['mariadb', ' for update', ' lock in share mode'],
        ['pgsql', ' for update', ' for share'],
    ] as const)('locks on %s', (dialect, update, shared) => {
        const base = connections[dialect].table('u').toSql()

        expect(connections[dialect].table('u').lockForUpdate().toSql()).toBe(base + update)
        expect(connections[dialect].table('u').sharedLock().toSql()).toBe(base + shared)
    })

    test('when, unless and tap', () => {
        const query = sqlite.table('u').when(0, q => q.where('a', 1), q => q.where('b', 2)).unless(false, (q, v) => q.where('c', v)).tap(q => q.limit(1))

        expect(query.toSql()).toBe('select * from "u" where "b" = ? and "c" = ? limit 1')
        expect(query.getBindings()).toEqual([2, false])
    })

    test('exists and aggregate SQL', async () => {
        expect(sqlite.table('u').where('a', 1).toSql()).toBe('select * from "u" where "a" = ?')
        expect(await sent(sqlite, c => c.table('u').where('a', 1).exists())).toEqual(['select exists(select * from "u" where "a" = ?) as "exists"'])
        expect(await sent(sqlite, c => c.table('u').distinct().count('team'))).toEqual(['select count(distinct "team") as aggregate from "u"'])
    })
})

describe('writes', () => {
    test('insert sorts columns and supports many rows', async () => {
        expect(await sent(sqlite, c => c.table('u').insert([{ b: 1, a: 2 }, { a: 3, b: 4 }]))).toEqual(['insert into "u" ("a", "b") values (?, ?), (?, ?)'])
        expect(await sent(maria, c => c.table('u').insert({}))).toEqual(['insert into `u` () values ()'])
    })

    test.each([
        ['sqlite', 'insert or ignore into "u" ("a") values (?)'],
        ['mariadb', 'insert ignore into `u` (`a`) values (?)'],
        ['pgsql', 'insert into "u" ("a") values ($1) on conflict do nothing'],
    ] as const)('insert or ignore on %s', async (dialect, sql) => {
        expect(await sent(connections[dialect], c => c.table('u').insertOrIgnore({ a: 1 }))).toEqual([sql])
    })

    test.each([
        ['sqlite', 'insert into "u" ("email", "name") values (?, ?) on conflict ("email") do update set "name" = "excluded"."name"'],
        ['mariadb', 'insert into `u` (`email`, `name`) values (?, ?) on duplicate key update `name` = values(`name`)'],
    ] as const)('upsert on %s', async (dialect, sql) => {
        expect(await sent(connections[dialect], c => c.table('u').upsert({ name: 'a', email: 'e' }, 'email', ['name']))).toEqual([sql])
    })

    test.each([
        ['sqlite', 'update "u" set "votes" = "votes" + 2, "name" = ? where "id" = ?'],
        ['mariadb', 'update `u` set `votes` = `votes` + 2, `name` = ? where `id` = ?'],
        ['pgsql', 'update "u" set "votes" = "votes" + 2, "name" = $1 where "id" = $2'],
    ] as const)('update and increment on %s', async (dialect, sql) => {
        expect(await sent(connections[dialect], c => c.table('u').where('id', 1).increment('votes', 2, { name: 'x' }))).toEqual([sql])
    })

    test.each([
        ['sqlite', 'update "u" set "name" = ? where "rowid" in (select "u"."rowid" from "u" inner join "p" on "p"."u" = "u"."id" where "p"."x" = ? limit 1)'],
        ['mariadb', 'update `u` inner join `p` on `p`.`u` = `u`.`id` set `name` = ? where `p`.`x` = ?'],
        ['pgsql', 'update "u" set "name" = $1 where "ctid" in (select "u"."ctid" from "u" inner join "p" on "p"."u" = "u"."id" where "p"."x" = $2 limit 1)'],
    ] as const)('update with a join on %s', async (dialect, sql) => {
        const query = (c: Connection) => c.table('u').join('p', 'p.u', '=', 'u.id').where('p.x', 1)

        expect(await sent(connections[dialect], c => (dialect === 'mariadb' ? query(c) : query(c).limit(1)).update({ name: 'n' }))).toEqual([sql])
    })

    test.each([
        ['sqlite', 'delete from "u" where "rowid" in (select "u"."rowid" from "u" inner join "p" on "p"."u" = "u"."id" where "p"."x" = ?)'],
        ['mariadb', 'delete `u` from `u` inner join `p` on `p`.`u` = `u`.`id` where `p`.`x` = ?'],
        ['pgsql', 'delete from "u" where "ctid" in (select "u"."ctid" from "u" inner join "p" on "p"."u" = "u"."id" where "p"."x" = $1)'],
    ] as const)('delete with a join on %s', async (dialect, sql) => {
        expect(await sent(connections[dialect], c => c.table('u').join('p', 'p.u', '=', 'u.id').where('p.x', 1).delete())).toEqual([sql])
    })

    test('delete by id and truncate', async () => {
        expect(await sent(sqlite, c => c.table('u').delete(5))).toEqual(['delete from "u" where "u"."id" = ?'])
        expect(await sent(maria, c => c.table('u').truncate())).toEqual(['truncate table `u`'])
        expect(await sent(pg, c => c.table('u').truncate())).toEqual(['truncate "u" restart identity cascade'])
        expect(await sent(sqlite, c => c.table('u').truncate())).toEqual(['delete from sqlite_sequence where name = ?', 'delete from "u"'])
    })

    test('increment rejects non-numbers', () => {
        expect(() => sqlite.table('u').increment('votes', Number.NaN)).toThrow("Non-numeric value passed as increment amount for column: 'votes'.")
    })
})

describe('paginators', () => {
    test('LengthAwarePaginator matches Laravel', () => {
        const paginator = new LengthAwarePaginator(['a', 'b'], 5, 2, 2, { path: '/users' })

        expect(paginator.toArray()).toEqual({
            current_page: 2,
            data: ['a', 'b'],
            first_page_url: '/users?page=1',
            from: 3,
            last_page: 3,
            last_page_url: '/users?page=3',
            links: [
                { url: '/users?page=1', label: '&laquo; Previous', active: false },
                { url: '/users?page=1', label: '1', active: false },
                { url: '/users?page=2', label: '2', active: true },
                { url: '/users?page=3', label: '3', active: false },
                { url: '/users?page=3', label: 'Next &raquo;', active: false },
            ],
            next_page_url: '/users?page=3',
            path: '/users',
            per_page: 2,
            prev_page_url: '/users?page=1',
            to: 4,
            total: 5,
        })
    })

    test('the page window has gaps on long lists', () => {
        const labels = new LengthAwarePaginator([], 500, 10, 25).linkCollection().map(link => link.label)

        expect(labels).toEqual(['&laquo; Previous', '1', '2', '...', '22', '23', '24', '25', '26', '27', '28', '...', '49', '50', 'Next &raquo;'])
    })

    test('Paginator knows only whether there is a next page', () => {
        const paginator = new Paginator([1, 2, 3], 2, 1).appends('sort', 'name')

        expect(paginator.items()).toEqual([1, 2])
        expect(paginator.nextPageUrl()).toBe('/?sort=name&page=2')
        expect(paginator.toArray().prev_page_url).toBeNull()
    })

    test('the current page comes from the resolver', () => {
        Paginator.currentPageResolver(() => '4')
        expect(Paginator.resolveCurrentPage()).toBe(4)
        Paginator.currentPageResolver(() => 'x')
        expect(Paginator.resolveCurrentPage()).toBe(1)
        Paginator.currentPageResolver(() => 1)
    })

    test('cursors encode like Laravel', () => {
        const cursor = new Cursor({ id: 3 }, true)

        expect(cursor.encode()).toBe(Buffer.from('{"id":3,"_pointsToNextItems":true}').toString('base64url'))
        expect(Cursor.fromEncoded(cursor.encode())?.parameter('id')).toBe(3)
        expect(Cursor.fromEncoded('not json')).toBeNull()
    })
})
