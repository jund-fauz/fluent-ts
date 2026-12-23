// Ported from j-kompact 0.13.0 tests/Collection.test.ts and tests/Array.test.ts (the methods that moved to
// fluent-ts in decision 0021), plus the Laravel forms of where/unique/max/min/except/filter.
import { describe, expect, test } from "bun:test"
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { Collection, collect } from "fluent-ts"
import { Collection as FromSubpath, collect as collectFromSubpath } from "fluent-ts/array"

type User = { name: string, age: number | null, team: string, tags: { primary: string } }

const users: User[] = [
    { name: 'Ann', age: 30, team: 'a', tags: { primary: 'x' } },
    { name: 'Bob', age: 17, team: 'b', tags: { primary: 'y' } },
    { name: 'Cid', age: 45, team: 'a', tags: { primary: 'x' } },
    { name: 'Dan', age: null, team: 'b', tags: { primary: 'z' } },
]

const list = (): Collection<User> => collect(users)
const names = (items: Iterable<User>): string[] => [...items].map(user => user.name)
const plain = (value: unknown) => JSON.parse(JSON.stringify(value))

/** Whether j-kompact builds new arrays with the constructor of `this` (0.14.0), not a plain KArray (0.13.0). */
const keepsClass = Collection.from([1]).clone() instanceof Collection

class Users extends Collection<User> {}

describe('collect and Collection', () => {
    test('collect builds a Collection, which is a KArray and an array', () => {
        const items = collect([1, 2, 3])

        expect(items).toBeInstanceOf(Collection)
        expect(items).toBeInstanceOf(KArray)
        expect(Array.isArray(items)).toBe(true)
        expect([...items]).toEqual([1, 2, 3])
        expect([...collect()]).toEqual([])
        expect([...collect(null)]).toEqual([])
        expect([...collect('ab')]).toEqual(['ab'])
        expect([...collect(new Set([1, 2]))]).toEqual([1, 2])
        expect(Collection.from([1])).toBeInstanceOf(Collection)
    })

    test('the fluent-ts/array subpath exports the same class', () => {
        expect(FromSubpath).toBe(Collection)
        expect(collectFromSubpath).toBe(collect)
    })

    test('filter, map and slice keep the class (Symbol.species)', () => {
        expect(list().filter(user => user.team === 'a')).toBeInstanceOf(Collection)
        expect(list().map(user => user.name)).toBeInstanceOf(Collection)
        expect(list().take(1)).toBeInstanceOf(Collection)
        expect(Users.from(users).where('team', 'a')).toBeInstanceOf(Users)
        expect(Users.from(users).sortBy('age')).toBeInstanceOf(Users)
        expect(Users.from(users).unique('team')).toBeInstanceOf(Users)
    })

    test.skipIf(!keepsClass)('chunk, clone, add and zip keep the class (j-kompact 0.14.0)', () => {
        const items = collect([1, 2, 3])

        expect(items.chunk(2)).toBeInstanceOf(Collection)
        expect(items.chunk(2)[0]).toBeInstanceOf(Collection)
        expect(items.clone()).toBeInstanceOf(Collection)
        expect(items.add(4)).toBeInstanceOf(Collection)
        expect(items.zip([4])).toBeInstanceOf(Collection)
        expect(Users.from(users).clone()).toBeInstanceOf(Users)
    })
})

describe('Laravel forms of the KArray 0.10.0 methods', () => {
    test('where returns all matching items, with an operator or a callback', () => {
        const items = list()

        expect(names(items.where('team', 'a'))).toEqual(['Ann', 'Cid'])
        expect(names(items.where('age', '>', 18))).toEqual(['Ann', 'Cid'])
        expect(items.where('age', '!=', 30)).toHaveLength(3)
        expect(items.where('age', '>=', 17)).toBeInstanceOf(Collection)
        expect(names(items.where('age'))).toEqual(['Ann', 'Bob', 'Cid'])
        expect(names(items.where(user => user.age === 17))).toEqual(['Bob'])
        expect(names(items.where('tags.primary', 'x'))).toEqual(['Ann', 'Cid'])
        expect(items.where('age', '30')).toHaveLength(1)
        expect(() => items.where('age', '??', 1)).toThrow()
        expect([...collect([{ id: 1 }, { id: 2 }]).where('id', 2)]).toEqual([{ id: 2 }])
        expect([...collect([{ id: 1 }, { id: 2 }]).where('id', '>=', 1)]).toEqual([{ id: 1 }, { id: 2 }])
    })

    test('filter without callback drops falsy values, with callback works as JS', () => {
        const items = collect<unknown>([0, 1, '', 'a', null, undefined, false, 2])

        expect([...items.filter()]).toEqual([1, 'a', 2])
        expect(items.filter()).toBeInstanceOf(Collection)
        expect([...collect([1, 2, 3]).filter(value => value > 1)]).toEqual([2, 3])
    })

    test('unique returns a new collection, keeps falsy values and compares loosely', () => {
        const items = collect<unknown>([1, 1, 2, null, 2, 3, 0, '1'])
        const unique = items.unique()

        expect([...unique]).toEqual([1, 2, null, 3, 0])
        expect(unique).not.toBe(items)
        expect(items).toHaveLength(8)
        expect([...items.unique(null, true)]).toEqual([1, 2, null, 3, 0, '1'])
        expect(names(list().unique('team'))).toEqual(['Ann', 'Bob'])
        expect(names(list().unique(user => user.tags.primary))).toEqual(['Ann', 'Bob', 'Dan'])
        expect(names(list().unique('tags.primary'))).toEqual(['Ann', 'Bob', 'Dan'])
    })

    test('sum of the items, of a field or of a callback', () => {
        const cases: [unknown[], number][] = [[[1, 2, 3], 6], [['1', '2'], 3], [['1.5', '2.5'], 4], [['0.1', '0.2'], 0.3], [['1.5', '2.25'], 3.75], [[], 0]]

        for (const [items, expected] of cases) {
            expect(collect(items).sum()).toBe(expected)
        }

        expect(list().sum('age')).toBe(92)
        expect(list().sum(user => (user.age ?? 0) * 2)).toBe(184)
        expect(collect([{ p: '0.1' }, { p: '0.2' }]).sum('p')).toBe(0.3)
    })

    test('sum with needPrecision returns an exact decimal string (big.js in j-kompact)', () => {
        expect(collect([0.1, 0.2]).sum(undefined, { needPrecision: true })).toBe('0.3')
        expect(collect([0.1, 0.2]).sum({ needPrecision: true })).toBe('0.3')
        expect(collect([{ p: '1.10' }, { p: 2.2 }]).sum('p', { needPrecision: true })).toBe('3.3')
        expect(collect([{ p: 0.1 }, { p: null }, { p: 0.2 }]).sum('p', { needPrecision: true })).toBe('0.3')
        expect(collect([]).sum(undefined, { needPrecision: true })).toBe('0')
        expect(collect([1e21, 1]).sum(undefined, { needPrecision: true })).toBe('1000000000000000000001')
        expect(typeof collect([1, 2]).sum(undefined, { needPrecision: false })).toBe('number')
    })

    test('max and min: of the items, a field or a callback, null ignored, null when empty (Laravel)', () => {
        expect(collect([1, 5, 3]).max()).toBe(5)
        expect(collect([4, 5, 3]).min()).toBe(3)
        expect(collect([4, null, 3]).min()).toBe(3)
        expect(collect<number>([]).max()).toBeNull()
        expect(collect<number>([]).min()).toBeNull()
        expect(collect(['b', 'c', 'a']).max()).toBe('c')
        expect(list().max('age')).toBe(45)
        expect(list().min('age')).toBe(17)
        expect(list().max(user => user.tags.primary)).toBe('z')
        expect(collect([]).max(value => value)).toBeNull()
    })

    test('except removes indexes (Laravel keys) and returns a new collection', () => {
        const items = collect(['a', 'b', 'c', 'd'])

        expect([...items.except([1, 3])]).toEqual(['a', 'c'])
        expect([...items.except(0)]).toEqual(['b', 'c', 'd'])
        expect([...items.except('2')]).toEqual(['a', 'b', 'd'])
        expect([...items.except(null)]).toEqual(['a', 'b', 'c', 'd'])
        expect(items.except(null)).not.toBe(items)
        expect(items).toHaveLength(4)
    })
})

describe('field methods (moved from KArray)', () => {
    test('firstWhere / firstOrFail / sole', () => {
        const items = list()

        expect(items.firstWhere('team', 'b')?.name).toBe('Bob')
        expect(items.firstWhere('age', '>', 40)?.name).toBe('Cid')
        expect(items.firstWhere('team', 'z')).toBeUndefined()
        expect(items.firstOrFail('team', 'b').name).toBe('Bob')
        expect(() => items.firstOrFail('team', 'z')).toThrow()
        expect(items.sole('name', 'Cid').age).toBe(45)
        expect(() => items.sole('team', 'a')).toThrow()
        expect(() => items.sole('team', 'q')).toThrow()
        expect(collect([{ id: 1 }, { id: 2 }]).firstWhere('id', 2)).toEqual({ id: 2 })
        expect(collect([5]).sole()).toBe(5)
        expect(items.sole((user: User) => user.age === 17).name).toBe('Bob')
    })

    test('contains family', () => {
        const items = collect<unknown>([1, '2', 3])

        expect(items.contains(2)).toBe(true)
        expect(items.containsStrict(2)).toBe(false)
        expect(items.contains((value: unknown) => value === 3)).toBe(true)
        expect(list().contains('name', 'Ann')).toBe(true)
        expect(list().contains('age', '>', 40)).toBe(true)
        expect(list().containsStrict('age', '30')).toBe(false)
        expect(list().containsStrict('age', 30)).toBe(true)
        expect(items.doesntContain(9)).toBe(true)
        expect(list().doesntContain('team', 'c')).toBe(true)
    })

    test('statistics', () => {
        expect(collect([1, 2, 3, null]).avg()).toBe(2)
        expect(list().average('age')).toBeCloseTo(30.667, 2)
        expect(list().avg(user => user.age)).toBeCloseTo(30.667, 2)
        expect(collect([]).avg()).toBeNull()
        expect(collect([3, 1, 2]).median()).toBe(2)
        expect(collect([4, 1, 2, 3]).median()).toBe(2.5)
        expect(list().median('age')).toBe(30)
        expect([...collect([1, 2, 2, 3, 3]).mode()!]).toEqual([2, 3])
        expect([...list().mode('team')!]).toEqual(['a', 'b'])
        expect(collect([]).mode()).toBeNull()
    })

    test('grouping', () => {
        expect(plain(collect([1, 2, 3]).groupBy(value => value % 2, { preserveKeys: true }))).toEqual({ 1: { 0: 1, 2: 3 }, 0: { 1: 2 } })
        const grouped = list().groupBy('team')

        expect(grouped).toBeInstanceOf(KObject)
        expect(grouped.get('a')).toBeInstanceOf(Collection)
        expect(names(grouped.get('a') as Collection<User>)).toEqual(['Ann', 'Cid'])
        expect(Users.from(users).groupBy('team').get('b')).toBeInstanceOf(Users)
        expect(plain(collect([1, 2, 3, 4]).groupBy(value => value % 2 === 0)).hasOwnProperty('1')).toBe(true)
        expect((list().keyBy('name').get('Cid') as User).age).toBe(45)
        expect([...list().pluck('name')]).toEqual(['Ann', 'Bob', 'Cid', 'Dan'])
        expect(list().pluck('name')).toBeInstanceOf(Collection)
        expect([...list().pluck('tags.primary')]).toEqual(['x', 'y', 'x', 'z'])
        expect(plain(list().pluck('age', 'name'))).toEqual({ Ann: 30, Bob: 17, Cid: 45, Dan: null })
        expect(plain(collect(['a', 'b', 'a']).countBy())).toEqual({ a: 2, b: 1 })
        expect(plain(list().countBy('team'))).toEqual({ a: 2, b: 2 })
        expect(plain(collect([1, 2, 3]).countBy(value => value % 2 === 1))).toEqual({ 1: 2, 0: 1 })
    })

    test('where* family', () => {
        const items = list()

        expect(items.whereStrict('age', 30)).toHaveLength(1)
        expect(names(items.whereIn('team', ['a']))).toEqual(['Ann', 'Cid'])
        expect(items.whereIn('age', ['30'])).toHaveLength(1)
        expect(items.whereInStrict('age', ['30'])).toHaveLength(0)
        expect(names(items.whereNotIn('team', ['a']))).toEqual(['Bob', 'Dan'])
        expect(items.whereNotInStrict('team', ['a'])).toHaveLength(2)
        expect(names(items.whereBetween('age', [18, 40]))).toEqual(['Ann'])
        expect(items.whereNotBetween('age', [18, 40])).toHaveLength(3)
        expect(names(items.whereNull('age'))).toEqual(['Dan'])
        expect(items.whereNotNull('age')).toHaveLength(3)
        expect(collect([1, null, 2]).whereNotNull()).toHaveLength(2)
        expect(collect([1, null, 2]).whereNull()).toHaveLength(1)
        expect(items.everyWhere('age', '>=', 20)).toBe(false)
        expect(items.everyWhere('team')).toBe(true)
        expect(items.everyWhere((user: User) => !!user.name)).toBe(true)
    })

    test('sorting', () => {
        expect(names(list().sortBy('age'))).toEqual(['Dan', 'Bob', 'Ann', 'Cid'])
        expect(names(list().sortByDesc('age'))).toEqual(['Cid', 'Ann', 'Bob', 'Dan'])
        expect(names(list().sortBy(user => user.name, true))).toEqual(['Dan', 'Cid', 'Bob', 'Ann'])
        expect(names(list().sortBy([['team', 'desc'], ['age', 'asc']]))).toEqual(['Dan', 'Bob', 'Ann', 'Cid'])
        expect(list().sortBy('age')).toBeInstanceOf(Collection)
        expect(names(list())).toEqual(['Ann', 'Bob', 'Cid', 'Dan'])
    })

    test('implode / partition / duplicates / hasMany / hasSole', () => {
        expect(collect(['a', 'b']).implode('-')).toBe('a-b')
        expect(collect(['a', 'b']).implode()).toBe('ab')
        expect(list().implode('name', ', ')).toBe('Ann, Bob, Cid, Dan')
        expect(list().implode(user => user.age, '|')).toBe('30|17|45|')
        expect(collect([1, 2]).implode(value => value * 2, ',')).toBe('2,4')
        const [teamA, others] = list().partition('team', 'a')

        expect(teamA).toBeInstanceOf(Collection)
        expect(names(teamA!)).toEqual(['Ann', 'Cid'])
        expect(names(others!)).toEqual(['Bob', 'Dan'])
        expect(collect([1, 2, 3]).partition((value: number) => value > 1).map(part => [...part])).toEqual(collect([[2, 3], [1]]))
        expect([...collect([1, 2, 1, 3, 2, 1]).duplicates()]).toEqual([1, 2, 1])
        expect(names(list().duplicates('team'))).toEqual(['Cid', 'Dan'])
        expect(list().duplicates('team')).toBeInstanceOf(Collection)
        expect(list().hasMany('team', 'a')).toBe(true)
        expect(list().hasSole('name', 'Ann')).toBe(true)
        expect(list().hasSole('team', 'a')).toBe(false)
    })
})
