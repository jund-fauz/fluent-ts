/** Laravel's `Hasher` contract, what the `hashed` cast needs. */
export interface Hasher {
    make(value: string): string
    check(value: string, hashed: string): boolean
    /** PHP's `password_get_info($value)['algo'] !== null`: the value is already a hash. */
    isHashed(value: string): boolean
    /** Whether the hash was made with this hasher's algorithm and options no stronger than its own. */
    verifyConfiguration(value: string): boolean
}

export type HashDriver = 'bcrypt' | 'argon' | 'argon2id'

export type HasherOptions = { rounds?: number; memory?: number; time?: number; threads?: number }

type HashInfo = { algo: 'bcrypt' | 'argon2i' | 'argon2id'; cost?: number; memory?: number; time?: number; threads?: number }

/** PHP's `password_get_info`: the algorithm and options of a hash, or `null` when it is not one. */
export function hashInfo(value: string): HashInfo | null {
    const bcrypt = /^\$2y\$(\d{2})\$[./A-Za-z0-9]{53}$/.exec(value)

    if (bcrypt !== null) {
        return { algo: 'bcrypt', cost: Number(bcrypt[1]) }
    }

    const argon = /^\$(argon2id?)\$v=\d+\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(value)

    return argon === null ? null : { algo: argon[1] as 'argon2i' | 'argon2id', memory: Number(argon[2]), time: Number(argon[3]), threads: Number(argon[4]) }
}

/**
 * Laravel's `HashManager` with its default settings (`config/hashing.php`): bcrypt with 12 rounds, or
 * argon (`argon2i`) / `argon2id` with 65536 KiB memory, 4 iterations and 1 thread. Hashes are written
 * like PHP's `password_hash` (bcrypt as `$2y$`), so Laravel can check them and the other way round.
 * Runs on `Bun.password` (decision 0016); on another runtime set a hasher with `Model.hashUsing`.
 */
export class BunHasher implements Hasher {
    readonly rounds: number
    readonly memory: number
    readonly time: number
    readonly threads: number

    constructor(readonly driver: HashDriver = 'bcrypt', options: HasherOptions = {}) {
        this.rounds = options.rounds ?? 12
        this.memory = options.memory ?? 65536
        this.time = options.time ?? 4
        this.threads = options.threads ?? 1
    }

    /** Laravel's environment: `HASH_DRIVER` and `BCRYPT_ROUNDS`. */
    static fromEnv(env: Record<string, string | undefined> = process.env): BunHasher {
        const driver = (env.HASH_DRIVER || 'bcrypt') as HashDriver

        if (!['bcrypt', 'argon', 'argon2id'].includes(driver)) {
            throw new RangeError(`Driver [${driver}] not supported.`)
        }

        return new BunHasher(driver, { rounds: env.BCRYPT_ROUNDS ? Number(env.BCRYPT_ROUNDS) : undefined })
    }

    make(value: string): string {
        const password = this.password()

        if (this.driver === 'bcrypt') {
            // Bun writes the `$2b$` prefix; PHP and Laravel write `$2y$`, the same algorithm.
            return password.hashSync(value, { algorithm: 'bcrypt', cost: this.rounds }).replace(/^\$2b\$/, '$2y$')
        }

        return password.hashSync(value, { algorithm: this.algorithm(), memoryCost: this.memory, timeCost: this.time })
    }

    check(value: string, hashed: string): boolean {
        return hashed !== '' && this.password().verifySync(value, hashed)
    }

    isHashed(value: string): boolean {
        return hashInfo(value) !== null
    }

    /** Laravel's `verifyConfiguration`: the same algorithm, and options not above this hasher's. */
    verifyConfiguration(value: string): boolean {
        const info = hashInfo(value)

        if (info === null) {
            return false
        }

        if (this.driver === 'bcrypt') {
            return info.algo === 'bcrypt' && info.cost! <= this.rounds
        }

        return info.algo === this.algorithm() && info.memory! <= this.memory && info.time! <= this.time && info.threads! <= this.threads
    }

    protected algorithm(): 'argon2i' | 'argon2id' {
        return this.driver === 'argon2id' ? 'argon2id' : 'argon2i'
    }

    protected password(): typeof Bun.password {
        if (typeof Bun === 'undefined') {
            throw new Error('The hashed cast needs Bun.password; on another runtime set a hasher with Model.hashUsing().')
        }

        return Bun.password
    }
}
