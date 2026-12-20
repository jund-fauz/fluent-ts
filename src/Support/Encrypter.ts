import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto"

export type Cipher = 'aes-128-cbc' | 'aes-256-cbc' | 'aes-128-gcm' | 'aes-256-gcm'

const ciphers: Record<Cipher, { size: number; ivLength: number; aead: boolean }> = {
    'aes-128-cbc': { size: 16, ivLength: 16, aead: false },
    'aes-256-cbc': { size: 32, ivLength: 16, aead: false },
    'aes-128-gcm': { size: 16, ivLength: 12, aead: true },
    'aes-256-gcm': { size: 32, ivLength: 12, aead: true },
}

/** Laravel's `DecryptException`. */
export class DecryptException extends Error {
    override name = 'DecryptException'
}

/** Laravel's `MissingAppKeyException`. */
export class MissingAppKeyException extends Error {
    override name = 'MissingAppKeyException'

    constructor(message = 'No application encryption key has been specified.') {
        super(message)
    }
}

type Payload = { iv: string; value: string; mac: string; tag?: string }

/** A key as Laravel's config writes it: `base64:...`, or the raw key. */
function parseKey(key: string | Uint8Array): Buffer {
    if (typeof key !== 'string') {
        return Buffer.from(key)
    }

    return key.startsWith('base64:') ? Buffer.from(key.slice(7), 'base64') : Buffer.from(key, 'utf8')
}

/**
 * Laravel's `Illuminate\Encryption\Encrypter`, with the same payload, so values encrypted by Laravel can
 * be read here and the other way round: base64 of `{"iv","value","mac","tag"}`, AES-CBC with an
 * HMAC-SHA256 `mac`, or AES-GCM with a `tag`. Only strings (`encryptString`); Laravel's `encrypt` with
 * PHP `serialize` has no JavaScript counterpart.
 */
export class Encrypter {
    readonly key: Buffer
    readonly cipher: Cipher
    readonly previousKeys: Buffer[]

    constructor(key: string | Uint8Array, cipher: string = 'aes-256-cbc', previousKeys: (string | Uint8Array)[] = []) {
        const name = cipher.toLowerCase() as Cipher

        if (!(name in ciphers)) {
            throw new RangeError(`Unsupported cipher. Supported ciphers are: ${Object.keys(ciphers).join(', ')}.`)
        }

        this.cipher = name
        this.key = parseKey(key)
        this.previousKeys = previousKeys.map(parseKey)

        for (const each of [this.key, ...this.previousKeys]) {
            if (each.length !== ciphers[name].size) {
                throw new RangeError(`Unsupported cipher or incorrect key length. Supported ciphers are: ${Object.keys(ciphers).join(', ')}.`)
            }
        }
    }

    /** Laravel's encrypter from the environment: `APP_KEY`, `APP_PREVIOUS_KEYS` (comma-separated) and `APP_CIPHER`. */
    static fromEnv(env: Record<string, string | undefined> = process.env): Encrypter {
        const key = env.APP_KEY

        if (key === undefined || key === '') {
            throw new MissingAppKeyException()
        }

        const previous = (env.APP_PREVIOUS_KEYS ?? '').split(',').map(each => each.trim()).filter(each => each !== '')

        return new Encrypter(key, env.APP_CIPHER ?? 'aes-256-cbc', previous)
    }

    /** A random key for `cipher`, as `base64:...` like `php artisan key:generate`. */
    static generateKey(cipher: Cipher = 'aes-256-cbc'): string {
        return `base64:${randomBytes(ciphers[cipher].size).toString('base64')}`
    }

    encryptString(value: string): string {
        const { ivLength, aead } = ciphers[this.cipher]
        const iv = randomBytes(ivLength)
        const cipher = createCipheriv(this.cipher, this.key, iv)
        const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]).toString('base64')
        const tag = aead ? (cipher as unknown as { getAuthTag(): Buffer }).getAuthTag().toString('base64') : ''
        const ivText = iv.toString('base64')
        const payload: Payload = { iv: ivText, value: encrypted, mac: aead ? '' : this.hash(ivText, encrypted, this.key), tag }

        return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
    }

    decryptString(payload: string): string {
        const data = this.getJsonPayload(payload)
        const { aead } = ciphers[this.cipher]
        let failure = 'The MAC is invalid.'

        for (const key of [this.key, ...this.previousKeys]) {
            if (!aead && !this.validMac(data, key)) {
                continue
            }

            try {
                const decipher = createDecipheriv(this.cipher, key, Buffer.from(data.iv, 'base64'))

                if (aead) {
                    (decipher as unknown as { setAuthTag(tag: Buffer): void }).setAuthTag(Buffer.from(data.tag ?? '', 'base64'))
                }

                return Buffer.concat([decipher.update(data.value, 'base64'), decipher.final()]).toString('utf8')
            } catch {
                failure = 'Could not decrypt the data.'
            }
        }

        throw new DecryptException(failure)
    }

    getKey(): Buffer {
        return this.key
    }

    getPreviousKeys(): Buffer[] {
        return this.previousKeys
    }

    protected hash(iv: string, value: string, key: Buffer): string {
        return createHmac('sha256', key).update(iv + value).digest('hex')
    }

    protected validMac(payload: Payload, key: Buffer): boolean {
        const expected = Buffer.from(this.hash(payload.iv, payload.value, key))
        const actual = Buffer.from(payload.mac)

        return expected.length === actual.length && timingSafeEqual(expected, actual)
    }

    protected getJsonPayload(payload: string): Payload {
        let data: unknown

        try {
            data = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'))
        } catch {
            throw new DecryptException('The payload is invalid.')
        }

        const { ivLength, aead } = ciphers[this.cipher]
        const valid = typeof data === 'object' && data !== null
            && ['iv', 'value', 'mac'].every(key => typeof (data as Record<string, unknown>)[key] === 'string')
            && Buffer.from((data as Payload).iv, 'base64').length === ivLength
            && (!aead || typeof (data as Payload).tag === 'string')

        if (!valid) {
            throw new DecryptException('The payload is invalid.')
        }

        return data as Payload
    }
}
