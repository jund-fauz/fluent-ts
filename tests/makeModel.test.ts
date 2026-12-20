import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { tableName } from "../src/Console/makeModel.ts"

test.each([
    ['User', 'users'],
    ['BlogPost', 'blog_posts'],
    ['Category', 'categories'],
    ['APIKey', 'a_p_i_keys'],
    ['Person', 'people'],
    ['SalesPerson', 'sales_people'],
    ['Child', 'children'],
    ['Mouse', 'mice'],
    ['News', 'news'],
    ['UserData', 'user_data'],
])('tableName %s -> %s', (model, table) => {
    expect(tableName(model)).toBe(table)
})

describe('fluent make:model', () => {
    let dir: string

    beforeEach(async () => {
        dir = await mkdtemp(join(tmpdir(), 'fluent-ts-'))
    })

    afterEach(async () => {
        await rm(dir, { recursive: true })
    })

    function fluent(...args: string[]) {
        const { exitCode, stdout, stderr } = Bun.spawnSync([
            process.execPath, join(import.meta.dir, '../src/cli.ts'), ...args,
        ], { cwd: dir })

        return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() }
    }

    test('creates the model in src/Models', async () => {
        expect(fluent('make:model', 'SalesPerson').exitCode).toBe(0)
        expect(await readFile(join(dir, 'src/Models/SalesPerson.ts'), 'utf8')).toBe(`import { Model } from "fluent-ts"

export class SalesPerson extends Model {
    declare id: number
}
`)
    })

    test('honours --table and --dir', async () => {
        fluent('make:model', 'Siswa', '--table', 'siswa', '--dir', 'models')

        expect(await readFile(join(dir, 'models/Siswa.ts'), 'utf8')).toContain('table = "siswa"')
    })

    test('overwrites only with --force', async () => {
        const path = join(dir, 'User.ts')
        await writeFile(path, 'mine')

        const refused = fluent('make:model', 'User', '--dir', '.')
        expect(refused.exitCode).toBe(1)
        expect(refused.stderr).toContain('use --force')
        expect(await readFile(path, 'utf8')).toBe('mine')

        expect(fluent('make:model', 'User', '--dir', '.', '--force').exitCode).toBe(0)
        expect(await readFile(path, 'utf8')).toContain('class User')
    })

    test.each([['../Evil'], ['user'], ['Blog-Post']])('rejects the name %s', async name => {
        expect(fluent('make:model', name).exitCode).toBe(1)
        expect(await readdir(dir)).toEqual([])
    })

    test('fails on an unknown command or a missing name', () => {
        expect(fluent('nope').exitCode).toBe(1)
        expect(fluent('make:model').exitCode).toBe(1)
    })
})
