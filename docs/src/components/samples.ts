/**
 * Contoh kode landing, sama di semua bahasa. SQL di bawah diambil dari hasil query sebenarnya
 * (model `User` yang dijalankan lewat driver tiruan yang merekam SQL), bukan ditulis tangan.
 */
export type DemoTab = { key: string; label: string; url: string; sql: string };

export const demoTabs: DemoTab[] = [
  {
    key: 'sqlite',
    label: 'SQLite',
    url: 'sqlite://app.db',
    sql: 'select * from "users" where "name" like ? and "votes" > ? order by "votes" desc limit 5',
  },
  {
    key: 'mariadb',
    label: 'MariaDB',
    url: 'mariadb://user:pass@localhost/app',
    sql: 'select * from `users` where `name` like ? and `votes` > ? order by `votes` desc limit 5',
  },
  {
    key: 'pgsql',
    label: 'PostgreSQL',
    url: 'postgres://user:pass@localhost/app',
    sql: 'select * from "users" where "name"::text like $1 and "votes" > $2 order by "votes" desc limit 5',
  },
];

export const demoBindings = '["J%", 10]';

export const demoCode = (url: string): string => `import { DB, Model } from "fluent-ts"
import { BunDriver } from "fluent-ts/bun"

DB.addConnection(new BunDriver("${url}"))

class User extends Model {
    declare id: number
    declare name: string
    declare votes: number
}

const users = await User.where("name", "like", "J%")
    .where("votes", ">", 10)
    .orderByDesc("votes")
    .limit(5)
    .get()`;

export const eloquentPhp = `$user = User::create([
    'name' => 'Jundi',
    'email' => 'jundi@example.com',
]);

$top = User::where('votes', '>', 10)
    ->orderByDesc('votes')
    ->limit(5)
    ->get();

$page = User::where('name', 'like', 'J%')
    ->paginate(15);`;

export const fluentTs = `const user = await User.create({
    name: "Jundi",
    email: "jundi@example.com",
})

const top = await User.where("votes", ">", 10)
    .orderByDesc("votes")
    .limit(5)
    .get()

const page = await User.where("name", "like", "J%")
    .paginate(15)`;
