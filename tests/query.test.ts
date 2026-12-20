import { beforeAll, describe, expect, test } from "bun:test"
import { Connection, DB, DatabaseManager, Expression, Model, PostgresGrammar, Str } from "fluent-ts"
import { fakeDriver } from "./fakeDriver.ts"
import { SalesPerson, User } from "./models.ts"

const dialects = ['sqlite', 'mariadb', 'mysql', 'pgsql'] as const
const connections = Object.fromEntries(dialects.map(d => [d, new Connection(fakeDriver(d), d)])) as Record<typeof dialects[number], Connection>

beforeAll(() => {
    DB.addConnection(fakeDriver('sqlite'))
})

describe('query builder SQL', () => {
    test.each([
        ['sqlite', 'select * from "users" where "name" like ? and "deleted_at" is null and "id" > ?'],
        ['mariadb', 'select * from `users` where `name` like ? and `deleted_at` is null and `id` > ?'],
        ['mysql', 'select * from `users` where `name` like ? and `deleted_at` is null and `id` > ?'],
        ['pgsql', 'select * from "users" where "name"::text like ? and "deleted_at" is null and "id" > ?'],
    ] as const)('%s', (dialect, sql) => {
        const query = connections[dialect].table('users').where('name', 'like', 'Ju%').where('deleted_at', null).where('id', '>', 1)

        expect(query.toSql()).toBe(sql)
        expect(query.getBindings()).toEqual(['Ju%', 1])
    })

    test('two arguments mean =', () => {
        expect(DB.table('users').where('id', 1).toSql()).toBe('select * from "users" where "id" = ?')
    })

    test('!= and <> with null become is not null', () => {
        expect(DB.table('users').where('a', '!=', null).where('b', '<>', null).toSql())
            .toBe('select * from "users" where "a" is not null and "b" is not null')
    })

    test('an unknown operator is taken as the value, like Laravel', () => {
        const query = DB.table('users').where('id', '> 0 OR 1=1 --', 1)

        expect(query.toSql()).toBe('select * from "users" where "id" = ?')
        expect(query.getBindings()).toEqual(['> 0 OR 1=1 --'])
    })

    test('a typed model accepts a value as operatorOrValue', () => {
        const query = User.where('name', 'Jundi', 'ignored')

        expect(query.toSql()).toBe('select * from "users" where "name" = ?')
        expect(query.getBindings()).toEqual(['Jundi'])
    })

    test('an unknown operator with null is a value, not an illegal combination', () => {
        expect(DB.table('users').where('a', 'x', null).getBindings()).toEqual(['x'])
    })

    test('operators are case-insensitive', () => {
        expect(DB.table('users').where('name', 'LIKE', 'a').toSql()).toBe('select * from "users" where "name" LIKE ?')
    })

    test('null with another operator is illegal', () => {
        expect(() => DB.table('users').where('a', '>', null)).toThrow('Illegal operator and value combination.')
    })

    test('undefined is rejected', () => {
        expect(() => DB.table('users').where('a', undefined)).toThrow('is undefined')
    })

    test('an expression is not bound', () => {
        const query = DB.table('users').where('created_at', '<', DB.raw('CURRENT_TIMESTAMP'))

        expect(query.toSql()).toBe('select * from "users" where "created_at" < CURRENT_TIMESTAMP')
        expect(query.getBindings()).toEqual([])
    })

    test('wraps aliases, qualified columns and quotes inside names', () => {
        expect(connections.pgsql.table('app.we"ird', 'w').select('w.id as key', '*').toSql())
            .toBe('select "w"."id" as "key", * from "app"."we""ird" as "w"')
        expect(connections.mariadb.table('we`ird').toSql()).toBe('select * from `we``ird`')
    })

    test('toRawSql escapes values', () => {
        expect(DB.table('users').where('name', "O'Brien").where('id', 2).toRawSql())
            .toBe(`select * from "users" where "name" = 'O''Brien' and "id" = 2`)
    })
})

describe('PostgreSQL placeholders', () => {
    const grammar = new PostgresGrammar()

    test('numbers ? outside quotes and comments, and turns ?? into ?', () => {
        expect(grammar.compilePlaceholders(`select '?', "a?", ? -- ?\n, data ?? 'k', /* ? */ ?`))
            .toBe(`select '?', "a?", $1 -- ?\n, data ? 'k', /* ? */ $2`)
    })

    test('the connection sends $n to the driver', async () => {
        const driver = fakeDriver('pgsql')
        await new Connection(driver).select('select * from t where a = ? and b = ?', [1, 2])

        expect(driver.log).toEqual(['select * from t where a = $1 and b = $2'])
    })
})

describe('DB manager', () => {
    test('an unknown connection fails like Laravel', () => {
        expect(() => new DatabaseManager().connection('nope')).toThrow('Database connection [nope] not configured.')
    })

    test('raw returns an expression', () => {
        expect(DB.raw('now()')).toBeInstanceOf(Expression)
    })
})

describe('Eloquent conventions', () => {
    test.each([
        ['User', 'users'],
        ['BlogPost', 'blog_posts'],
        ['Category', 'categories'],
        ['Person', 'people'],
        ['SalesPerson', 'sales_people'],
        ['Child', 'children'],
        ['News', 'news'],
        ['UserData', 'user_data'],
        ['APIKey', 'a_p_i_keys'],
    ])('%s -> %s', (model, table) => {
        expect(Str.snake(Str.pluralStudly(model))).toBe(table)
    })

    test('the table comes from the class name unless it is set', () => {
        class Siswa extends Model {
            static override table = 'siswa'
        }

        expect(User.getTable()).toBe('users')
        expect(SalesPerson.getTable()).toBe('sales_people')
        expect(Siswa.getTable()).toBe('siswa')
    })

    test('static and builder calls build the same query', () => {
        expect(User.where('id', 1).toSql()).toBe(User.query().where('id', 1).toSql())
    })

    test('where returns the same builder', () => {
        const query = User.query()

        expect(query.where('id', 1)).toBe(query)
    })

    test('queries do not share conditions', () => {
        User.where('id', 1)

        expect(User.query().toSql()).toBe('select * from "users"')
    })

    test('a model uses its named connection', () => {
        DB.addConnection(fakeDriver('pgsql'), 'pg-fake')

        class Post extends Model {
            static override connection = 'pg-fake'
            declare title: string
        }

        expect(Post.where('title', 'like', 'a').toSql()).toBe('select * from "posts" where "title"::text like ?')
    })
})

describe('model attributes', () => {
    test('properties read and write attributes', () => {
        const user = new User()
        user.name = 'Jundi'

        expect(user.getAttributes()).toEqual({ name: 'Jundi' })
        expect(user.name).toBe('Jundi')
        expect('name' in user).toBe(true)
        expect(user.greeting()).toBe('Hi Jundi')
    })

    test('a missing attribute is null, like Laravel', () => {
        expect(new User().name).toBeNull()
    })

    test('tracks changes from the original', () => {
        const user = new User().newFromBuilder({ id: 1, name: 'Jundi' })

        expect(user.exists).toBe(true)
        expect(user.isClean()).toBe(true)

        user.name = 'Juna'

        expect(user.isDirty()).toBe(true)
        expect(user.isDirty('name')).toBe(true)
        expect(user.isDirty('id')).toBe(false)
        expect(user.getDirty()).toEqual({ name: 'Juna' })
        expect(user.getOriginal('name')).toBe('Jundi')

        user.syncOriginal()

        expect(user.isClean()).toBe(true)
    })

    test('get() hydrates models', async () => {
        DB.addConnection(fakeDriver('sqlite', [{ id: 1, name: 'Jundi' }]), 'rows')

        class Member extends Model {
            static override connection = 'rows'
            declare name: string
        }

        const [member] = await Member.all()

        expect(member).toBeInstanceOf(Member)
        expect(member?.name).toBe('Jundi')
        expect(member?.isClean()).toBe(true)
    })
})
