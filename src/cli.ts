#!/usr/bin/env bun
import { parseArgs } from "node:util"
import { configTypes } from "./Console/configTypes.ts"
import { makeModel } from "./Console/makeModel.ts"

const usage = `Usage:
  fluent make:model <Name> [options]
  fluent config:types --plain|--mixed [options]

make:model options:
  --table <name>  Table name, when it is not the default (snake_case plural of the model name)
  --dir <path>    Output directory (default: src/Models)

config:types options (result types for the returnPlainObject option):
  --plain         Every connection sets returnPlainObject: lists are T[], keyed results plain objects
  --mixed         Only some connections set it: results are Collection | T[] and KObject | plain object
  --path <file>   Declaration file to write (default: src/fluent.d.ts)

Common options:
  --force         Overwrite an existing file
  -h, --help      Show this help`

try {
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            table: { type: 'string' },
            dir: { type: 'string', default: 'src/Models' },
            plain: { type: 'boolean' },
            mixed: { type: 'boolean' },
            path: { type: 'string', default: 'src/fluent.d.ts' },
            force: { type: 'boolean' },
            help: { type: 'boolean', short: 'h' },
        },
    })
    const [command, name, ...rest] = positionals

    if (values.help || command === undefined) {
        console.log(usage)
    } else if (command === 'make:model') {
        if (name === undefined || rest.length > 0) {
            throw new Error(`make:model needs exactly one model name\n\n${usage}`)
        }

        console.log(`Created ${await makeModel(name, values)}`)
    } else if (command === 'config:types') {
        if (name !== undefined || values.plain === values.mixed) {
            throw new Error(`config:types needs exactly one of --plain or --mixed\n\n${usage}`)
        }

        console.log(`Created ${await configTypes(values.plain ? 'plain' : 'mixed', values)}`)
    } else {
        throw new Error(`Unknown command "${command}"\n\n${usage}`)
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
}
