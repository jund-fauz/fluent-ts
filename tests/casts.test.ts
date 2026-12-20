/// <reference lib="esnext.temporal" />
import { describe, expect, test } from "bun:test"
import { KArray, KObject } from "@jund-fauz/j-kompact"
import { AsArrayObject, AsCollection, Attribute, attribute, DB, Encrypter, formatDate, Model, setTimezone, temporal } from "fluent-ts"
import laravel from "./fixtures/laravel-casts.json"
import { fakeDriver } from "./fakeDriver.ts"

/**
 * The same scenarios as `tests/fixtures/laravel-casts.php`, whose output from Eloquent 12.77.0 is
 * `laravel-casts.json` (decision 0018). Each value is normalized the way the PHP script does.
 */
DB.addConnection(fakeDriver('sqlite'), 'casts-offline')
Model.encryptUsing(new Encrypter('base64:MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=', 'aes-256-cbc'))

enum Status { Active = 'active', Banned = 'banned' }
enum Level { Low = 1, High = 2 }

const now = temporal.ZonedDateTime.from('2026-12-20T14:18:26.123456+00:00[UTC]')

class Probe extends Model {
    static override connection = 'casts-offline'
    static override table = 'probes'
    static override guarded: string[] = []
    static override casts = {
        i: 'int', f: 'float', d2: 'decimal:2', d0: 'decimal:0', b: 'bool', s: 'string',
        arr: 'array', obj: 'object', col: 'collection', dt: 'datetime', dd: 'date',
        df: 'datetime:Y-m-d', dfx: 'datetime:D, d M Y H:i', ts: 'timestamp', enc: 'encrypted', enca: 'encrypted:array',
        st: Status, lv: Level, ac: AsCollection, ao: AsArrayObject,
        pw: 'hashed', meta: 'array', uni: 'json:unicode',
    }

    declare first: string | null
    declare full_name: string

    @attribute protected fullName() {
        return Attribute.make({
            get: (_value, attributes) => `${attributes.first ?? ''} ${attributes.last ?? ''}`.trim(),
            set: (value: string) => ({ first: value.split(' ')[0], last: value.split(' ')[1] ?? '' }),
        })
    }

    @attribute('first') protected firstAttribute() {
        return Attribute.make({
            get: (value: string | null) => (value === null ? null : value.charAt(0).toUpperCase() + value.slice(1)),
            set: (value: string) => value.toLowerCase(),
        })
    }

    override freshTimestamp() {
        return now
    }
}

const enumKeys = new Set(['st', 'lv'])

/** The PHP script's `norm`: tagged dates, enums, collections and objects. */
function norm(value: unknown, key?: string): unknown {
    if (typeof value === 'number' && Number.isNaN(value)) return 'NAN'
    if (value === Infinity) return 'INF'
    if (value === -Infinity) return '-INF'
    if (key !== undefined && enumKeys.has(key) && value !== null) return { enum: value }
    if (value instanceof temporal.ZonedDateTime) return { date: formatDate(value, 'Y-m-d\\TH:i:s.uP') }
    if (value instanceof KArray) return { collection: [...value] }
    if (value instanceof KObject) return { collection: value.toJSON() }
    if (key === 'obj' && typeof value === 'object' && value !== null) return { object: value }
    if (Array.isArray(value)) return value.map(each => norm(each))
    return value
}

function thrown(error: unknown): { throws: string } {
    const name = error instanceof Error ? error.constructor.name : String(error)
    // PHP's names for the errors fluent-ts throws: ValueError and MathException are RangeError here.
    return { throws: name }
}

const raw = (key: string, value: unknown) => new Probe().setRawAttributes({ [key]: value }, true)
const get = (key: string, value: unknown) => { try { return norm(raw(key, value).getAttribute(key), key) } catch (error) { return thrown(error) } }
const arr = (key: string, value: unknown) => { try { return norm(raw(key, value).toArray()[key] ?? null) } catch (error) { return thrown(error) } }
const store = (key: string, value: unknown) => { try { const m = new Probe(); m.setAttribute(key, value); return norm(m.getAttributes()[key] ?? null) } catch (error) { return thrown(error) } }
const dirty = (key: string, value: unknown, next: unknown) => { const m = raw(key, value); m.setAttribute(key, next); return m.isDirty(key) }

const ours: Record<string, unknown> = {}
for (const [i, v] of ['12abc', '1e3', 1.9, true, '-3.7', 'abc', null, ' 42 '].entries()) ours[`get int ${i}`] = get('i', v)
for (const [i, v] of ['1.5', 'Infinity', 'NaN', 'abc', true, '1e-3'].entries()) ours[`get float ${i}`] = get('f', v)
for (const [i, v] of ['1.005', 1.005, '2.675', '-0.005', '1e-7', '999.995', 3, '0.125', '-1.5', '12', '-0.004'].entries()) ours[`get decimal2 ${i}`] = get('d2', v)
for (const [i, v] of ['2.5', '-2.5', '0.49'].entries()) ours[`get decimal0 ${i}`] = get('d0', v)
ours['get decimal invalid'] = get('d2', 'abc')
for (const [i, v] of ['0', '', 'false', '0.0', 0, 1, 'abc', ' '].entries()) ours[`get bool ${i}`] = get('b', v)
for (const [i, v] of [true, false, 12, 1.5, 0.1 + 0.2].entries()) ours[`get string ${i}`] = get('s', v)
for (const [i, v] of ['{"a":1}', 'invalid', '[1,2]', 'null'].entries()) ours[`get array ${i}`] = get('arr', v)
ours['get object'] = get('obj', '{"a":{"b":2}}')
ours['get collection list'] = get('col', '[1,2]')
for (const [i, v] of ['2026-12-20 14:18:26', '2026-12-20', '2026-12-20T21:18:26+07:00', 1797776306, '1797776306'].entries()) ours[`get datetime ${i}`] = get('dt', v)
ours['get date'] = get('dd', '2026-12-20 14:18:26')
ours['get timestamp'] = get('ts', '2026-12-20 14:18:26')
ours['get enum string'] = get('st', 'active')
ours['get enum int from string'] = get('lv', '2')
ours['get enum invalid'] = get('st', 'nope')
ours['get created_at'] = get('created_at', '2026-12-20 14:18:26')
ours['get accessor virtual'] = norm(new Probe().setRawAttributes({ first: 'jundi', last: 'x' }, true).full_name)
ours['get accessor column'] = get('first', 'jundi')
ours['get missing accessor value'] = get('first', null)

ours['array datetime'] = arr('dt', '2026-12-20 14:18:26')
ours['array date'] = arr('dd', '2026-12-20 14:18:26')
ours['array custom date'] = arr('df', '2026-12-20 14:18:26')
ours['array custom format'] = arr('dfx', '2026-12-20 14:18:26')
ours['array created_at'] = arr('created_at', '2026-12-20 14:18:26')
ours['array decimal'] = arr('d2', '1.005')
ours['array enum'] = arr('st', 'banned')
ours['array collection'] = arr('col', '{"a":1}')
ours['array as collection'] = arr('ac', '[1,2]')
ours['array accessor column'] = arr('first', 'jundi')
ours['array bool'] = arr('b', '0')
ours['array encrypted'] = arr('enc', new Probe().setAttribute('enc', 'secret').getAttributes().enc)

ours['store datetime from Carbon'] = store('dt', temporal.ZonedDateTime.from('2026-12-20T21:18:26[Asia/Jakarta]'))
ours['store datetime from string'] = store('dt', '2026-12-20T21:18:26+07:00')
ours['store datetime from timestamp'] = store('dt', 1797776306)
ours['store custom date'] = store('df', '2026-12-20 14:18:26')
ours['store array'] = store('arr', { a: 1, b: [1, 2] })
ours['store int is not cast'] = store('i', '12abc')
ours['store enum'] = store('st', Status.Banned)
ours['store enum value'] = store('lv', 2)
ours['store enum invalid'] = store('st', 'nope')
ours['store mutator'] = store('first', 'JUNDI')
ours['store multi mutator'] = (() => { const m = new Probe(); m.full_name = 'Jun Di'; return m.getAttributes() })()
ours['store as collection'] = store('ac', { x: 1 })

ours['dirty int same'] = dirty('i', '1', 1)
ours['dirty int different'] = dirty('i', '1', 2)
ours['dirty float epsilon'] = dirty('f', '0.3', 0.1 + 0.2)
ours['dirty bool same'] = dirty('b', 0, false)
ours['dirty decimal same'] = dirty('d2', '1.50', '1.5')
ours['dirty datetime same'] = dirty('dt', '2026-12-20 14:18:26', '2026-12-20T21:18:26+07:00')
ours['dirty array reordered'] = dirty('arr', '{"a":1,"b":2}', { b: 2, a: 1 })
ours['dirty collection same'] = dirty('col', '{"a":1}', { a: 1 })
ours['dirty string number'] = dirty('s', '1', 1)
ours['dirty uncast numeric'] = dirty('plain', '1.0', 1)
ours['dirty encrypted same'] = (() => { const m = new Probe().setAttribute('enc', 'x'); m.syncOriginal(); m.setAttribute('enc', 'x'); return m.isDirty('enc') })()

ours['inplace as collection'] = (() => {
    const m = raw('ac', '[1]')
    ;(m.getAttribute('ac') as KArray<number>).push(2)
    return [m.getAttributes().ac, m.isDirty('ac')]
})()
ours['inplace as array object'] = (() => {
    const m = raw('ao', '{"a":1}')
    ;(m.getAttribute('ao') as Record<string, number>).b = 2
    return [m.getAttributes().ao, m.isDirty('ao')]
})()
ours['inplace array cast is lost'] = (() => {
    const m = raw('arr', '{"a":1}')
    ;(m.getAttribute('arr') as Record<string, number>).b = 2
    return [m.getAttributes().arr, m.isDirty('arr')]
})()

const full = () => new Probe().setRawAttributes({ id: '5', first: 'jundi', last: 'x', secret: 's', created_at: '2026-12-20 14:18:26', b: '1' }, true)
ours['toArray full'] = full().toArray()
ours['toArray hidden'] = full().setHidden(['secret', 'last']).toArray()
ours['toArray visible'] = full().setVisible(['first', 'id']).toArray()
ours['toArray appends'] = full().setAppends(['full_name']).toArray()
ours['toArray appends hidden'] = full().setAppends(['full_name']).setHidden(['full_name']).toArray()
ours['toArray makeVisible with visible'] = full().setVisible(['id']).setHidden(['first']).makeVisible('first').getVisible()
ours['json'] = JSON.stringify(full())
ours['getOriginal cast'] = norm(full().getOriginal('b'))
ours['getRawOriginal'] = full().getRawOriginal('b')
ours['id cast'] = norm(full().getAttribute('id'))
ours['freshTimestampString'] = full().freshTimestampString()
ours['fromDateTime date only'] = full().fromDateTime('2026-12-20')
ours['serialize now'] = new Probe().setRawAttributes({ created_at: now }, true).toArray().created_at

// hashed (bcrypt, 12 rounds), JSON paths (`meta.a` here, `meta->a` in Laravel) and the app time zone.
const bcrypt = (cost: number) => Bun.password.hashSync('x', { algorithm: 'bcrypt', cost }).replace(/^\$2b\$/, '$2y$')
ours['hashed plain'] = (() => { const h = store('pw', 'secret') as string; return [h.slice(0, 7), Bun.password.verifySync('secret', h)] })()
ours['hashed kept'] = (() => { const h = bcrypt(10); return store('pw', h) === h })()
ours['hashed stronger'] = store('pw', bcrypt(13))
ours['hashed argon'] = store('pw', Bun.password.hashSync('x', { algorithm: 'argon2id' }))
ours['hashed null'] = store('pw', null)
const fill = (stored: string | null, key: string, value: unknown) => {
    const m = new Probe().setRawAttributes(stored === null ? {} : { meta: stored }, true)
    m.setAttribute(key, value)
    return m.getAttributes().meta
}
ours['json path new'] = fill(null, 'meta.a.b', 1)
ours['json path existing'] = fill('{"a":1,"c":"x/y é"}', 'meta.a', 2)
ours['json path scalar step'] = fill('{"a":5}', 'meta.a.b', 1)
ours['json path list index'] = fill('[1,2]', 'meta.0', 9)
ours['json path new list'] = fill(null, 'meta.0', 'x')
ours['json path array value'] = fill('{"a":1}', 'meta.tags', ['x', 'y/z'])
ours['json path fill'] = (() => { const m = new Probe(); m.fill({ 'meta.a': true }); return m.getAttributes() })()
ours['json path encrypted'] = (() => {
    const m = new Probe().mergeCasts({ meta: 'encrypted:array' })
    m.setAttribute('meta', { a: 1 })
    m.setAttribute('meta.b', 2)
    return m.getAttribute('meta')
})()
ours['store json escapes'] = store('arr', { u: 'https://x/é' })
ours['store json unicode'] = store('uni', { u: 'https://x/é' })
ours['get json unicode'] = get('uni', '{"u":"é"}')
setTimezone('Asia/Jakarta')
ours['tz get datetime'] = get('dt', '2026-12-20 14:18:26')
ours['tz get date'] = get('dd', '2026-12-20')
ours['tz get created_at'] = get('created_at', '2026-12-20 14:18:26')
ours['tz get timestamp number'] = get('dt', 1797776306)
ours['tz get zulu'] = get('dt', '2026-12-20T14:18:26Z')
ours['tz array datetime'] = arr('dt', '2026-12-20 14:18:26')
ours['tz store timestamp number'] = store('dt', 1797776306)
ours['tz store zulu'] = store('dt', '2026-12-20T14:18:26Z')
ours['tz timestamp cast'] = get('ts', '2026-12-20 14:18:26')
ours['tz dirty same instant other offset'] = dirty('dt', '2026-12-20 21:18:26', '2026-12-20T14:18:26Z')
setTimezone('UTC')

/** Where fluent-ts throws a JavaScript error for PHP's: `ValueError` and brick/math's `MathException` are `RangeError`. */
const errorNames: Record<string, string> = { ValueError: 'RangeError', MathException: 'RangeError', RuntimeException: 'Error' }

function expected(value: unknown): unknown {
    if (typeof value === 'object' && value !== null && 'throws' in value) {
        const name = (value as { throws: string }).throws
        return { throws: errorNames[name] ?? name }
    }

    return value
}

describe('casts, accessors and serialization match Eloquent 12.77.0', () => {
    test('every Laravel scenario has a fluent-ts counterpart', () => {
        expect(Object.keys(ours).sort()).toEqual(Object.keys(laravel).sort())
    })

    test.each(Object.keys(laravel))('%s', key => {
        expect(ours[key]).toEqual(expected((laravel as Record<string, unknown>)[key]))
    })
})
