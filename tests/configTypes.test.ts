import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

describe('fluent config:types', () => {
    let dir: string

    beforeEach(async () => {
        dir = await mkdtemp(join(tmpdir(), 'fluent-ts-'))
    })

    afterEach(async () => {
        await rm(dir, { recursive: true })
    })

    function fluent(...args: string[]) {
        const { exitCode, stdout, stderr } = Bun.spawnSync([
            process.execPath, join(import.meta.dir, '../src/cli.ts'), 'config:types', ...args,
        ], { cwd: dir })

        return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() }
    }

    test('--plain declares returnPlainObject: true in src/fluent.d.ts', async () => {
        expect(fluent('--plain').exitCode).toBe(0)
        expect(await readFile(join(dir, 'src/fluent.d.ts'), 'utf8')).toBe(`// Written by \`fluent config:types --plain\`. Keep it in step with the returnPlainObject option
// of DB.addConnection: TypeScript cannot read runtime options, so result types follow this file.
import "fluent-ts"

declare module "fluent-ts" {
    interface FluentConfig {
        returnPlainObject: true
    }
}
`)
    })

    test('--mixed declares boolean, --path picks the file', async () => {
        expect(fluent('--mixed', '--path', 'types/fluent.d.ts').exitCode).toBe(0)
        expect(await readFile(join(dir, 'types/fluent.d.ts'), 'utf8')).toContain('returnPlainObject: boolean')
    })

    test('overwrites only with --force', async () => {
        const path = join(dir, 'fluent.d.ts')
        await writeFile(path, 'mine')

        const refused = fluent('--plain', '--path', 'fluent.d.ts')
        expect(refused.exitCode).toBe(1)
        expect(refused.stderr).toContain('already exists')
        expect(await readFile(path, 'utf8')).toBe('mine')

        expect(fluent('--mixed', '--path', 'fluent.d.ts', '--force').exitCode).toBe(0)
        expect(await readFile(path, 'utf8')).toContain('returnPlainObject: boolean')
    })

    test.each([[[]], [['--plain', '--mixed']], [['extra', '--plain']]])('needs exactly one mode: %p', args => {
        const { exitCode, stderr } = fluent(...args)
        expect(exitCode).toBe(1)
        expect(stderr).toContain('exactly one of --plain or --mixed')
    })
})
