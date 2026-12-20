<?php
// Expected values for tests/casts.test.ts, from Eloquent (illuminate/database 12.77.0, PHP 8.4 in the Codespace).
// Run in the Codespace only, see tests/fixtures/README.md (decision 0018).
require __DIR__.'/vendor/autoload.php';
date_default_timezone_set('UTC');
use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Casts\AsCollection;
use Illuminate\Database\Eloquent\Casts\AsArrayObject;
use Illuminate\Encryption\Encrypter;
use Carbon\Carbon;

$capsule = new Capsule; $capsule->addConnection(['driver' => 'sqlite', 'database' => ':memory:']); $capsule->setAsGlobal(); $capsule->bootEloquent();
Model::encryptUsing(new Encrypter(base64_decode('MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY='), 'aes-256-cbc'));
Carbon::setTestNow(Carbon::parse('2026-12-20 14:18:26.123456', 'UTC'));

enum Status: string { case Active = 'active'; case Banned = 'banned'; }
enum Level: int { case Low = 1; case High = 2; }

class Probe extends Model {
    protected $table = 'probes';
    protected $guarded = [];
    protected $casts = [
        'i' => 'int', 'f' => 'float', 'd2' => 'decimal:2', 'd0' => 'decimal:0', 'b' => 'bool', 's' => 'string',
        'arr' => 'array', 'obj' => 'object', 'col' => 'collection', 'dt' => 'datetime', 'dd' => 'date',
        'df' => 'datetime:Y-m-d', 'dfx' => 'datetime:D, d M Y H:i', 'ts' => 'timestamp', 'enc' => 'encrypted', 'enca' => 'encrypted:array',
        'st' => Status::class, 'lv' => Level::class, 'ac' => AsCollection::class, 'ao' => AsArrayObject::class,
        'pw' => 'hashed', 'meta' => 'array', 'uni' => 'json:unicode',
    ];
    protected function fullName(): Attribute {
        return Attribute::make(get: fn ($v, $a) => trim(($a['first'] ?? '').' '.($a['last'] ?? '')),
                               set: fn ($v) => ['first' => explode(' ', $v)[0], 'last' => explode(' ', $v)[1] ?? '']);
    }
    protected function first(): Attribute {
        return Attribute::make(get: fn ($v) => $v === null ? null : ucfirst($v), set: fn ($v) => strtolower($v));
    }
}
function norm($v) {
    if (is_float($v) && is_nan($v)) return 'NAN';
    if (is_float($v) && is_infinite($v)) return $v > 0 ? 'INF' : '-INF';
    if ($v instanceof \UnitEnum) return ['enum' => $v->value];
    if ($v instanceof \DateTimeInterface) return ['date' => $v->format('Y-m-d\TH:i:s.uP')];
    if ($v instanceof \Illuminate\Support\Collection) return ['collection' => $v->all()];
    if ($v instanceof \ArrayObject) return ['arrayobject' => $v->getArrayCopy()];
    if (is_object($v)) return ['object' => (array) $v];
    if (is_array($v)) return array_map('norm', $v);
    return $v;
}
function get($key, $raw) { try { return norm((new Probe)->setRawAttributes([$key => $raw], true)->getAttribute($key)); } catch (\Throwable $e) { return ['throws' => (new \ReflectionClass($e))->getShortName()]; } }
function arr($key, $raw) { try { return norm((new Probe)->setRawAttributes([$key => $raw], true)->toArray()[$key] ?? null); } catch (\Throwable $e) { return ['throws' => (new \ReflectionClass($e))->getShortName()]; } }
function store($key, $value) { try { $m = new Probe; $m->setAttribute($key, $value); return norm($m->getAttributes()[$key] ?? null); } catch (\Throwable $e) { return ['throws' => (new \ReflectionClass($e))->getShortName()]; } }
function dirty($key, $raw, $value) { $m = (new Probe)->setRawAttributes([$key => $raw], true); $m->setAttribute($key, $value); return $m->isDirty($key); }

$out = [];
foreach (['12abc', '1e3', 1.9, true, '-3.7', 'abc', null, ' 42 '] as $i => $v) $out["get int $i"] = get('i', $v);
foreach (['1.5', 'Infinity', 'NaN', 'abc', true, '1e-3'] as $i => $v) $out["get float $i"] = get('f', $v);
foreach (['1.005', 1.005, '2.675', '-0.005', '1e-7', '999.995', 3, '0.125', '-1.5', '12', '-0.004'] as $i => $v) $out["get decimal2 $i"] = get('d2', $v);
foreach (['2.5', '-2.5', '0.49'] as $i => $v) $out["get decimal0 $i"] = get('d0', $v);
$out['get decimal invalid'] = get('d2', 'abc');
foreach (['0', '', 'false', '0.0', 0, 1, 'abc', ' '] as $i => $v) $out["get bool $i"] = get('b', $v);
foreach ([true, false, 12, 1.5, 0.1 + 0.2] as $i => $v) $out["get string $i"] = get('s', $v);
foreach (['{"a":1}', 'invalid', '[1,2]', 'null'] as $i => $v) $out["get array $i"] = get('arr', $v);
$out['get object'] = get('obj', '{"a":{"b":2}}');
$out['get collection list'] = get('col', '[1,2]');
foreach (['2026-12-20 14:18:26', '2026-12-20', '2026-12-20T21:18:26+07:00', 1797776306, '1797776306'] as $i => $v) $out["get datetime $i"] = get('dt', $v);
$out['get date'] = get('dd', '2026-12-20 14:18:26');
$out['get timestamp'] = get('ts', '2026-12-20 14:18:26');
$out['get enum string'] = get('st', 'active');
$out['get enum int from string'] = get('lv', '2');
$out['get enum invalid'] = get('st', 'nope');
$out['get created_at'] = get('created_at', '2026-12-20 14:18:26');
$out['get accessor virtual'] = norm((new Probe)->setRawAttributes(['first' => 'jundi', 'last' => 'x'], true)->full_name);
$out['get accessor column'] = get('first', 'jundi');
$out['get missing accessor value'] = get('first', null);

$out['array datetime'] = arr('dt', '2026-12-20 14:18:26');
$out['array date'] = arr('dd', '2026-12-20 14:18:26');
$out['array custom date'] = arr('df', '2026-12-20 14:18:26');
$out['array custom format'] = arr('dfx', '2026-12-20 14:18:26');
$out['array created_at'] = arr('created_at', '2026-12-20 14:18:26');
$out['array decimal'] = arr('d2', '1.005');
$out['array enum'] = arr('st', 'banned');
$out['array collection'] = arr('col', '{"a":1}');
$out['array as collection'] = arr('ac', '[1,2]');
$out['array accessor column'] = arr('first', 'jundi');
$out['array bool'] = arr('b', '0');
$out['array encrypted'] = arr('enc', (new Probe)->setAttribute('enc', 'secret')->getAttributes()['enc']);

$out['store datetime from Carbon'] = store('dt', Carbon::parse('2026-12-20 21:18:26', 'Asia/Jakarta'));
$out['store datetime from string'] = store('dt', '2026-12-20T21:18:26+07:00');
$out['store datetime from timestamp'] = store('dt', 1797776306);
$out['store custom date'] = store('df', '2026-12-20 14:18:26');
$out['store array'] = store('arr', ['a' => 1, 'b' => [1, 2]]);
$out['store int is not cast'] = store('i', '12abc');
$out['store enum'] = store('st', Status::Banned);
$out['store enum value'] = store('lv', 2);
$out['store enum invalid'] = store('st', 'nope');
$out['store mutator'] = store('first', 'JUNDI');
$out['store multi mutator'] = (function () { $m = new Probe; $m->full_name = 'Jun Di'; return $m->getAttributes(); })();
$out['store as collection'] = store('ac', ['x' => 1]);

$out['dirty int same'] = dirty('i', '1', 1);
$out['dirty int different'] = dirty('i', '1', 2);
$out['dirty float epsilon'] = dirty('f', '0.3', 0.1 + 0.2);
$out['dirty bool same'] = dirty('b', 0, false);
$out['dirty decimal same'] = dirty('d2', '1.50', '1.5');
$out['dirty datetime same'] = dirty('dt', '2026-12-20 14:18:26', '2026-12-20T21:18:26+07:00');
$out['dirty array reordered'] = dirty('arr', '{"a":1,"b":2}', ['b' => 2, 'a' => 1]);
$out['dirty collection same'] = dirty('col', '{"a":1}', ['a' => 1]);
$out['dirty string number'] = dirty('s', '1', 1);
$out['dirty uncast numeric'] = dirty('plain', '1.0', 1);
$out['dirty encrypted same'] = (function () { $m = (new Probe)->setAttribute('enc', 'x'); $m->syncOriginal(); $m->enc = 'x'; return $m->isDirty('enc'); })();

$out['inplace as collection'] = (function () { $m = (new Probe)->setRawAttributes(['ac' => '[1]'], true); $m->ac->push(2); return [$m->getAttributes()['ac'], $m->isDirty('ac')]; })();
$out['inplace as array object'] = (function () { $m = (new Probe)->setRawAttributes(['ao' => '{"a":1}'], true); $m->ao['b'] = 2; return [$m->getAttributes()['ao'], $m->isDirty('ao')]; })();
$out['inplace array cast is lost'] = (function () { $m = (new Probe)->setRawAttributes(['arr' => '{"a":1}'], true); $a = $m->arr; $a['b'] = 2; return [$m->getAttributes()['arr'], $m->isDirty('arr')]; })();

$m = (new Probe)->setRawAttributes(['id' => '5', 'first' => 'jundi', 'last' => 'x', 'secret' => 's', 'created_at' => '2026-12-20 14:18:26', 'b' => '1'], true);
$out['toArray full'] = $m->toArray();
$out['toArray hidden'] = (clone $m)->setHidden(['secret', 'last'])->toArray();
$out['toArray visible'] = (clone $m)->setVisible(['first', 'id'])->toArray();
$out['toArray appends'] = (clone $m)->setAppends(['full_name'])->toArray();
$out['toArray appends hidden'] = (clone $m)->setAppends(['full_name'])->setHidden(['full_name'])->toArray();
$out['toArray makeVisible with visible'] = (clone $m)->setVisible(['id'])->setHidden(['first'])->makeVisible('first')->getVisible();
$out['json'] = json_encode($m);
$out['getOriginal cast'] = norm($m->getOriginal('b'));
$out['getRawOriginal'] = $m->getRawOriginal('b');
$out['id cast'] = norm($m->id);
$out['freshTimestampString'] = $m->freshTimestampString();
$out['fromDateTime date only'] = $m->fromDateTime('2026-12-20');
$out['serialize now'] = (new Probe)->setRawAttributes(['created_at' => Carbon::now()], true)->toArray()['created_at'];

// hashed (Laravel's default hasher: bcrypt, 12 rounds), JSON paths and app.timezone.
$container = new \Illuminate\Container\Container; \Illuminate\Container\Container::setInstance($container);
$container->instance('config', new \Illuminate\Config\Repository(['hashing' => ['driver' => 'bcrypt', 'bcrypt' => ['rounds' => 12]]]));
$container->instance('hash', new \Illuminate\Hashing\HashManager($container));
\Illuminate\Support\Facades\Facade::setFacadeApplication($container);
$out['hashed plain'] = (function () { $h = store('pw', 'secret'); return [substr($h, 0, 7), password_verify('secret', $h)]; })();
$out['hashed kept'] = (function () { $h = password_hash('x', PASSWORD_BCRYPT, ['cost' => 10]); return store('pw', $h) === $h; })();
$out['hashed stronger'] = store('pw', password_hash('x', PASSWORD_BCRYPT, ['cost' => 13]));
$out['hashed argon'] = store('pw', password_hash('x', PASSWORD_ARGON2ID));
$out['hashed null'] = store('pw', null);
$fill = function ($raw, $key, $value) { $m = (new Probe)->setRawAttributes($raw === null ? [] : ['meta' => $raw], true); $m->setAttribute($key, $value); return $m->getAttributes()['meta']; };
$out['json path new'] = $fill(null, 'meta->a->b', 1);
$out['json path existing'] = $fill('{"a":1,"c":"x/y é"}', 'meta->a', 2);
$out['json path scalar step'] = $fill('{"a":5}', 'meta->a->b', 1);
$out['json path list index'] = $fill('[1,2]', 'meta->0', 9);
$out['json path new list'] = $fill(null, 'meta->0', 'x');
$out['json path array value'] = $fill('{"a":1}', 'meta->tags', ['x', 'y/z']);
$out['json path fill'] = (function () { $m = new Probe; $m->fill(['meta->a' => true]); return $m->getAttributes(); })();
$out['json path encrypted'] = (function () { $m = (new Probe)->mergeCasts(['meta' => 'encrypted:array']); $m->setAttribute('meta', ['a' => 1]); $m->setAttribute('meta->b', 2); return $m->meta; })();
$out['store json escapes'] = store('arr', ['u' => 'https://x/é']);
$out['store json unicode'] = store('uni', ['u' => 'https://x/é']);
$out['get json unicode'] = get('uni', '{"u":"é"}');
date_default_timezone_set('Asia/Jakarta');
$out['tz get datetime'] = get('dt', '2026-12-20 14:18:26');
$out['tz get date'] = get('dd', '2026-12-20');
$out['tz get created_at'] = get('created_at', '2026-12-20 14:18:26');
$out['tz get timestamp number'] = get('dt', 1797776306);
$out['tz get zulu'] = get('dt', '2026-12-20T14:18:26Z');
$out['tz array datetime'] = arr('dt', '2026-12-20 14:18:26');
$out['tz store timestamp number'] = store('dt', 1797776306);
$out['tz store zulu'] = store('dt', '2026-12-20T14:18:26Z');
$out['tz timestamp cast'] = get('ts', '2026-12-20 14:18:26');
$out['tz dirty same instant other offset'] = dirty('dt', '2026-12-20 21:18:26', '2026-12-20T14:18:26Z');
date_default_timezone_set('UTC');

echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
