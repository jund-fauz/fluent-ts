import { mkdir, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { Str } from "../Support/Str.ts"

export type MakeModelOptions = {
    dir: string
    table?: string
    force?: boolean
}

/** Creates the model file and returns its path. */
export async function makeModel(name: string, { dir, table, force }: MakeModelOptions): Promise<string> {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) {
        throw new Error(`Invalid model name "${name}", use PascalCase such as BlogPost`)
    }

    const path = join(dir, `${name}.ts`)

    // Bun on Windows throws EEXIST for mkdir("."), an absolute path works.
    await mkdir(resolve(dir), { recursive: true })

    try {
        await writeFile(path, modelSource(name, table), { flag: force ? 'w' : 'wx' })
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
            throw new Error(`${path} already exists, use --force to overwrite it`)
        }

        throw error
    }

    return path
}

/** The table Eloquent derives for a model, `BlogPost` becomes `blog_posts`. */
export function tableName(model: string): string {
    return Str.snake(Str.pluralStudly(model))
}

/** Like Laravel's stub, the table is only written when it is not the default. */
function modelSource(name: string, table?: string): string {
    const tableLine = table === undefined || table === tableName(name)
        ? ''
        : `    static override table = ${JSON.stringify(table)}\n\n`

    return `import { Model } from "fluent-ts"

export class ${name} extends Model {
${tableLine}    declare id: number
}
`
}
