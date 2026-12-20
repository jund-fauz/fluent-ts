#!/usr/bin/env bun
import { parseArgs } from "node:util"
import { makeModel } from "./Console/makeModel.ts"

const usage = `Usage: fluent make:model <Name> [options]

Options:
  --table <name>  Table name, when it is not the default (snake_case plural of the model name)
  --dir <path>    Output directory (default: src/Models)
  --force         Overwrite an existing file
  -h, --help      Show this help`

try {
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            table: { type: 'string' },
            dir: { type: 'string', default: 'src/Models' },
            force: { type: 'boolean' },
            help: { type: 'boolean', short: 'h' },
        },
    })
    const [command, name, ...rest] = positionals

    if (values.help || command === undefined) {
        console.log(usage)
    } else if (command !== 'make:model') {
        throw new Error(`Unknown command "${command}"\n\n${usage}`)
    } else if (name === undefined || rest.length > 0) {
        throw new Error(`make:model needs exactly one model name\n\n${usage}`)
    } else {
        console.log(`Created ${await makeModel(name, values)}`)
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
}
