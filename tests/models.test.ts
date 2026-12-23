import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { Attribute, attribute, Collection, DB, Model, ModelNotFoundException, Models, type Connection } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"
import { fakeDriver } from "./fakeDriver.ts"

// Remote test servers answer in about 300 ms per query.
setDefaultTimeout(60_000)

DB.addConnection(fakeDriver('pgsql', []), 'models-offline')

class Post extends Model {
    static override connection = 'models-offline'
    static override hidden = ['secret']
    static override timestamps = false

    declare id: number
    declare title: string
    declare secret: string | null

    declare shout: string

    @attribute('shout') protected shoutAttribute() {
        return Attribute.get(() => String(this.title).toUpperCase())
    }
}

class Other extends Model {
    static override connection = 'models-offline'
    declare id: number
}

const post = (id: number, title = `Post ${id}`): Post => new Post().newFromBuilder({ id, title, secret: 'x' })
/** Whether j-kompact builds new arrays with the constructor of `this` (0.14.0), not a plain KArray (0.13.0). */
const keepsClass = Collection.from([1]).clone() instanceof Collection
const keys = (models: Iterable<Model>): unknown[] => [...models].map(model => model.getKey())

describe('Models', () => {
    const list = (): Models<Post> => Models.fromModels([post(1), post(2), post(3)])

    test('is a KArray of models, and an array', () => {
        const models = list()

        expect(models).toBeInstanceOf(Models)
        expect(models).toBeInstanceOf(Collection)
        expect(models).toBeInstanceOf(KArray)
        expect(Array.isArray(models)).toBe(true)
        expect(models.length).toBe(3)
        expect(new Post().newCollection([post(1)])).toBeInstanceOf(Models)
    })

    test('find: a callback behaves as Array.prototype.find', () => {
        const models = list()

        expect(models.find(model => model.id === 2)).toBe(models[1]!)
        expect(models.find(model => model.id === 9)).toBeUndefined()
        expect(models.find(function (this: { id: number }, model) { return model.id === this.id }, { id: 3 })).toBe(models[2]!)
    })

    test('find: a key, a model, or an array of keys', () => {
        const models = list()

        expect(models.find(2)).toBe(models[1]!)
        expect(models.find('3')).toBe(models[2]!)
        expect(models.find(post(1))).toBe(models[0]!)
        expect(models.find(9)).toBeNull()
        expect(models.find(9, 'none')).toBe('none')

        const found = models.find([3, 1, 9])
        expect(found).toBeInstanceOf(Models)
        expect(keys(found)).toEqual([1, 3])
        expect(keys(models.find([post(2)]))).toEqual([2])
        expect(models.find([])).toBeInstanceOf(Models)
        expect(models.find([]).length).toBe(0)
    })

    test('findOrFail', () => {
        const models = list()

        expect(models.findOrFail(2)).toBe(models[1]!)
        expect(keys(models.findOrFail([1, 2]))).toEqual([1, 2])
        expect(keys(models.findOrFail([1, 1]))).toEqual([1])

        const error = (() => { try { models.findOrFail([1, 8, 9]) } catch (caught) { return caught as ModelNotFoundException } })()
        expect(error).toBeInstanceOf(ModelNotFoundException)
        expect(error!.model).toBe('Post')
        expect(error!.ids).toEqual([8, 9])
        expect(() => models.findOrFail(7)).toThrow('No query results for model [Post] 7')
        expect(() => new Models().findOrFail(1)).toThrow(ModelNotFoundException)
    })

    test('modelKeys and getDictionary', () => {
        const models = list()
        const dictionary = models.getDictionary()

        expect(models.modelKeys()).toEqual([1, 2, 3])
        expect(dictionary).toBeInstanceOf(KObject)
        expect(dictionary.get('2')).toBe(models[1]!)
        expect(Object.keys(dictionary.toJSON())).toEqual(['1', '2', '3'])
        expect(Object.keys(models.getDictionary([post(7)]).toJSON())).toEqual(['7'])
    })

    test('toQuery: where key in, same model', () => {
        const query = list().toQuery()

        expect(query.getModel()).toBeInstanceOf(Post)
        expect(query.toSql()).toContain('"posts"."id" in (?, ?, ?)')
        expect(query.getBindings()).toEqual([1, 2, 3])
        expect(() => new Models().toQuery()).toThrow('empty collection')
        expect(() => Models.fromModels<Model>([post(1), new Other().newFromBuilder({ id: 2 })]).toQuery()).toThrow('mixed types')
    })

    test('visibility and appends apply to every model and return this', () => {
        const models = list()

        expect(models.makeVisible('secret')).toBe(models)
        expect(models.every(model => 'secret' in model.toArray())).toBe(true)
        expect(models.makeHidden('title').every(model => !('title' in model.toArray()))).toBe(true)
        expect(models.setHidden([]).setVisible(['id']).toArray()).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }])
        expect(models.mergeVisible(['title']).toArray()[0]).toEqual({ id: 1, title: 'Post 1' })
        expect(models.setVisible([]).mergeHidden(['title', 'secret']).toArray()[0]).toEqual({ id: 1 })
        expect(models.setHidden([]).setAppends(['shout']).toArray()[0]!.shout).toBe('POST 1')
        expect(models.withoutAppends().toArray()[0]).not.toHaveProperty('shout')
        expect(models.append('shout').toArray()[1]!.shout).toBe('POST 2')
    })

    test('toArray and toJSON', () => {
        const models = Models.fromModels([post(1)]).makeHidden('secret')

        expect(models.toArray()).toEqual([{ id: 1, title: 'Post 1' }])
        expect(models.toJSON()).toEqual([{ id: 1, title: 'Post 1' }])
        expect(JSON.stringify(models)).toBe('[{"id":1,"title":"Post 1"}]')
        expect(Array.isArray(models.toArray())).toBe(true)
        expect(models.toArray()).not.toBeInstanceOf(Models)
    })

    test('contains and doesntContain', () => {
        const models = list()

        expect(models.contains(2)).toBe(true)
        expect(models.contains('2')).toBe(true)
        expect(models.contains(9)).toBe(false)
        expect(models.contains(post(3))).toBe(true)
        expect(models.contains(post(9))).toBe(false)
        expect(models.contains(model => model.title === 'Post 1')).toBe(true)
        expect(models.contains('title', 'Post 2')).toBe(true)
        expect(models.contains('id', '>', 2)).toBe(true)
        expect(models.contains('id', '>', 3)).toBe(false)
        expect(() => models.contains('id', 'nope', 1)).toThrow('Unsupported operator')
        expect(models.doesntContain(9)).toBe(true)
        expect(models.doesntContain(1)).toBe(false)
        expect(models.doesntContain(post(2))).toBe(false)
        expect(models.doesntContain(model => model.id > 5)).toBe(true)
        expect(models.doesntContain('title', '!=', 'Post 1')).toBe(false)
        expect(models.doesntContain('title', '=', 'Nope')).toBe(true)
    })

    test('diff and intersect compare by primary key', () => {
        const models = list()
        const others = [post(2, 'changed'), post(7)]

        expect(keys(models.diff(others))).toEqual([1, 3])
        expect(keys(models.intersect(others))).toEqual([2])
        expect(models.diff(others)).toBeInstanceOf(Models)
        expect(keys(models.diff([]))).toEqual([1, 2, 3])
        expect(models.intersect([]).length).toBe(0)
    })

    test('only: by keys, one per key', () => {
        const models = Models.fromModels([post(1), post(2), post(2, 'again')])

        expect(keys(models.only([2, 1]))).toEqual([1, 2])
        expect(models.only(2)[0]!.title).toBe('again')
        expect(models.only([2]).length).toBe(1)
        expect(models.only().length).toBe(3)
        expect(models.only(null).length).toBe(3)
        expect(models.only([9]).length).toBe(0)
        expect(models.only([1])).toBeInstanceOf(Models)
    })

    test('merge: by key, later wins, insertion order kept', () => {
        const models = Models.fromModels([post(3), post(1)])
        const merged = models.merge([post(1, 'new'), post(2)])

        expect(merged).toBeInstanceOf(Models)
        expect(keys(merged)).toEqual([3, 1, 2])
        expect(merged[1]!.title).toBe('new')
        expect(keys(models)).toEqual([3, 1])
    })

    test('filter and includes are not overridden; filter keeps Models', () => {
        expect(Models.prototype.hasOwnProperty('filter')).toBe(false)
        expect(Models.prototype.hasOwnProperty('includes')).toBe(false)
        expect(list().filter(model => model.id > 1)).toBeInstanceOf(Models)
        expect(list().where('id', '>', 1)).toBeInstanceOf(Models)
        expect(keys(list().where('id', '>', 1))).toEqual([2, 3])
    })

    test('unique: one model per primary key (Eloquent), or Collection.unique with a key', () => {
        const models = Models.fromModels([post(1, 'a'), post(2, 'b'), post(1, 'c'), post(3, 'b')])
        const unique = models.unique()

        expect(unique).toBeInstanceOf(Models)
        expect(keys(unique)).toEqual([1, 2, 3])
        // Like a PHP array key: the first position, the last model with that key.
        expect(unique[0]!.title).toBe('c')
        expect(models.length).toBe(4)
        expect(keys(models.unique('title'))).toEqual([1, 2, 1])
        expect(models.unique(model => model.title)).toBeInstanceOf(Models)
    })

    test('except: the models without these primary keys (Eloquent)', () => {
        const models = list()

        expect(keys(models.except([2]))).toEqual([1, 3])
        expect(keys(models.except(1, 3))).toEqual([2])
        expect(keys(models.except([post(1)]))).toEqual([2, 3])
        expect(keys(models.except(['2']))).toEqual([1, 3])
        expect(keys(models.except(null))).toEqual([1, 2, 3])
        expect(models.except([2])).toBeInstanceOf(Models)
        expect(keys(Models.fromModels([post(1), post(1), post(2)]).except([2]))).toEqual([1])
    })

    test('map stays Models only when every result is a model (Eloquent toBase)', () => {
        const models = list()
        const same = models.map(model => model)
        const titles = models.map(model => model.title)

        expect(same).toBeInstanceOf(Models)
        expect(titles).toBeInstanceOf(Collection)
        expect(titles).not.toBeInstanceOf(Models)
        expect([...titles]).toEqual(['Post 1', 'Post 2', 'Post 3'])
        expect(Models.fromModels<Post>([]).map(model => model.title)).toBeInstanceOf(Models)
        expect(models.map((model, index) => index ? model.title : model)).not.toBeInstanceOf(Models)
    })

    test('flatMap and pluck return a base Collection', () => {
        const models = list()
        const base = (value: unknown) => value instanceof Collection && !(value instanceof Models)

        expect(base(models.flatMap(model => [model.id, model.id]))).toBe(true)
        expect([...models.flatMap(model => [model.id, model.id])]).toEqual([1, 1, 2, 2, 3, 3])
        expect(base(models.pluck('title'))).toBe(true)
        expect([...models.pluck('title')]).toEqual(['Post 1', 'Post 2', 'Post 3'])
        expect(models.pluck('title', 'id').toJSON()).toEqual({ 1: 'Post 1', 2: 'Post 2', 3: 'Post 3' })
        expect([...models.indexes()]).toEqual([0, 1, 2])
        expect(keys(models.pad(4, post(9)))).toEqual([1, 2, 3, 9])
    })

    // j-kompact 0.14.0 builds these results with the constructor of `this`; 0.13.0 always gives a plain KArray.
    test.skipIf(!keepsClass)('indexes, zip, collapse, flatten and pad give a base Collection (j-kompact 0.14.0)', () => {
        const models = list()
        const base = (value: unknown) => value instanceof Collection && !(value instanceof Models)

        expect(base(models.indexes())).toBe(true)
        expect([...models.indexes()]).toEqual([0, 1, 2])
        expect(base(models.zip([4, 5, 6]))).toBe(true)
        expect(base(models.collapse())).toBe(true)
        expect(base(models.flatten())).toBe(true)
        expect(base(models.pad(4, post(9)))).toBe(true)
    })

    test('a query in plain mode returns plain arrays', async () => {
        const driver = fakeDriver('sqlite', [{ id: 1, title: 'a' }])
        DB.addConnection(driver, 'models-plain', { returnPlainObject: true })

        class Plain extends Model {
            static override connection = 'models-plain'
            static override table = 'plains'
        }

        const all = await Plain.all()
        expect(Array.isArray(all)).toBe(true)
        expect(all).not.toBeInstanceOf(KArray)
        expect(all[0]).toBeInstanceOf(Plain)
        expect(Plain.hydrate([{ id: 1 }])).not.toBeInstanceOf(KArray)
        expect(await Plain.query().find([1])).not.toBeInstanceOf(KArray)
        expect(await Plain.query().options({ returnPlainObject: false }).get()).toBeInstanceOf(Models)
    })
})

const databases = [
    ['sqlite', 'sqlite://:memory:'],
    ['mariadb', process.env.FLUENT_TEST_MARIADB_URL],
    ['mysql', process.env.FLUENT_TEST_MYSQL_URL],
    ['pgsql', process.env.FLUENT_TEST_POSTGRES_URL],
] as const

const ids = { sqlite: 'integer primary key autoincrement', mariadb: 'integer auto_increment primary key', mysql: 'integer auto_increment primary key', pgsql: 'serial primary key' }

for (const [name, url] of databases) {
    describe.skipIf(!url)(`Models on ${name}`, () => {
        const table = `fluent_models_${crypto.randomUUID().slice(0, 8)}`
        const connectionName = `models-${name}`
        let db: Connection

        class Row extends Model {
            static override table = table
            static override connection = connectionName
            static override timestamps = false
            static override guarded: string[] = []

            declare id: number
            declare name: string
        }

        beforeAll(async () => {
            db = DB.addConnection(new BunDriver(url!), connectionName)
            await db.statement(`create table ${table} (id ${ids[name]}, name varchar(50) not null)`)
            await db.statement(`insert into ${table} (name) values ('Ana'), ('Budi'), ('Cici'), ('Dewi')`)
        })

        afterAll(async () => {
            await db.statement(`drop table ${table}`)
        })

        test('queries return Models', async () => {
            const all = await Row.orderBy('id').get()

            expect(all).toBeInstanceOf(Models)
            expect(all.length).toBe(4)
            expect(await Row.all()).toBeInstanceOf(Models)
            expect(await Row.find([1, 2])).toBeInstanceOf(Models)
            expect(await Row.query().findMany([1, 2])).toBeInstanceOf(Models)
            expect(await Row.query().findMany([])).toBeInstanceOf(Models)
            expect(await Row.findOrFail([1, 2])).toBeInstanceOf(Models)
            expect(Row.hydrate([{ id: 9, name: 'x' }])).toBeInstanceOf(Models)
            expect(await Row.query().fromQuery(`select * from ${table} where id < ?`, [3])).toBeInstanceOf(Models)
            expect(await Row.where('id', '<', 3).pluck('name')).not.toBeInstanceOf(Models)
            expect((await Row.query().simplePaginate(2)).items()[0]).toBeInstanceOf(Row)
            expect((await Row.query().paginate(2)).getCollection()).toBeInstanceOf(Models)

            const seen: unknown[] = []
            await Row.orderBy('id').chunk(3, models => { seen.push(models) })
            expect(seen.every(chunk => chunk instanceof Models)).toBe(true)
        })

        test('find, fresh and toQuery round trip', async () => {
            const all = await Row.orderBy('id').get()

            expect(all.find(2)!.name).toBe('Budi')
            expect(all.find(model => model.name === 'Cici')!.id).toBe(3)
            expect(all.findOrFail([1, 4]).length).toBe(2)

            await db.statement(`update ${table} set name = 'Ana2' where id = 1`)
            await db.statement(`delete from ${table} where id = 4`)

            const fresh = await all.fresh()
            expect(fresh).toBeInstanceOf(Models)
            expect(fresh.modelKeys()).toEqual([1, 2, 3])
            expect(fresh[0]!.name).toBe('Ana2')
            expect(fresh[0]).not.toBe(all[0])
            expect(all[0]!.name).toBe('Ana')
            expect((await new Models().fresh()).length).toBe(0)

            const again = await all.only([1, 2]).toQuery().orderBy('id').get()
            expect(again.modelKeys()).toEqual([1, 2])
            expect(again).toBeInstanceOf(Models)
            expect(again.diff(all.only([1])).modelKeys()).toEqual([2])
            expect(all.merge(again).length).toBe(4)

            await db.statement(`insert into ${table} (id, name) values (4, 'Dewi')`)
        })
    })
}
