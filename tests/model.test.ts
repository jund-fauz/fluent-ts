import { describe, expect, test } from "bun:test"
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { Builder, Connection, DB, Model, ModelNotFoundException, QueryBuilder } from "fluent-ts"
import { fakeDriver } from "./fakeDriver.ts"

const driver = fakeDriver('pgsql', [{ id: 1, name: 'Ana' }])
DB.addConnection(driver, 'model-offline')

class Post extends Model {
    static override connection = 'model-offline'

    declare id: number
    declare title: string
}

class Country extends Model {
    static override connection = 'model-offline'
    static override table = 'countries'
    static override primaryKey = 'code'
    static override keyType = 'string' as const
    static override timestamps = false
    static override perPage = 50

    declare code: string
}

describe('model builder', () => {
    test('conventions', () => {
        const post = new Post()

        expect(post.getTable()).toBe('posts')
        expect(post.getKeyName()).toBe('id')
        expect(post.getQualifiedKeyName()).toBe('posts.id')
        expect(post.getForeignKey()).toBe('post_id')
        expect(post.getPerPage()).toBe(15)
        expect(new Country().getPerPage()).toBe(50)
        expect(post.getDateFormat()).toBe('Y-m-d H:i:s')
        expect(post.freshTimestampString()).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    })

    test('a model query is a query builder with the model', () => {
        const query = Post.query()

        expect(query).toBeInstanceOf(Builder)
        expect(query).toBeInstanceOf(QueryBuilder)
        expect(query.getModel()).toBeInstanceOf(Post)
        expect(Post.where('title', 'x').orderBy('id').limit(2).toSql()).toBe('select * from "posts" where "title" = ? order by "id" asc limit 2')
    })

    test('whereKey qualifies the key; string keys are compared as strings', () => {
        expect(Post.whereKey(1).toSql()).toBe('select * from "posts" where "posts"."id" = ?')
        expect(Post.whereKey([1, 2]).toSql()).toBe('select * from "posts" where "posts"."id" in (?, ?)')
        expect(Post.whereKeyNot(1).toSql()).toBe('select * from "posts" where "posts"."id" != ?')
        expect(Country.whereKey([1]).getBindings()).toEqual(['1'])
    })

    test('latest and oldest default to created_at', () => {
        expect(Post.latest().toSql()).toBe('select * from "posts" order by "created_at" desc')
        expect(Post.oldest('id').toSql()).toBe('select * from "posts" order by "id" asc')
    })

    test('a nested where gets a builder of the model', () => {
        let inner: unknown

        Post.where(query => {
            inner = query
            query.where('title', 'a').orWhere('title', 'b')
        })

        expect(inner).toBeInstanceOf(Builder)
        expect(Post.where(query => query.where('title', 'a').orWhere('title', 'b')).toSql())
            .toBe('select * from "posts" where ("title" = ? or "title" = ?)')
    })

    test('get returns models, toBase returns rows', async () => {
        const [model] = await Post.query().get()
        const [row] = await Post.query().toBase().get()

        expect(model).toBeInstanceOf(Post)
        expect(model!.exists).toBe(true)
        expect(row).not.toBeInstanceOf(Post)
        expect(row).toEqual({ id: 1, name: 'Ana' })
    })

    test('update adds updated_at, unless the model has no timestamps', async () => {
        driver.log.length = 0
        await Post.where('id', 1).update({ title: 'x' })
        await Country.whereKey('id').update({ name: 'Indonesia' })
        await Post.withoutTimestamps(() => Post.where('id', 1).update({ title: 'y' }))

        expect(driver.log).toEqual([
            'update "posts" set "updated_at" = $1, "title" = $2 where "id" = $3',
            'update "countries" set "name" = $1 where "countries"."code" = $2',
            'update "posts" set "title" = $1 where "id" = $2',
        ])
    })

    test('upsert adds timestamps to the rows and updated_at to the updated columns', async () => {
        driver.log.length = 0
        await Post.upsert([{ id: 1, title: 'x' }], 'id', ['title'])

        expect(driver.log[0]).toBe('insert into "posts" ("created_at", "id", "title", "updated_at") values ($1, $2, $3, $4) on conflict ("id") do update set "title" = "excluded"."title", "updated_at" = "excluded"."updated_at"')
    })

    test('ModelNotFoundException names the model and ids', () => {
        expect(new ModelNotFoundException().setModel('User', [1, 2]).message).toBe('No query results for model [User] 1, 2')
        expect(new ModelNotFoundException().setModel('User').message).toBe('No query results for model [User].')
    })

    test('every builder method is a static of the model', () => {
        expect(Post.whereNotNull('title').havingBetween('id', [1, 2]).toSql()).toBe('select * from "posts" where "title" is not null having "id" between ? and ?')
        expect(Post.toBase()).not.toBeInstanceOf(Builder)
        expect(Post.whereKey(1).getModel()).toBeInstanceOf(Post)
        // Names the model has itself are not forwarded (Laravel calls the instance method).
        expect(Object.hasOwn(Model, 'delete')).toBe(false)
        expect(Object.hasOwn(Model, 'getTable')).toBe(true)
    })

    test('Model.on uses that connection', () => {
        const other = DB.addConnection(fakeDriver('mariadb'), 'model-offline-2')

        expect(Post.on('model-offline-2').toSql()).toBe('select * from `posts`')
        expect(other).toBeInstanceOf(Connection)
    })
})

describe('collections', () => {
    test('lists are KArray, keyed results KObject, rows stay plain objects', async () => {
        const rows = await DB.connection('model-offline').table('posts').get()
        const models = await Post.all()

        expect(rows).toBeInstanceOf(KArray)
        expect(rows[0]!.constructor).toBe(Object)
        expect(models).toBeInstanceOf(KArray)
        expect(models[0]).toBeInstanceOf(Post)
        expect(await Post.pluck('name')).toBeInstanceOf(KArray)
        expect(await Post.find([])).toBeInstanceOf(KArray)

        const keyed = await Post.pluck('name', 'id')
        expect(keyed).toBeInstanceOf(KObject)
        expect(JSON.stringify(keyed)).toBe('{"1":"Ana"}')
    })

    test('returnPlainObject on the connection, overridden per query', async () => {
        const plain = DB.addConnection(fakeDriver('sqlite', [{ id: 1, name: 'Ana' }]), 'model-plain', { returnPlainObject: true })

        const rows = await plain.table('posts').get()
        expect(rows).not.toBeInstanceOf(KArray)
        expect(Array.isArray(rows)).toBe(true)
        expect(await plain.table('posts').pluck('name', 'id') as unknown).toEqual({ 1: 'Ana' })

        expect(await plain.table('posts').options({ returnPlainObject: false }).get()).toBeInstanceOf(KArray)
        expect(await Post.query().options({ returnPlainObject: true }).get()).not.toBeInstanceOf(KArray)
        expect(await Post.on('model-plain').get()).not.toBeInstanceOf(KArray)
    })
})
