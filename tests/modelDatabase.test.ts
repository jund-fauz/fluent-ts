import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { DB, MassAssignmentException, MissingAttributeException, Model, ModelNotFoundException, MultipleRecordsFoundException, type Connection } from "fluent-ts"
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
    sqlite: { id: 'integer primary key autoincrement', time: 'text' },
    mariadb: { id: 'integer auto_increment primary key', time: 'datetime' },
    mysql: { id: 'integer auto_increment primary key', time: 'datetime' },
    pgsql: { id: 'serial primary key', time: 'timestamp' },
}

const timestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/

/** MariaDB and PostgreSQL return datetime columns as `Date`, SQLite as text. */
const yearOf = (value: unknown): number => value instanceof Date ? value.getUTCFullYear() : Number(String(value).slice(0, 4))

for (const [name, url] of databases) {
    describe.skipIf(!url)(`models on ${name}`, () => {
        const suffix = crypto.randomUUID().slice(0, 8)
        const table = `fluent_members_${suffix}`
        const tagsTable = `fluent_tags_${suffix}`
        const connectionName = `model-${name}`
        const types = ddl[name]
        let db: Connection

        class Member extends Model {
            static override table = table
            static override connection = connectionName
            static override fillable = ['name', 'email', 'votes']

            declare id: number
            declare name: string
            declare email: string
            declare votes: number
            declare created_at: unknown
            declare updated_at: unknown
        }

        /** Every attribute guarded, like a model without `fillable`. */
        class Guarded extends Model {
            static override table = table
            static override connection = connectionName

            declare id: number
            declare name: string
        }

        /** A string key that does not increment, without timestamps. */
        class Tag extends Model {
            static override table = tagsTable
            static override connection = connectionName
            static override primaryKey = 'slug'
            static override keyType = 'string' as const
            static override incrementing = false
            static override timestamps = false
            static override guarded: string[] = []

            declare slug: string
            declare label: string
        }

        beforeAll(async () => {
            db = DB.addConnection(new BunDriver(url!), connectionName)

            await db.statement(`create table ${table} (id ${types.id}, name varchar(50) not null, email varchar(100) not null unique, votes integer not null default 0, created_at ${types.time} null, updated_at ${types.time} null)`)
            await db.statement(`create table ${tagsTable} (slug varchar(50) primary key, label varchar(50) not null)`)
        })

        afterAll(async () => {
            await db.statement(`drop table if exists ${table}`)
            await db.statement(`drop table if exists ${tagsTable}`)
            await DB.purge(connectionName)
        })

        test('create saves, reads the id back and sets timestamps', async () => {
            const ana = await Member.create({ name: 'Ana', email: 'ana@x.test', votes: 3 })

            expect(ana.exists).toBe(true)
            expect(ana.wasRecentlyCreated).toBe(true)
            expect(Number(ana.id)).toBeGreaterThan(0)
            expect(ana.created_at).toMatch(timestamp)
            expect(ana.updated_at).toBe(ana.created_at)
            expect(ana.isDirty()).toBe(false)

            const found = await Member.find(ana.id)

            expect(found).toBeInstanceOf(Member)
            expect(found!.name).toBe('Ana')
            expect(found!.exists).toBe(true)
            expect(found!.wasRecentlyCreated).toBe(false)
            expect(found!.is(ana)).toBe(true)
        })

        test('new + save, then update tracks dirty and changed attributes', async () => {
            const budi = new Member({ name: 'Budi', email: 'budi@x.test' })

            expect(budi.exists).toBe(false)
            expect(budi.isDirty('name')).toBe(true)
            expect(await budi.save()).toBe(true)

            budi.votes = 10
            expect(budi.isDirty('votes')).toBe(true)
            expect(budi.isDirty('name')).toBe(false)
            expect(budi.getDirty()).toEqual({ votes: 10 })
            await budi.save()

            expect(budi.isClean()).toBe(true)
            expect(budi.wasChanged('votes')).toBe(true)
            expect(budi.getChanges()).toMatchObject({ votes: 10 })
            // Like Laravel, only attributes that were loaded have a previous value.
            expect(budi.getPrevious()).not.toHaveProperty('votes')

            await budi.update({ votes: 11 })
            expect(budi.getPrevious()).toMatchObject({ votes: 10 })
            expect(Number((await Member.findOrFail(budi.id)).votes)).toBe(11)
            expect(await new Member().update({ votes: 1 })).toBe(false)
        })

        test('saving an unchanged model runs no query', async () => {
            const ana = await Member.where('email', 'ana@x.test').firstOrFail()
            const queries: string[] = []
            db.listen(query => queries.push(query.sql))

            expect(await ana.save()).toBe(true)
            expect(queries).toEqual([])
        })

        test('mass assignment follows fillable and guarded', async () => {
            expect(() => new Guarded({ name: 'x' })).toThrow(MassAssignmentException)
            expect(() => new Guarded({ name: 'x' })).toThrow('Add [name] to fillable property to allow mass assignment on [Guarded].')

            // Not fillable: silently discarded, unless strict.
            const member = new Member({ name: 'Cici', id: 99 })
            expect(member.getAttributes()).toEqual({ name: 'Cici' })

            Model.preventSilentlyDiscardingAttributes()
            try {
                expect(() => new Member({ name: 'Cici', id: 99 })).toThrow('Add fillable property [id] to allow mass assignment on [Member].')
            } finally {
                Model.preventSilentlyDiscardingAttributes(false)
            }

            // forceFill, forceCreate and unguarded skip the checks; unguarded is scoped to its callback.
            expect(new Guarded().forceFill({ name: 'x' }).name).toBe('x')
            const forced = await Member.forceCreate({ name: 'Cici', email: 'cici@x.test', votes: 2 })
            expect(forced.exists).toBe(true)

            const guarded = await Model.unguarded(async () => {
                await Bun.sleep(1)

                return new Guarded({ name: 'y' })
            })
            expect(guarded.name).toBe('y')
            expect(Model.isUnguarded()).toBe(false)
            expect(() => new Guarded({ name: 'x' })).toThrow(MassAssignmentException)
        })

        test('find, findMany, findOrFail and friends', async () => {
            const ids = (await Member.orderBy('id').pluck('id')).map(Number)

            expect((await Member.find(ids)).map(model => Number(model.id))).toEqual(ids)
            expect([...await Member.findMany([])]).toEqual([])
            expect(await Member.find(999_999)).toBeNull()

            const missing = await Member.findOrFail(999_999).catch(error => error)
            expect(missing).toBeInstanceOf(ModelNotFoundException)
            expect(missing.message).toBe('No query results for model [Member] 999999')

            const partial = await Member.findOrFail([ids[0], 999_998]).catch(error => error)
            expect(partial.ids).toEqual([999_998])

            expect(await Member.findOr(999_999, () => 'none')).toBe('none')
            expect((await Member.findOrNew(999_999)).exists).toBe(false)
            expect((await Member.firstWhere('name', 'Ana'))!.email).toBe('ana@x.test')
            expect(await Member.where('name', 'Nobody').firstOr(() => 'none')).toBe('none')
            await expect(Member.where('name', 'Nobody').firstOrFail()).rejects.toThrow('No query results for model [Member].')
            await expect(Member.where('name', 'Nobody').sole()).rejects.toBeInstanceOf(ModelNotFoundException)
            await expect(Member.query().sole()).rejects.toBeInstanceOf(MultipleRecordsFoundException)
            expect(await Member.where('name', 'Ana').value('email')).toBe('ana@x.test')
        })

        test('firstOrNew, firstOrCreate, createOrFirst and updateOrCreate', async () => {
            const fresh = await Member.firstOrNew({ email: 'dodi@x.test' }, { name: 'Dodi' })
            expect(fresh.exists).toBe(false)
            expect(fresh.name).toBe('Dodi')

            const created = await Member.firstOrCreate({ email: 'dodi@x.test' }, { name: 'Dodi' })
            expect(created.wasRecentlyCreated).toBe(true)

            const again = await Member.firstOrCreate({ email: 'dodi@x.test' }, { name: 'Other' })
            expect(again.wasRecentlyCreated).toBe(false)
            expect(again.name).toBe('Dodi')

            // The unique email refuses the insert, so the existing row is returned; in a transaction
            // the failed insert must not abort it.
            await db.transaction(async () => {
                const existing = await Member.createOrFirst({ email: 'dodi@x.test' }, { name: 'Other' })
                expect(Number(existing.id)).toBe(Number(created.id))
                expect(await Member.where('email', 'dodi@x.test').count()).toBe(1)
            })

            const updated = await Member.updateOrCreate({ email: 'dodi@x.test' }, { votes: 7 })
            expect(Number(updated.votes)).toBe(7)
            expect(Number((await Member.findOrFail(created.id)).votes)).toBe(7)

            const inserted = await Member.updateOrCreate({ email: 'eka@x.test' }, { name: 'Eka', votes: 1 })
            expect(inserted.wasRecentlyCreated).toBe(true)
        })

        test('query methods are forwarded and return models', async () => {
            const page = await Member.where('votes', '>=', 0).orderBy('id').paginate(2)
            expect(page.items().every(item => item instanceof Member)).toBe(true)
            expect(page.total()).toBe(await Member.count())

            expect((await Member.query().simplePaginate()).perPage()).toBe(15)

            const chunks: string[][] = []
            await Member.query().orderBy('id').chunk(2, models => {
                chunks.push(models.map(model => model.name))
            })
            expect(chunks.flat()).toEqual((await Member.orderBy('id').get()).map(model => model.name))

            for await (const member of Member.lazyById(2)) {
                expect(member).toBeInstanceOf(Member)
            }

            const nested = await Member.where(query => query.where('name', 'Ana').orWhere('name', 'Budi')).orderBy('name').get()
            expect([...nested.map(model => model.name)]).toEqual(['Ana', 'Budi'])

            const latest = Member.latest().toSql()
            expect(latest).toContain('order by')
            expect(latest).toContain('created_at')
        })

        test('builder update and increment set updated_at', async () => {
            await Member.query().update({ updated_at: '2000-01-01 00:00:00' })
            await Member.where('name', 'Ana').update({ votes: 4 })

            const ana = await Member.where('name', 'Ana').firstOrFail()
            expect(yearOf(ana.updated_at)).not.toBe(2000)

            await ana.increment('votes', 2)
            expect(Number(ana.votes)).toBe(6)
            expect(ana.isDirty('votes')).toBe(false)
            expect(Number((await ana.fresh())!.votes)).toBe(6)
        })

        test('withoutTimestamps and touch', async () => {
            const ana = await Member.where('name', 'Ana').firstOrFail()
            await Member.query().update({ updated_at: '2000-01-01 00:00:00' })
            await ana.refresh()

            await Member.withoutTimestamps(() => ana.update({ votes: 1 }))
            expect(yearOf((await ana.fresh())!.updated_at)).toBe(2000)

            await ana.touch()
            expect(yearOf((await ana.fresh())!.updated_at)).not.toBe(2000)
        })

        test('refresh, fresh, replicate, is', async () => {
            const ana = await Member.where('name', 'Ana').firstOrFail()
            await Member.whereKey(ana.id).update({ votes: 42 })

            expect(Number((await ana.fresh())!.votes)).toBe(42)
            expect(Number(ana.votes)).not.toBe(42)
            await ana.refresh()
            expect(Number(ana.votes)).toBe(42)

            const copy = ana.replicate()
            expect(copy.exists).toBe(false)
            expect(copy.getKey()).toBeNull()
            expect(copy.created_at).toBeNull()
            expect(copy.name).toBe('Ana')
            expect(copy.isNot(ana)).toBe(true)
        })

        test('delete and destroy', async () => {
            const temp = await Member.create({ name: 'Temp', email: 'temp@x.test' })

            expect(await temp.delete()).toBe(true)
            expect(temp.exists).toBe(false)
            expect(await temp.delete()).toBeNull()
            expect(await Member.find(temp.id)).toBeNull()

            const a = await Member.create({ name: 'A', email: 'a@x.test' })
            const b = await Member.create({ name: 'B', email: 'b@x.test' })
            expect(await Member.destroy(a.id, b.id, 999_999)).toBe(2)
            expect(await Member.destroy([])).toBe(0)
        })

        test('string keys without incrementing or timestamps', async () => {
            const tag = await Tag.create({ slug: 'php', label: 'PHP' })

            expect(tag.slug).toBe('php')
            expect(tag.getAttributes()).toEqual({ slug: 'php', label: 'PHP' })

            tag.label = 'PHP 8'
            await tag.save()
            expect((await Tag.findOrFail('php')).label).toBe('PHP 8')

            // Changing the key updates the row it was loaded from.
            tag.slug = 'php8'
            await tag.save()
            expect(await Tag.find('php')).toBeNull()
            expect((await Tag.find('php8'))!.label).toBe('PHP 8')
        })

        test('preventAccessingMissingAttributes', async () => {
            const partial = await Member.select('id').where('name', 'Ana').firstOrFail()
            expect(partial.name).toBeNull()

            Model.preventAccessingMissingAttributes()
            try {
                expect(() => partial.name).toThrow(MissingAttributeException)
                // A new model, and await on a model, never throw.
                expect(new Member().name).toBeNull()
                expect(await Promise.resolve(partial)).toBe(partial)
            } finally {
                Model.preventAccessingMissingAttributes(false)
            }
        })

        test('on() queries another connection and the model remembers it', async () => {
            const ana = await Member.on(connectionName).where('name', 'Ana').firstOrFail()

            expect(ana.getConnectionName()).toBe(connectionName)
            expect(JSON.parse(JSON.stringify(ana)).name).toBe('Ana')
        })
    })
}
