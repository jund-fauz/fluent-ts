# Laravel comparison fixtures

Expected values that come from real Laravel ([decision 0018](../../notes/decisions/0018-uji-banding-laravel-asli.md)). The tests read the `.json` files, so running `bun test` needs no PHP.

| Script | Output | Used by |
| --- | --- | --- |
| `laravel-casts.php` | `laravel-casts.json` | `tests/casts.test.ts` |

## Regenerating, in a Codespace only

PHP, Composer and Laravel are never installed on a developer's laptop. Use the Codespace of this repo (`.devcontainer/`), which installs PHP, Composer and `composer.json` here:

```bash
gh codespace create -R jund-fauz/fluent-ts -b <branch> -m basicLinux32gb
gh codespace ssh -c <name> -- 'cd /workspaces/fluent-ts/tests/fixtures && php laravel-casts.php > laravel-casts.json && git diff --stat'
gh codespace cp -c <name> 'remote:/workspaces/fluent-ts/tests/fixtures/laravel-casts.json' tests/fixtures/laravel-casts.json
gh codespace stop -c <name>
```

Write down the Laravel version (`composer.json` pins it) in the journal when the output changes.
