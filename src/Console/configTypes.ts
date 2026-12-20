import { mkdir, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"

/** `plain` when every connection sets `returnPlainObject`, `mixed` when only some do. */
export type ResultMode = 'plain' | 'mixed'

export type ConfigTypesOptions = {
    path: string
    force?: boolean
}

/** Writes the `FluentConfig` declaration (decision 0014) and returns its path. */
export async function configTypes(mode: ResultMode, { path, force }: ConfigTypesOptions): Promise<string> {
    await mkdir(resolve(dirname(path)), { recursive: true })

    try {
        await writeFile(path, configTypesSource(mode), { flag: force ? 'w' : 'wx' })
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
            throw new Error(`${path} already exists, use --force to overwrite it`)
        }

        throw error
    }

    return path
}

export function configTypesSource(mode: ResultMode): string {
    return `// Written by \`fluent config:types --${mode}\`. Keep it in step with the returnPlainObject option
// of DB.addConnection: TypeScript cannot read runtime options, so result types follow this file.
import "fluent-ts"

declare module "fluent-ts" {
    interface FluentConfig {
        returnPlainObject: ${mode === 'plain' ? 'true' : 'boolean'}
    }
}
`
}
