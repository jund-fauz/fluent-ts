import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { DB, Model, QueryException, type Connection, type QueryExecuted } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

// Remote test servers answer in about 300 ms per query.
setDefaultTimeout(30_000)

// SQLite always runs. MariaDB, MySQL and PostgreSQL run when their URL is set, for example in .env.test.local.
const databases = [
    ['sqlite', 'sqlite://:memory:'],
    ['mariadb', process.env.FLUENT_TEST_MARIADB_URL],
    ['mysql', process.env.FLUENT_TEST_MYSQL_URL],
    ['pgsql', process.env.FLUENT_TEST_POSTGRES_URL],
] as const

for (const [name, url] of databases) {
    describe.skipIf(!url)(name, () => {
        const table = `fluent_test_users_${crypto.randomUUID().slice(0, 8)}`
        let connection: Connection

        class User extends Model {
            static override table = table
            static override connection = name

            declare id: number
            declare name: string
            declare deleted_at: string | null

            greeting() {
                return `Hi ${this.name}`
            }
        }

        const count = async () => Number((await connection.selectOne(`select count(*) as n from ${table}`))?.n)

        beforeAll(async () => {
            connection = DB.addConnection(new BunDriver(url!), name)

            await connection.statement(`create table ${table} (id integer primary key, name varchar(50) not null, deleted_at varchar(50))`)
            await connection.insert(`insert into ${table} values (?, ?, ?), (?, ?, ?), (?, ?, ?), (?, ?, ?)`, [
                1, 'Jundi', null, 2, 'Juna', null, 3, 'Budi', null, 4, 'Juli', 'x',
            ])
        })

        afterAll(async () => {
            await connection?.statement(`drop table if exists ${table}`)
            await DB.purge(name)
        })

        test('reports the driver name', () => {
            expect(connection.getDriverName()).toBe(name)
        })

        test('raw SQL with ? placeholders', async () => {
            const rows = await connection.select(`select name from ${table} where id > ? and name like ? order by id`, [1, 'Ju%'])

            expect(rows.map(row => row.name)).toEqual(['Juna', 'Juli'])
        })

        test('query builder on a table', async () => {
            const rows = await connection.table(table).where('deleted_at', '!=', null).get()

            expect([...rows.map(row => row.name)]).toEqual(['Juli'])
        })

        test('models', async () => {
            const users = await User.where('name', 'like', 'Ju%').where('deleted_at', null).where('id', '>', 1).get()

            expect(users).toHaveLength(1)
            expect(users[0]).toBeInstanceOf(User)
            expect(users[0]?.greeting()).toBe('Hi Juna')
            expect(users[0]?.exists).toBe(true)
            expect(users[0]?.isClean()).toBe(true)
            expect(await User.all()).toHaveLength(4)
        })

        test('bindings are not interpreted as SQL', async () => {
            expect([...await User.where('name', "x' OR '1'='1").get()]).toEqual([])
        })

        test('update and delete return the affected rows', async () => {
            await connection.insert(`insert into ${table} (id, name) values (?, ?)`, [10, 'Tmp'])

            expect(await connection.update(`update ${table} set name = ? where id = ?`, ['Tmp2', 10])).toBe(1)
            expect(await connection.delete(`delete from ${table} where id = ?`, [10])).toBe(1)
        })

        test('transaction commits', async () => {
            await connection.transaction(async db => {
                expect(db.transactionLevel()).toBe(1)
                await db.insert(`insert into ${table} (id, name) values (?, ?)`, [20, 'Commit'])
            })

            expect(connection.transactionLevel()).toBe(0)
            expect(await connection.delete(`delete from ${table} where id = ?`, [20])).toBe(1)
        })

        test('transaction rolls back and rethrows', async () => {
            const failing = connection.transaction(async db => {
                await db.insert(`insert into ${table} (id, name) values (?, ?)`, [21, 'Rollback'])
                throw new Error('boom')
            })

            expect(failing).rejects.toThrow('boom')
            await failing.catch(() => {})
            expect(await count()).toBe(4)
        })

        test('a failing nested transaction rolls back to its savepoint only', async () => {
            await connection.transaction(async db => {
                await db.insert(`insert into ${table} (id, name) values (?, ?)`, [30, 'Outer'])

                await db.transaction(async inner => {
                    expect(inner.transactionLevel()).toBe(2)
                    await inner.insert(`insert into ${table} (id, name) values (?, ?)`, [31, 'Inner'])
                    throw new Error('inner')
                }).catch(() => {})

                expect(db.transactionLevel()).toBe(1)
            })

            const ids = (await connection.select(`select id from ${table} where id >= ? order by id`, [30])).map(row => Number(row.id))
            expect(ids).toEqual([30])
            await connection.delete(`delete from ${table} where id = ?`, [30])
        })

        test('manual beginTransaction and rollBack', async () => {
            await connection.beginTransaction()
            await connection.insert(`insert into ${table} (id, name) values (?, ?)`, [40, 'Manual'])
            expect(connection.transactionLevel()).toBe(1)
            await connection.rollBack()

            expect(connection.transactionLevel()).toBe(0)
            expect(await count()).toBe(4)
        })

        // Bun.sql keeps SQLite on one connection, so there is nothing to isolate.
        test.skipIf(name === 'sqlite')('queries outside transaction(fn) do not join it', async () => {
            let inserted!: () => void
            let finish!: () => void
            const insertedSignal = new Promise<void>(resolve => { inserted = resolve })
            const finishSignal = new Promise<void>(resolve => { finish = resolve })

            const transaction = connection.transaction(async db => {
                await db.insert(`insert into ${table} (id, name) values (?, ?)`, [50, 'Hidden'])
                inserted()
                await finishSignal
                throw new Error('undo')
            })

            await insertedSignal
            expect(connection.transactionLevel()).toBe(0)
            expect(await count()).toBe(4)

            finish()
            await transaction.catch(() => {})
        })

        test('listen and the query log see ? placeholders and bindings', async () => {
            const heard: QueryExecuted[] = []
            connection.listen(query => heard.push(query))
            connection.enableQueryLog()

            await connection.table(table).where('id', 1).get()

            expect(heard.at(-1)?.sql).toBe(connection.table(table).where('id', 1).toSql())
            expect(heard.at(-1)?.bindings).toEqual([1])
            expect(connection.getQueryLog()).toHaveLength(1)
            connection.disableQueryLog()
            connection.flushQueryLog()
        })

        test('errors become QueryException with the connection and SQL', async () => {
            const error = await connection.select('select * from fluent_missing_table where id = ?', [7]).catch(e => e)

            expect(error).toBeInstanceOf(QueryException)
            expect(error.message).toContain(`(Connection: ${name}, SQL: select * from fluent_missing_table where id = 7)`)
        })
    })
}
