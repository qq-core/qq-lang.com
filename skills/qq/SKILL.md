---
name: qq
description: Write, review, debug and test qq programs.
---
Write `const LIMIT:uint=8` at file scope and `n uint=LIMIT` in functions. Use the project SDK (`qq --version`). Start at the task file or `qq.toml`. Add `test "..."`. Split apps over 600 lines. `import parse` loads a sibling.

## Syntax

- Use `//` for comments. `import std/fs` at file scope. `use f=fs.open(path)?` closes on exit. For `struct Pt: x int`, write `Pt.get() int: x` at column zero. Effects follow results. Use `rc int=0` for signed exits.
- Unsigned `byte half word uint`, signed `int`. `u as byte` truncates. Slices `[]T` and `bytes` are writable, `const []T` read-only. `str` and `const []byte` coerce both ways. Bytes include `'a'` and `'\n'`.
- After `:` write one statement or indent one space. Inside braces, nest `if ok { ... }`, `match` arms `pat { ... }` or `catch` arms `tag: { ... }`. `if true:` limits scope. `v=if ok: a else: b` yields a value. `x=opt else return 0` unwraps. Fields omit `pub`. Use record literals `Pt{1,2}` or `p Pt=.{1,2}`. Index with `for i..n:`. Indent after `move ||:`. Brace multiline closure arguments.
- Chain with `elif`. Re-export with `pub import parse: decode`.
- `rbuf byte[16384]` starts zeroed. List each array element.
- `opt ?? v` defaults to `v`. After `??` use `return v`, `fail tag`, `break`, `continue` or `{ ... }` ending in an exit.
- `enum E: a b(uint)`. Fieldless enums support `==` and `!=`. `a|b` needs identical bindings. `opt==none` avoids moving. For `p const *Row`, `if x=p.item:` borrows the payload. Call `encode(&x)` for `encode(v const *T)`.
- `type E=a|b`, `R!E`, `fail tag`. Propagate with `f()?` even for matching sets. `!_: ...` catches all. E112 means unhandled. `fail bad(3)` raises `bad(uint)`. `!bad(n): n` binds it. Owner payloads move to handlers. `maybe() ?uint: read() catch return none` converts errors to `none`. Fallible callbacks need tags (`Fn() uint!E`).
- Compare `str` with `==`. Match strings or byte ranges. Raw strings span lines. Use `r#"{"x":1}"#` for JSON. `f"{x:08x}"` creates a `Buf` with `uses alloc`.

## Ownership and effects

- `s str=buf` borrows, `s=buf` moves. By-value calls move even on error. Finish views before mutation. Methods can borrow the whole record. `close()` replaces field cleanup.
- Plain bindings allow early close, reassignment or moves. For E123 with `*T`, import `std/mem`. `mem.swap(&p.a,&p.b)` swaps distinct fields. `old=mem.replace(&p.field,v)` returns the old value. Neither needs `uses mem`.
- For E130 or E132, run `qq ownership NAME --full --json FILE`.
- Public callers declare effects like `uses io alloc`. Raw loads and pointer arithmetic need `mem` or `trust`. `trust` masks only `mem`.
- Threads need `Send`. `par.shared` also needs `Sync` (E134). Clone the shared `Chan` handle per worker. `.with_mut()` needs a `Send` result. End `.as_mut()` borrows before `.close()` on a named `.lock()` guard.
- `group.go(run_job,job)?` moves `job`. `job.title.take()` transfers a `Buf`.
- `url.decode(s)?` (`std/url`) decodes percent escapes and keeps `+`. `str.is_utf8(s)` checks UTF-8. `json.obj_iter` yields raw keys. `fs.DirList` names borrow the list.

## Standard library

- `qq doc --compact std/fs`, `qq guide std json`, `qq find "read line"`, `qq explain E123`.
- `json.push_str(&buf,s)` quotes UTF-8, keeps `<>&/` and non-ASCII text, escapes quotes and backslashes, and uses short escapes or lowercase `\u00xx` for controls. With `p=json.parser(s)`, `p.parse_u64()` reads `12` from `12x`. For whole input call `p.skip_ws()` after success and require `p.pos==s.len`.
- For JSON Lines (`std/json_pull`), start `p=json_pull.pull(line)` for each line from `str.lines(s)`. Read one complete value and check `p.finish()`.
- On POSIX, check `signal.install()` before `n=p.wait(-1)?`. Stop each `net.Poller` loop on `p.interrupted()` even with ready sockets. Only one caller gets the number from `signal.take()`. Pollers stay interrupted. Windows console events cannot wake them.
- `Vec` and `str` use `.len`. `OwnedStrMap`, `OwnedStrSet`, `StrSet`, `DirList` and `csv.Row` use `.len()`. `v.get(i)` copies or traps. `v?[i]` optionally copies, `v.at(i)` optionally borrows. `v.as_const_slice()` borrows.
- Start at `i=0`. `unicode.next_grapheme(s,&i)?` borrows one cluster.

<!-- qq guide std -->
```text
std/str  buf_new() Buf  buf_with_cap(cap uint) Buf uses alloc  buf_from(s str) Buf uses alloc  Buf.push(s str) uses alloc  Buf.push_byte(b byte) uses alloc  Buf.push_bytes(b const []byte) uses alloc  Buf.push_hex_slice(data const []byte) uses alloc  Buf.as_str() str  Buf.take() Buf  split_once(s, sep str) ?(str, str)  split_by(s str, sep byte) SplitByte  trim(s str) str  parse_u64_strict(s str) uint!badint  parse_i64_strict(s str) int!badint
std/bytes  crc32(data str, init word = 0) word  crc32_bytes(data const []byte, init word = 0) word  reader(s const []byte) Reader  Reader.take(n uint) const []byte!short  Reader.u32_le() uint!short  writer() Writer  Writer.u32_le(v uint) uses alloc  Writer.as_str() str
std/crypto  sha256_bytes(s str) byte[32]  sha256_init() Sha256  Sha256.update_bytes(data const []byte) req data.len <= (_SHA256_MAX_BYTES - total)  Sha256.finish_bytes() byte[32]  hex_decode(s str, dst *str.Buf) bool uses alloc
std/vec  new<T>() Vec<T>  with_cap<T>(cap uint) Vec<T> uses alloc  zeros<T>(n uint) Vec<T> uses alloc  filled<T>(n uint, val T) Vec<T> uses alloc  Vec<T>.push(val T) uses alloc  Vec<T>.pop() ?T  Vec<T>.at(i uint) ?const *T  Vec<T>.at_mut(i uint) ?*T  Vec<T>.as_const_slice() const []T  Vec<T>.sort_by(cmp Fn(const *T, const *T) int uses io net) uses ..cmp  Vec<T>.sort_by_key<K>(key Fn(const *T) K uses io net) uses ..key
std/iter  refs<T>(src const []T) Refs<T>  Refs<T>.next() ?const *T
std/map  new<K, V>() Map<K, V>  Map<K, V>.get(key K) ?V  Map<K, V>.set(key K, val V) uses alloc
std/owned_map  new<V>() OwnedStrMap<V>  OwnedStrMap<V>.get(k str) ?V  OwnedStrMap<V>.get_ref(k str) ?const *V  OwnedStrMap<V>.get_mut(k str) ?*V  OwnedStrMap<V>.get_or_put_with(k str, mk Fn() V uses alloc io net sync) *V uses alloc ..mk  OwnedStrMap<V>.key_at(i uint) str  OwnedStrMap<V>.val_at(i uint) const *V
std/collections  deque_new<T>() Deque<T>  heap_new<T>(less fn(T, T) bool) Heap<T>  str_set() StrSet
std/json  validate(s str) bool  obj_iter(s str) ObjIter  ObjIter.next() ?(str, str)  ObjIter.ok() bool  unescape_str(raw_inner str, out *str.Buf)!badjson uses alloc  obj_get(json, key str) ?str  obj_get_str(json, key str) ?str.Buf uses alloc  arr_iter(s str) ArrIter  ArrIter.next() ?str  parser(s str) Parser  Parser.parse_str(out *str.Buf) bool uses alloc  push_str(b *str.Buf, s str) uses alloc
std/json_builder  new(cap uint = 128) Obj uses alloc  array(cap uint = 128) Arr uses alloc  Obj.add_str(k, v str) uses alloc  Obj.add_raw(k, raw str) uses alloc  Obj.finish() str uses alloc  Obj.into_buf() str.Buf uses alloc
std/io  println(s str) uses io  eprintln(s str) uses io  read_stdin_limit(max_bytes uint) str.Buf!limit|read uses io alloc
std/path  join(a, b str) str.Buf uses alloc  is_safe_rel(p str) bool
std/fs  open(path str) File!open uses io  create(path str) File!open uses io  read_limit(path str, max_bytes uint) str.Buf!limit|open|read uses io alloc  write_atomic(path, data str, durable bool = false)!io|open|write uses io alloc  path_kind(path str) int uses io  walk_dir(root str) DirList!io uses io alloc  DirList.name(i uint) str  File.read_into(buf bytes) uint!read uses io  File.write_all(data str)!write uses io
std/bufio  reader_file(f fs.File, cap uint = 8192) Reader uses alloc  Reader.read_line_into(out *str.Buf, max_bytes uint = 1048576) bool!read|toolong uses io alloc  writer_stdout(cap uint = 8192) Writer uses alloc  Writer.write_str(s str)!write uses io alloc  Writer.flush()!write uses io
std/os  argc() uint uses io  arg_at(i uint) ?str uses io  exit(code int) uses io
std/time  now() Instant uses io  Instant.elapsed() Dur uses io  Dur.as_ms() uint
std/math  min_u(a, b uint) uint  max_u(a, b uint) uint  checked_add_u64(a, b uint) ?uint
std/sync  atomic(v uint) Atomic  Atomic.add(x uint) uint uses sync  pool_new(workers uint) Pool!thread uses alloc io sync  Pool.wait() uses sync
std/par  shared<T>(v T) Shared<T> uses alloc sync  shared_lock<T>(v T) SharedLock<T> uses alloc sync  SharedLock<T>.with_mut<R>(f Fn(*T) R uses alloc io net sync) R uses sync ..f  scope() Scope uses alloc  Scope.go<A>(f fn(A), arg A)!thread uses alloc sync  Scope.spawn<F>(task F)!thread uses alloc sync  Scope.wait() uses sync  pool_submit<A>(p const *sync.Pool, f fn(A), arg A) bool uses alloc sync
std/net  listen(host str, port uint) TcpListener!net uses net  connect(host str, port uint) TcpStream!net uses net  TcpListener.accept() TcpStream!net uses net  TcpStream.fd int  TcpStream.read_into(buf bytes) uint!net uses io  poller() Poller uses alloc  Poller.wait(timeout_ms int) uint!net uses alloc net io
std/http  serve_listen(host str, port uint) Server!net uses net  Server.accept_conn() Conn!net uses net  Conn.read_req(max_body uint, idle_timeout_ms int = net.DEFAULT_IO_TIMEOUT_MS, read_timeout_ms int = net.DEFAULT_IO_TIMEOUT_MS, raw_query bool = false, ready uint = 0, max_head uint = _http_head.MAX_BYTES, head_on_limit ?*bool = none) Req!badhttp|eof|limit|net|timeout uses alloc io net  Conn.write_resp(status uint, ct, body str, keep bool, timeout_ms int = net.DEFAULT_IO_TIMEOUT_MS)!net uses alloc io net  Req.path() str  Req.body() str
```

`_SHA256_MAX_BYTES` is `0x1fff_ffff_ffff_ffff`. `_http_head.MAX_BYTES` is `65536`.

## Examples

```qq
import std/json
import std/owned_map
import std/str

enum Keys: raw decoded

count(doc str,mode Keys,key *str.Buf) owned_map.OwnedStrMap<uint>!badjson uses alloc:
 counts=owned_map.new<uint>()
 it=json.obj_iter(doc)
 while pair=it.next():
  name,_=pair
  key.clear()
  match mode:
   .raw: key.push(name)
   .decoded: json.unescape_str(name,key)?
  *counts.get_or_put_with(key.as_str(),||0)+=1
 it.ok() else badjson
 counts

test "escaped keys":
 doc=r#"{"x":1,"\u0078":2,"y":3}"#
 key=str.buf_new()
 a=count(doc,.decoded,&key)?
 b=count(doc,.raw,&key)?
 assert(a.get("x")==2&&a.get("y")==1)
 assert(b.get("x")==1&&b.get(r"\u0078")==1)

test "invalid suffix":
 key=str.buf_new()
 _=count(r#"{"x":1,bad}"#,.decoded,&key) !badjson: return
 assert(false)
```

Start workers once. Defer shutdown after binding the scope so workers drain the queue before joining.

```qq
import std/par
import std/sync

count() uint!thread uses alloc sync panic:
 q=par.shared(sync.chan<uint>(2))
 total=par.shared_lock<uint>(0)
 if true:
  use group=par.scope()
  defer: q.as_ref().shutdown()
  for _..2:
   jobs=q.clone()
   acc=total.clone()
   group.spawn(move|| {
    while n=jobs.as_ref().recv() { acc.mutate(|v| { *v+=n }) }
   })?
  for i..10: assert(q.as_ref().send(i))
 total.get()

test "drain queued work":
 assert(count()? == 45)
```

## Verify

- `qq check --warn-leaks --dead FILE`, `qq test -t interp --strict-borrows FILE`, `qq d FILE`.
- `qq fmt --check FILE` checks. `-w` writes. `--no-cache` rebuilds. `qq safety --json FILE` lists obligations.
- `qq add SOURCE --dry-run --json`, `qq pkg-verify --json`. Minimize `[allow-unsafe]` grants.

[`qq profile` and `qq dap`](https://qq-lang.com/ai.txt) | [Language rules](https://raw.githubusercontent.com/qq-core/qq/29579eaa6a43a61d38444a42eeb9cc9ce65aa766/SPEC.md) | [Module contracts](https://raw.githubusercontent.com/qq-core/qq/29579eaa6a43a61d38444a42eeb9cc9ce65aa766/STABILITY.md)
