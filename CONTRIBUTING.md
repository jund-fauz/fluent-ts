# Contributing to fluent-ts

[Bahasa Indonesia](CONTRIBUTING.id.md)

Thank you for helping improve fluent-ts. Bug reports, feature ideas and pull requests are all welcome.

## Reporting bugs

A good bug report lets someone else see the problem without guessing. Please include:

- the smallest code that shows the bug, including the model and the query;
- what you expected, and what happened instead (the full error message or the SQL from `toSql()`);
- the database (SQLite, MariaDB, MySQL or PostgreSQL) and its version;
- the runtime and its version (bun, Node.js or Deno), and the fluent-ts version.

If the bug is a difference from Laravel, say what Eloquent does for the same code. Search the
[existing issues](https://github.com/jund-fauz/fluent-ts/issues) first; if someone has already reported it,
add your details there.

## Suggesting features

Start with the problem you want to solve, then show the code you would like to write. fluent-ts follows
Eloquent, so a link to the Laravel documentation for the feature helps a lot.

## Pull requests

**Open an issue first for anything that adds or changes public API**: a new method, option, class or
default. The maintainer approves every public name, so agreeing on the name before you write the code saves
you a rewrite. Bug fixes, tests and documentation can go straight to a pull request.

### Setup

You need [bun](https://bun.sh). It is tested on bun 1.4.

```bash
bun install
bun test             # SQLite tests run with no setup
bun run typecheck    # tsc for the main project and the FluentConfig fixtures
```

The MariaDB, MySQL and PostgreSQL tests are skipped until you copy `.env.example` to `.env.test.local`
(ignored by git) and fill in connection URLs. A free hosted database is enough. Never commit that file or
paste its URLs into an issue.

### Rules for the code

- **Behave like Laravel.** Method names, arguments, defaults and results follow Eloquent
  ([decision 0007](notes/decisions/0007-default-ikuti-laravel.md)). Differ only where JavaScript makes it
  impossible, and document the difference in both READMEs under "Differences from Laravel".
- **Do not override JavaScript built-ins** (for example `Array.prototype` methods on `KArray`) with a
  different meaning.
- **Bun first.** Every feature must work on bun with no extra step. Other runtimes are best-effort through
  the `Driver` interface.
- **Async everywhere** a query runs: return a `Promise`, never block.
- Keep TypeScript strict. No `any` in public types unless the type cannot be expressed.

### Tests

- Every change comes with tests. Database behaviour is tested on SQLite at least; if it depends on the
  dialect, add the MariaDB/PostgreSQL case too (it is skipped when no URL is set).
- Type-level behaviour goes in `tests/types.ts`, which `bun run typecheck` checks.
- When you need to know what Laravel really does, do not guess. Expected values from real Laravel live in
  [tests/fixtures](tests/fixtures/README.md) and are generated in a GitHub Codespace, never on your own
  machine.

### Documentation and notes

- Update `README.md` and `README.id.md` together. If you cannot write Indonesian, write the English part and
  say so in the pull request.
- A design decision gets a new file in `notes/decisions/` (context, decision, rejected alternatives,
  consequences, impact on the public API). Write it in English or Indonesian; the existing notes are in
  Indonesian. Do not rewrite an old decision: add a new one that replaces it.

### Commits and the pull request

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat(query): ...`,
  `fix(model): ...`, `docs(...)`, `test(...)`, `refactor(...)`, `chore(...)`.
- Branch from `main`, keep one topic per pull request, and describe what changed and why. Link the issue it
  closes.
- Before you open it, `bun test` and `bun run typecheck` must pass.

## Security vulnerabilities

Please do not report a security vulnerability in a public issue. Use **Report a vulnerability** in the
repository's [Security tab](https://github.com/jund-fauz/fluent-ts/security) instead.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
