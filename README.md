# fluent-ts

[Bahasa Indonesia](README.id.md)

> [!WARNING]
> **Pre-release (alpha).** fluent-ts is under active development and is not published yet. The API can
> change in any `0.x` version without notice, and parts of Eloquent are still missing (see
> [Status](#status)). Do not use it in production yet.

A query builder and ORM for TypeScript that works like Laravel's Eloquent: the same method names,
arguments, defaults and results, with types for your models' columns. It runs on [Bun](https://bun.com)
first, and supports SQLite, MariaDB and PostgreSQL.

```ts
import { DB, Model } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

DB.addConnection(new BunDriver("sqlite://app.db"))

class User extends Model {
    static override fillable = ["name", "email"]

    declare id: number
    declare name: string
    declare email: string
    declare votes: number
}

const user = await User.create({ name: "Jundi", email: "jundi@example.com" })
const top = await User.where("votes", ">", 10).orderByDesc("votes").limit(5).get()
const page = await User.where("name", "like", "J%").paginate(15)
```

## Contents

- [Status](#status)
- [Requirements](#requirements)
- [Connections](#connections)
- [Query builder](#query-builder)
- [Models](#models)
- [Casts, accessors and serialization](#casts-accessors-and-serialization)
- [Collections](#collections)
- [Models collection](#models-collection)
- [Transactions](#transactions)
- [CLI](#cli)
- [Differences from Laravel](#differences-from-laravel)
- [Development](#development)
- [License](#license)

## Status

| Part | State |
|---|---|
| Query builder (selects, wheres, joins, unions, aggregates, chunk/lazy, inserts, upserts, updates, deletes, locks, pagination) | Done |
| Model core (find, save, create, update, delete, mass assignment, timestamps, dirty tracking) | Done |
| Casts, accessors and mutators, serialization (`hidden`, `appends`) | Done |
| Relationships and eager loading | Not yet |
| Scopes, soft deletes, events and observers | Not yet |
| Schema builder, migrations, seeders and factories | Not yet |

The full plan is in [notes/rencana-eloquent.md](notes/rencana-eloquent.md), and every design decision
is in [notes/decisions](notes/decisions) (in Indonesian).

## Requirements

- **Runtime:** Bun 1.4 or newer, with first-class support: everything is built and tested on Bun first. The core talks to the database through a `Driver` interface, so other
  runtimes can be added later; only `BunDriver` (on `Bun.sql`) exists now.
- **Databases:** SQLite, MariaDB and PostgreSQL. MySQL connects through the MariaDB driver and grammar,
  with exceptions where the two differ, but it is **not officially supported** yet: it is not tested
  against a real server.
- **TypeScript** 7 (peer dependency), for `Temporal` types and standard decorators (`@attribute`).
- **Dates:** `Temporal` from the runtime (Bun, Node 26+), otherwise the bundled `temporal-polyfill`.
  On Node, `@attribute` needs a `tsc` build: Node's type stripping does not run decorators.

## Connections

```ts
import { DB } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

// The first connection is named "default".
DB.addConnection(new BunDriver("postgres://user:pass@host/db"))

// More connections, by name, with options.
DB.addConnection(new BunDriver("mariadb://user:pass@host/db"), "mariadb", { returnPlainObject: true })

DB.connection("mariadb").table("users").get()
DB.setDefaultConnection("mariadb")
```

`BunDriver` picks the dialect from the URL (`sqlite://`, `mariadb://`, `mysql://`, `postgres://`).
For PostgreSQL it turns off cached prepared statements unless you set `prepare` yourself, because with
them `Bun.sql` stores strings sent to `json`/`jsonb` columns as JSON strings.

Connection options:

| Option | Default | Effect |
|---|---|---|
| `returnPlainObject` | `false` | `true` returns plain arrays and objects instead of `Collection` and `KObject` (see [Collections](#collections)). A query can override it with `options()` |

## Query builder

`DB.table()` returns rows as plain objects. Method names and behaviour follow Laravel's query builder.

```ts
const users = await DB.table("users")
    .select("id", "name")
    .where("votes", ">", 100)
    .orWhere(query => query.where("name", "Ana").whereNotNull("email"))
    .whereIn("team", ["red", "blue"])
    .orderBy("name")
    .get()

await DB.table("users").insert({ name: "Ana", email: "ana@example.com" })
await DB.table("users").where("id", 1).update({ votes: 1 })
await DB.table("users").where("votes", 0).delete()

const count = await DB.table("users").count()
const emails = await DB.table("users").pluck("email")
```

Supported: `select`, `addSelect`, `selectRaw`, `distinct`; `where` with closures, arrays and subqueries,
`whereNot`, `whereIn`, `whereNull`, `whereBetween`, `whereColumn`, `whereExists`, `whereDate` and the
other date wheres, `whereLike`, `whereAny`/`whereAll`/`whereNone`, `whereJsonContains`,
`whereJsonLength`, `whereFullText`, `whereRaw`; all joins including `joinSub` and `joinLateral`;
`groupBy`, `having`; `orderBy`, `latest`, `inRandomOrder`, `reorder`; `limit`, `offset`, `forPage`;
`union`; `when`, `unless`, `tap`; `get`, `first`, `firstOrFail`, `sole`, `value`, `pluck`, `find`,
`exists`; `count`, `min`, `max`, `sum`, `avg`; `chunk`, `chunkById`, `each`, `lazy`, `lazyById`,
`cursor`; `insert`, `insertGetId`, `insertOrIgnore`, `upsert`, `update`, `updateOrInsert`,
`increment`, `decrement`, `delete`, `truncate`; `lockForUpdate`, `sharedLock`; `toSql`, `toRawSql`,
`dump`, `dd`; `paginate`, `simplePaginate` and `cursorPaginate`, which give the same JSON as Laravel.

`where(column, operatorOrValue, value)` works like Laravel: with two arguments the second one is the
value; with three, a second argument that is not a known operator is the value and the third one is
ignored.

## Models

```ts
import { Model } from "fluent-ts"

class Post extends Model {
    static override table = "blog_posts" // default: snake_case plural of the class name ("posts")
    static override fillable = ["title", "body"]

    declare id: number
    declare title: string
    declare body: string
    declare created_at: string
    declare updated_at: string
}
```

Declare columns with `declare`, never as class fields (`title = ""`): a field would hide the value read
from the database.

**Settings** are static: `table`, `connection`, `primaryKey` (`"id"`), `keyType` (`"int"` or `"string"`),
`incrementing` (`true`), `perPage` (`15`), `timestamps` (`true`), `CREATED_AT` / `UPDATED_AT`,
`dateFormat`, `fillable`, `guarded` (`["*"]`).

**Querying.** Every method of the query builder can be called on the model class and returns models.
`where` on a model checks the column name and the value's type:

```ts
const post = await Post.find(1)                    // Post | null
const posts = await Post.find([1, 2])              // Models<Post>
await Post.findOrFail(1)                           // throws ModelNotFoundException
await Post.where("title", "like", "%bun%").latest().first()
await Post.firstWhere("title", "Hello")
await Post.where("users.id", 1)                    // qualified columns and JSON paths are not checked
Post.where("nope", 1)                              // type error: unknown column
```

**Saving and deleting.**

```ts
const post = new Post({ title: "Hello" })          // mass assignment, like Laravel
await post.save()                                  // insert, reads the id back, sets timestamps

post.title = "Hello again"
post.isDirty("title")                              // true
await post.save()                                  // update of the changed columns only
post.wasChanged("title")                           // true

await Post.create({ title: "New" })
await Post.firstOrCreate({ title: "Unique" }, { body: "..." })
await Post.updateOrCreate({ title: "Unique" }, { body: "changed" })
await post.update({ body: "..." })
await post.increment("views")
await post.delete()
await Post.destroy(1, 2, 3)
```

Also available: `firstOrNew`, `createOrFirst` (uses a savepoint inside a transaction), `forceFill`,
`forceCreate`, `refresh`, `fresh`, `replicate`, `is`/`isNot`, `touch`, `getOriginal`, `getChanges`,
`getPrevious`, `Model.on(connection)`, `Model.unguarded(fn)`, `Model.withoutTimestamps(fn)`, and strict
mode with `Model.shouldBeStrict()`.

**Mass assignment** follows Laravel: without `fillable`, every attribute is guarded and `fill`/`create`
throw `MassAssignmentException`.

## Casts, accessors and serialization

```ts
import { Attribute, AsCollection, attribute, Model } from "fluent-ts"

enum Status { Draft = "draft", Live = "live" }

class Post extends Model {
    static override casts = {
        published_at: "datetime",       // a Temporal ZonedDateTime
        price: "decimal:2",             // "19.50"
        is_featured: "bool",
        options: "array",
        tags: AsCollection,             // a Collection, changes in place are saved
        secret: "encrypted",            // Laravel's payload, key from APP_KEY
        status: Status,                 // a TypeScript enum
    }
    static override hidden = ["secret"]
    static override appends = ["excerpt"]

    declare title: string
    declare excerpt: string
    declare published_at: Temporal.ZonedDateTime | null

    // Laravel's `protected function title(): Attribute`: for the `title` column
    @attribute("title") protected titleAttribute() {
        return Attribute.make({ get: value => value.trim(), set: value => value.trim() })
    }

    // `excerpt`: the method name in snake_case
    @attribute protected excerpt() {
        return Attribute.get((_value, attributes) => String(attributes.body).slice(0, 100))
    }
}

JSON.stringify(post) // casts, accessors, appends; no `secret`; dates as "2026-12-20T14:18:26.000000Z"
await Post.withCasts({ price: "float" }).get()
```

Every built-in cast of Laravel is there: `int`, `float`, `decimal:<n>`, `string`, `bool`,
`array`/`json`/`object`, `collection`, `date`, `datetime`, `immutable_datetime`, `datetime:<format>`,
`timestamp`, `hashed`, `json:unicode`, `encrypted` and `encrypted:array|collection|json|object`, enums, and cast classes
(`CastsAttributes`, `CastsInboundAttributes`, `Castable`, `[Class, ...args]`, `AsCollection`,
`AsArrayObject`, `AsEncryptedCollection`, `AsEncryptedArrayObject`). They behave like Eloquent 12: the
tests compare 139 cases with the output of Eloquent itself.

Dates are [Temporal](https://tc39.es/proposal-temporal/docs/) `ZonedDateTime` values, Laravel's Carbon,
in the app time zone (`APP_TIMEZONE` or `setTimezone()`, UTC by default, Laravel's `app.timezone`); `created_at` and `updated_at` read as dates too. On a runtime without `Temporal`, fluent-ts
falls back to `temporal-polyfill` without installing it globally; use the exported `temporal` for
`instanceof` checks. Hidden and visible attributes can be changed per model: `makeVisible`,
`makeHidden`, `setHidden`, `setVisible`, `append`, `setAppends`. A path inside a JSON column is set like
Laravel: `post["options.theme"] = "dark"` or `fill({ "options.theme": "dark" })` (`.` where Laravel writes `->`). The `hashed` cast
hashes with bcrypt (or argon, `HASH_DRIVER`) through `Bun.password`, in PHP's format.

## Collections

Where Laravel returns an `Illuminate\Support\Collection`, fluent-ts returns a `Collection`:
`DB.table(...).get()`, `pluck`, the `collection`/`AsCollection`/`AsEncryptedCollection` casts, and `collect()`.
Model queries return its subclass `Models` (see [Models collection](#models-collection)). `Collection`
extends `KArray` from [j-kompact](https://jsr.io/@jund-fauz/j-kompact), which extends `Array`, so
`for...of`, spread, every array method and every `KArray` method work. Keyed results
(`pluck(column, key)`, `groupBy`, `keyBy`) are a j-kompact `KObject`. A single row stays a plain object.

```ts
import { collect, Collection } from "fluent-ts"   // or from "fluent-ts/array"

const rows = await DB.table("orders").get()        // Collection<Row>
rows.where("total", ">", 10).sortByDesc("total").pluck("customer")
rows.where("status", "paid")                       // every match, compared with ==
rows.groupBy("status")                             // KObject of Collections
rows.sum("total")                                  // 41.3
rows.sum("total", { needPrecision: true })         // "41.3", an exact decimal string
rows.max("total")                                  // null when empty
collect([1, 2, 2, null]).unique()                  // a new Collection: [1, 2, null]

const byId = await User.pluck("name", "id")        // KObject: byId[1], byId.get("1")
JSON.stringify(byId)                               // '{"1":"Jundi"}'
```

The methods that read a field of each item take a field name, a dotted path (`"author.name"`) or, for most
of them, a callback `(value, index)`. They are in `Collection`, not in `KArray`:

- filtering: `where` (`(key)`, `(key, value)`, `(key, operator, value)` or a callback), `whereStrict`,
  `whereIn`, `whereInStrict`, `whereNotIn`, `whereNotInStrict`, `whereBetween`, `whereNotBetween`,
  `whereNull`, `whereNotNull`, `filter()` without a callback (drops falsy items), `unique(key?, strict?)`,
  `duplicates(key?)`, `except(keys)`;
- finding: `firstWhere`, `firstOrFail`, `sole`, `hasMany`, `hasSole`, `everyWhere`, `contains`,
  `containsStrict`, `doesntContain`;
- aggregates: `sum`, `max`, `min`, `avg`/`average`, `median`, `mode`, `countBy`;
- grouping and sorting: `pluck`, `groupBy`, `keyBy`, `partition`, `sortBy`, `sortByDesc`, `implode(key, glue)`.

The pure array methods (`chunk`, `take`, `skip`, `zip`, `flatten`, `pad`, `random`, ...) and the value forms
(`avg()`, `median()`, `mode()`, `countBy()`, `duplicates()`, `contains(value)`, `implode(glue)`) come from
`KArray`; see the j-kompact README. Values are compared loosely with `==` (PHP's `==`) unless a method is strict.

⚠ Differences from Laravel:
- A `Collection` is a list, so its keys are the indexes. `except(keys)` removes indexes, and results are
  numbered from 0 again (Laravel keeps the keys of `filter`, `where`, `except`, ...). Data with string keys
  is a `KObject`, and JavaScript orders integer-like keys ascending.
- `sum(..., { needPrecision: true })` returns an exact decimal string (j-kompact, big.js); Laravel has no such
  option. `mode()` returns a `KArray` of values, `partition` a `Collection` of two collections.
- `where`, `max` and `min` end with an extra overload in `KArray`'s shape, so that a `Collection` stays a
  `KArray` for TypeScript. A call on a `Collection` always gets Laravel's form, but through a reference typed
  `KArray` the types are `KArray`'s (`where(key, val): T | undefined`, `max(): number`) while the result is
  Laravel's. The same goes for `unique` and `except`: `KArray` has its own forms (j-kompact 0.10.0) that
  change the array in place.

To get plain arrays and objects, set `returnPlainObject` on the connection, or per query:

```ts
await DB.table("users").options({ returnPlainObject: true }).get() // a plain array
```

TypeScript cannot see that runtime option, so tell it with a declaration file. `bun fluent config:types`
writes one to `src/fluent.d.ts` (`--path` to change it):

```sh
bun fluent config:types --plain   # every connection sets returnPlainObject
bun fluent config:types --mixed   # only some connections or queries do
```

```ts
// src/fluent.d.ts, written by --plain
import "fluent-ts"

declare module "fluent-ts" {
    interface FluentConfig {
        returnPlainObject: true                    // --mixed writes boolean
    }
}
```

| Declaration | List (`CollectionResult<T>`) | Keyed (`KeyedResult<T>`) |
| --- | --- | --- |
| none (default) | `Collection<T>` | `KObject<T>` |
| `true` | `T[]` | `Record<string, T>` |
| `boolean` | `Collection<T> \| T[]` | `KObject<T> \| Record<string, T>` |

With `boolean`, array methods work directly; narrow before a Collection or KObject method:
`if (users instanceof Collection) users.pluck("name")`. Keep the declaration in step with the option: with
`returnPlainObject: true` and no declaration, the types still say `Collection` while the values are plain
arrays, and Collection methods fail at runtime.

Importing j-kompact adds the methods `asKArray`, `lazyFlat` and `delete` to `Array.prototype`.

## Models collection

A model query returns a `Models` where Laravel returns an Eloquent Collection: `get`, `all`, `find([...])`,
`findMany`, `findOrFail([...])`, `hydrate`, `fromQuery`, the chunks of `chunk`/`each`, and the items of a
paginator (`getCollection()`). `Models<M>` extends `Collection<M>`, so it has every Collection method
(see [Collections](#collections)), plus the Eloquent Collection methods below. With
`returnPlainObject` the results stay plain arrays (type `ModelsResult<T>`, which follows `FluentConfig` like
`CollectionResult`). `newCollection(models)` on a model is the hook: override it to return a `Models` subclass.

```ts
const posts = await Post.orderBy("id").get()       // Models<Post>
posts.find(2)                                      // the Post with key 2, or null
posts.find(post => post.title === "Hi")            // a callback is Array.prototype.find: Post | undefined
posts.find([1, 2])                                 // Models<Post>
posts.findOrFail([1, 9])                           // throws ModelNotFoundException
posts.modelKeys()                                  // [1, 2, 3]
await posts.fresh()                                // the same models read again; deleted ones are left out
posts.toQuery().update({ title: "x" })             // where id in (...); throws for mixed model classes
posts.makeHidden("body").append("excerpt").toArray()
posts.contains(2) // or a model, or a callback, or ("title", "Hi"), or ("id", ">", 1)
posts.diff(others) // intersect, only([1, 2]), merge(others): compared by primary key
posts.unique()                                     // one model per primary key
posts.except([1, 2])                               // without the models with these keys
posts.map(post => post.title)                      // a Collection; Models when every result is a model
```

Also: `findOrFail`, `getDictionary` (a `KObject` by key), `makeVisible`, `mergeVisible`, `mergeHidden`,
`setVisible`, `setHidden`, `setAppends`, `withoutAppends`, `doesntContain`, `toJSON`.

Like Eloquent 12, `unique()` and `except` work by primary key (`unique(key)` with a field or callback is
`Collection.unique`), `map` returns `Models` only when every result is a model, and `flatMap`, `pluck`,
`indexes` (Laravel's `keys`), `zip`, `collapse`, `flatten` and `pad` return a base `Collection`.

⚠ Differences from Laravel:
- `find` with a callback keeps JavaScript's behaviour (`undefined` when nothing matches); with a key it returns
  `null` when missing, like `Model.find`.
- There is no `toBase()` on `Models` yet; `Collection.from(models)` gives a base collection.
- `fresh` accepts the relations argument but ignores it until relations exist (phase 5); `load*` come then too.

## Transactions

```ts
await DB.transaction(async () => {
    await DB.table("accounts").where("id", 1).decrement("balance", 10)
    await DB.table("accounts").where("id", 2).increment("balance", 10)
})
```

`transaction(fn)` commits when `fn` resolves and rolls back when it throws. A nested `transaction`
uses a savepoint. The transaction only covers queries made inside `fn` (through async context), so
concurrent requests on one connection never share it. `beginTransaction()`, `commit()` and `rollBack()`
are there too, and cover every query on the connection until the transaction ends.

## CLI

```bash
bun fluent make:model BlogPost                     # src/Models/BlogPost.ts, table "blog_posts"
bun fluent make:model Person --table people --dir app/Models --force
bun fluent config:types --plain                    # src/fluent.d.ts, see Collections
```

## Differences from Laravel

JavaScript has no synchronous `__get`/`__call`, and database access is always asynchronous, so some
things cannot be the same:

- Everything that touches the database returns a `Promise`.
- Model settings are static properties (`static fillable = [...]`), not instance properties.
- A column with the name of a model method (`save`, `delete`, `update`, ...) is read with
  `getAttribute("save")`.
- `lazy`, `lazyById` and `cursor` are async generators (`for await`); `cursor` loads every row.
- `unguarded(fn)` and `withoutTimestamps(fn)` only apply inside `fn`, also when it is async.
- `dd()` exits the process.
- Accessors and mutators are `@attribute` methods: JavaScript cannot see the `Attribute` return type
  Laravel looks for. For a one-word column, name the attribute: `@attribute("title") titleAttribute()`.
- JSON paths use `.` (`options.theme`) where Laravel writes `->`, in models and in queries. In a query, leading steps that name a table or alias of the query qualify the column (`users.options.theme`); otherwise the first step is the column. Updating a JSON path (`json_set`) is not supported yet.
- Dates are Temporal `ZonedDateTime` values instead of Carbon; `app.timezone` is `APP_TIMEZONE` or `setTimezone()`.
- An enum cast that gets a value the enum does not have throws `RangeError` (PHP: `ValueError`).
- `Collection` is an array (a j-kompact `KArray`): its keys are indexes, and keyed data is a `KObject`. See [Collections](#collections).

Each difference is listed in [notes/decisions](notes/decisions) with its reason.

## Development

fluent-ts is developed with an AI agent. The maintainer decides the design, the API names and the scope.
The agent writes most of the code, tests and notes, and every change is reviewed before it is merged. Each
design decision and the reasons for it are recorded in [notes/decisions](notes/decisions).

Bug reports, feature ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
bun install
bun test                 # tests; real MariaDB/PostgreSQL tests need .env.test.local (see .env.example)
bunx tsc --noEmit -p .   # type check, including tests/types.ts
```

## License

[MIT](LICENSE)
