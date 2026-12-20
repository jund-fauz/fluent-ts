/// <reference lib="esnext.temporal" />
import { describe, expect, test } from "bun:test"
import { KObject } from "@jund-fauz/j-kompact"
import {
    Attribute, attribute, DB, DecryptException, Encrypter, MissingAppKeyException, Model, temporal,
    type CastsAttributes, type CastsInboundAttributes, type Row, type SerializesCastableAttributes,
} from "fluent-ts"
import { fakeDriver } from "./fakeDriver.ts"

const driver = fakeDriver('sqlite', [{ id: 1, price: '12.5', name: 'ana', created_at: '2026-12-20 14:18:26' }])
DB.addConnection(driver, 'attributes-offline')

const key = 'base64:MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY='

describe('Encrypter (Laravel payloads)', () => {
    // Made by PHP with Laravel's algorithm (openssl_encrypt), see decision 0018.
    const fromPhp = {
        'aes-256-cbc': 'eyJpdiI6IkJVTWxsQ3JtRXBJNmhFS2h0YkhiY1E9PSIsInZhbHVlIjoiTDdNUDArR3Z6RWNWZ3ZCMjVqb0h4UT09IiwibWFjIjoiNWUyNzk1ZmEwMmRjM2ZmNGI5ZjA0OTEwNDM5OTg5NmYyOGM1ZTBmNDJhZWY1ZWNlNzVmMDZhZTFiMTQ2MDEyMyIsInRhZyI6IiJ9',
        'aes-256-gcm': 'eyJpdiI6IisrcVhiWG04WFJCbXl2VXIiLCJ2YWx1ZSI6IkkwSEc0bjlVb0w1dDhnPT0iLCJtYWMiOiIiLCJ0YWciOiJZRVVyNnQ3UG1Nc294U2R5UW9EVi9RPT0ifQ==',
    }

    test.each(Object.entries(fromPhp))('decrypts a %s payload made by PHP', (cipher, payload) => {
        expect(new Encrypter(key, cipher).decryptString(payload)).toBe('secret ✓')
    })

    test('round trip, a new IV each time', () => {
        const encrypter = new Encrypter(key)
        const a = encrypter.encryptString('halo')

        expect(encrypter.decryptString(a)).toBe('halo')
        expect(encrypter.encryptString('halo')).not.toBe(a)
        expect(JSON.parse(Buffer.from(a, 'base64').toString())).toContainAllKeys(['iv', 'value', 'mac', 'tag'])
    })

    test('a changed payload or another key fails like Laravel', () => {
        const payload = new Encrypter(key).encryptString('halo')
        const other = new Encrypter(Encrypter.generateKey())

        expect(() => other.decryptString(payload)).toThrow(new DecryptException('The MAC is invalid.'))
        expect(() => new Encrypter(key).decryptString('not json')).toThrow(new DecryptException('The payload is invalid.'))
    })

    test('previous keys still decrypt (APP_PREVIOUS_KEYS)', () => {
        const old = Encrypter.generateKey()
        const payload = new Encrypter(old).encryptString('lama')

        expect(Encrypter.fromEnv({ APP_KEY: key, APP_PREVIOUS_KEYS: ` ${old} ` }).decryptString(payload)).toBe('lama')
    })

    test('a missing APP_KEY or a wrong key length', () => {
        expect(() => Encrypter.fromEnv({})).toThrow(MissingAppKeyException)
        expect(() => new Encrypter('short')).toThrow(RangeError)
        expect(() => new Encrypter(key, 'des')).toThrow(RangeError)
    })
})

/** Laravel's docs example: an `Address` value object from two columns. */
class Address {
    constructor(public line: string, public city: string) {}
}

class AsAddress implements CastsAttributes<Address, Address>, SerializesCastableAttributes {
    get(_model: Model, _key: string, _value: unknown, attributes: Row) {
        return new Address(String(attributes.address_line), String(attributes.address_city))
    }

    set(_model: Model, _key: string, value: Address) {
        return { address_line: value.line, address_city: value.city }
    }

    serialize(_model: Model, _key: string, value: Address) {
        return `${value.line}, ${value.city}`
    }
}

/** A cast with arguments, `[AsRounded, 1]`. */
class AsRounded implements CastsAttributes<number, number> {
    constructor(private digits = 0) {}

    get(_model: Model, _key: string, value: unknown) {
        return Number(Number(value).toFixed(this.digits))
    }

    set(_model: Model, _key: string, value: number) {
        return value
    }
}

class Hashed implements CastsInboundAttributes<string> {
    set(_model: Model, _key: string, value: string) {
        return `hashed:${value}`
    }
}

/** Laravel's `Castable`: the class names its caster. */
class Money {
    static castUsing(args: unknown[]) {
        return new AsRounded(Number(args[0] ?? 2))
    }
}

class Customer extends Model {
    static override connection = 'attributes-offline'
    static override guarded: string[] = []
    static override casts = { address: AsAddress, price: [AsRounded, 1] as [typeof AsRounded, number], password: Hashed, total: [Money, 0] as [typeof Money, number] }
    static override appends = ['greeting']

    declare name: string
    declare address: Address
    declare price: number
    declare password: string
    declare greeting: string

    /** A one-word column: the method has another name, so `declare name` keeps its type. */
    @attribute('name') protected nameAttribute() {
        return Attribute.make({ get: (value: string | null) => value?.toUpperCase() ?? null })
    }

    @attribute('greeting') protected greetingAttribute() {
        return Attribute.get(() => `Hi ${this.name}`)
    }

    /** An object result is cached, so the same object comes back until the attribute is set. */
    @attribute protected settings() {
        return Attribute.get((value: string | null) => JSON.parse(value ?? '{}') as Record<string, unknown>)
    }

    @attribute protected counter() {
        return Attribute.get(() => Math.random()).shouldCache()
    }
}

class VipCustomer extends Customer {
    /** A subclass method without `@attribute` hides the parent's accessor. */
    protected override nameAttribute() {
        return Attribute.make({ get: () => 'hidden' })
    }
}

/** An accessor named like its one-word column, Laravel's `protected function title(): Attribute`. */
class Post extends Model {
    static override connection = 'attributes-offline'
    static override guarded: string[] = []

    @attribute title() {
        return Attribute.make({ get: (value: string | null) => `«${value}»`, set: (value: string) => value.trim() })
    }
}

describe('custom casts', () => {
    test('CastsAttributes with a value object over two columns', () => {
        const customer = new Customer({ address_line: 'Jl. Merdeka 1', address_city: 'Bandung' })

        expect(customer.address).toBeInstanceOf(Address)
        expect(customer.address.city).toBe('Bandung')

        customer.address.city = 'Jakarta'
        expect(customer.getAttributes().address_city).toBe('Jakarta')

        customer.address = new Address('Jl. Baru 2', 'Surabaya')
        expect(customer.getAttributes()).toMatchObject({ address_line: 'Jl. Baru 2', address_city: 'Surabaya' })
        expect(customer.toArray().address).toBeUndefined()
    })

    test('arguments, inbound casts and Castable', () => {
        const customer = new Customer({ price: '12.345', password: 'secret', total: '9.6' })

        expect(customer.price).toBe(12.3)
        expect(customer.getAttributes().password).toBe('hashed:secret')
        expect(customer.password).toBe('hashed:secret')
        expect(customer.getAttribute('total')).toBe(10)
    })
})

describe('@attribute accessors', () => {
    test('an accessor named like its column: the property reads and writes the attribute', () => {
        // The type of `post.title` is the method, so this pattern suits virtual attributes; for a column use `@attribute('title')`.
        const post = new Post({ title: '  Halo ' })

        expect(Reflect.get(post, 'title') as unknown).toBe('«Halo»')
        Reflect.set(post, 'title', ' Baru ')
        expect(post.getAttributes()).toEqual({ title: 'Baru' })
        expect(Object.hasOwn(post, 'title')).toBe(false)
    })

    test('a named accessor reads through the property', () => {
        const customer = new Customer({ name: 'ana' })

        expect(customer.name).toBe('ANA')
        expect(customer.getAttributes().name).toBe('ana')
        expect(customer.toArray()).toMatchObject({ name: 'ANA', greeting: 'Hi ANA' })
    })

    test('setting a get-only accessor stores the value as it is', () => {
        const customer = new Customer()
        customer.name = 'budi'

        expect(customer.getAttributes().name).toBe('budi')
        expect(Object.hasOwn(customer, 'name')).toBe(false)
    })

    test('object results and shouldCache are cached', () => {
        const customer = new Customer({ settings: '{"theme":"dark"}' })

        expect(customer.getAttribute('settings')).toBe(customer.getAttribute('settings'))
        expect(customer.getAttribute('counter')).toBe(customer.getAttribute('counter'))
    })

    test('a subclass override without the decorator is a plain method', () => {
        const vip = new VipCustomer({ name: 'ana' })

        expect(vip.getAttribute('name')).toBe('ana')
        expect(vip.getMutatedAttributes()).not.toContain('name')
        expect(new Customer().getMutatedAttributes().sort()).toEqual(['counter', 'greeting', 'name', 'settings'])
    })

    test('@attribute refuses static and private methods', () => {
        expect(() => {
            class Broken extends Model {
                @attribute static nope() { return Attribute.get(() => 1) }
            }
            return Broken
        }).toThrow(TypeError)
    })
})

describe('dates', () => {
    test('timestamps read as ZonedDateTime and serialize like Laravel', async () => {
        const [customer] = await Customer.all()

        expect(customer!.getAttribute('created_at')).toBeInstanceOf(temporal.ZonedDateTime)
        expect(customer!.toArray().created_at).toBe('2026-12-20T14:18:26.000000Z')
    })

    test('bindings write Temporal and Date values in the grammar format', async () => {
        await DB.connection('attributes-offline').table('t').where('at', temporal.ZonedDateTime.from('2026-12-20T21:18:26[Asia/Jakarta]')).get()

        expect(DB.connection('attributes-offline').prepareBindings([
            temporal.Instant.from('2026-12-20T14:18:26Z'),
            temporal.PlainDate.from('2026-12-20'),
            new Date('2026-12-20T14:18:26Z'),
        ])).toEqual(['2026-12-20 14:18:26', '2026-12-20 00:00:00', '2026-12-20 14:18:26'])
    })

    test('pluck applies casts, accessors and dates', async () => {
        expect([...await Customer.pluck('price')]).toEqual([12.5])
        expect([...await Customer.pluck('name')]).toEqual(['ANA'])
        expect((await Customer.pluck('created_at'))[0]).toBeInstanceOf(temporal.ZonedDateTime)

        const byId = await Customer.pluck('name', 'id')
        expect(byId).toBeInstanceOf(KObject)
        expect(byId.toJSON()).toEqual({ 1: 'ANA' })
    })
})

describe("JSON paths with '.'", () => {
    class Settings extends Model {
        static override table = 'settings'
        static override casts = { options: 'array' }
        static override guarded = ['secret']
    }

    test("setAttribute, fill and property assignment write inside the JSON column", () => {
        const model = new Settings()
        model.setAttribute('options.theme.dark', true)
        model.fill({ 'options.lang': 'id' })
        ;(model as unknown as Record<string, unknown>)['options.size'] = 2

        expect(model.getAttributes()).toEqual({ options: '{"theme":{"dark":true},"lang":"id","size":2}' })
    })

    test("a path is guarded with its column", () => {
        const model = new Settings().fill({ 'secret.admin': true, 'options.a': 1 })

        expect(model.getAttributes()).toEqual({ options: '{"a":1}' })
        expect(model.isGuarded('secret.admin')).toBe(true)
    })
})
