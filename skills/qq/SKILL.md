---
name: qq
description: Write, review, debug and test qq programs.
---

# Working in qq

Check `qq --version` and use the project SDK. Start at the task file or `qq.toml`. Test changes with `test "..."`. Split apps over 600 lines by task. Import siblings with `import parse`.

## Syntax

- Line comments use `//`. `import std/fs` at file scope. `use f=fs.open(path)?` closes on scope exit. Functions start with their name. With `struct Pt: x int`, write `Pt.get() int: x` at column zero. Effects follow results. Use `rc int=0` for signed exits.
- Unsigned `byte half word uint`, signed `int`. `u as byte` truncates. `seen bool[64]` is a zeroed array. `[]T` is a writable slice, `const []T` read-only. `str` and `const []byte` coerce both ways. `bytes` is writable. Byte literals include `'a'`, `'\\'` and `'\n'`.
- After `:` write one statement or indent one space. Inside braces, nest blocks like `if ok { ... }`. Write `pat { ... }` in `match` and `tag: { ... }` in `catch { ... }`. `if true:` limits scope. `v=if ok: a else: b` yields a value. `x=opt else return 0` unwraps. Fields omit `pub`. Use record literals `Pt{1,2}` or `p Pt=.{1,2}`. Index with `for i in 0..n:`. Indent after `move ||:`. Brace multiline closure arguments.
- Chain branches with `elif`. Use `pub import parse: decode` to re-export a public name. At statement start, `use name = value` declares an ownership binding.
- File-scope constants use `const X:uint=1`. Local types follow the name. `rbuf byte[16384]` is a zeroed array. List each array element.
- `opt ?? v` uses `v` on `none`. Exit with `return v`, `fail tag`, `break` or `continue` after `??`. Run setup before the exit in `opt ?? { ... }`.
- `enum E: a b(uint)`. Match payloads. Same-type fieldless enums support `==`/`!=`. `a|b` needs identical bindings. `_: {}` is an empty statement arm. `opt==none` avoids moving. Unwrap `?T` with `if x=opt:` or `opt?`.
- Use `type E=a|b`, `R!E` and `fail tag`. Propagate with `return f()?` or final `f()?` even when sets match. `!_: ...` catches any tag. E112 means unhandled. Raise `bad(uint)` with `fail bad(3)`. Bind it with `!bad(n): n`. `fail` moves owner payloads. Handlers own bound payloads. Fallible callbacks need a nonempty set (`Fn() uint!E`). Catch expected tags with `continue` in loops.
- Compare `str` with `==`. Use multiline raw `r"..."` and string or byte range patterns in `match`. `f"{x:08x}"` makes a `Buf` and needs `uses alloc`. See `return_from` in `qq ownership NAME --json FILE`.

## Ownership and effects

- `s str=buf` borrows a `Buf`, `s=buf` moves it. Finish using views before changing their owner. A method's view can borrow the whole record. `close()` replaces field cleanup.
- Plain bindings can close, reassign or move early. For E123, import `std/mem`. `mem.swap(&p.a,&p.b)` swaps distinct fields. `old=mem.replace(&p.field,v)` returns the old value. Neither needs `uses mem`. Use `.take()` to transfer storage.
- E130 and E132 describe borrow conflicts. Run `qq ownership NAME --full --json FILE` for their binding details.
- Public callers declare effects such as `uses io alloc`. Raw pointer arithmetic and loads need `mem` or `trust`. `trust` masks only `mem`.
- Values crossing threads must be `Send`. Values in `par.shared` also need `Sync` (E134). Share a `Chan<T>` with `par.shared(sync.chan<T>(cap))`. Clone the handle per worker and use `.as_ref()` for channel operations. Use `par.shared_lock(v)` for `with_mut` or a named `.lock()` guard. Finish using `.as_mut()` before calling `.close()` on the guard.
- `group.go(run_job, .{title=title body=body})?` moves a job to a worker. In the worker, `job.title.take()` transfers a `Buf`. `use group=par.scope()` joins on scope exit.
- `url.decode(s)?` from `std/url` decodes percent escapes and keeps `+`. `str.is_utf8(s)` checks UTF-8. `json.obj_iter` yields raw keys. `fs.DirList` names borrow the list.

## Find standard library APIs

- `qq doc --compact std/owned_set std/html std/csv std/deflate std/zstd`. `qq guide std json`.
- `Vec` and `str` use `.len`. `OwnedStrMap`, `OwnedStrSet`, `StrSet`, `DirList` and `csv.Row` use `.len()`. `v.get(i)` copies or traps. `v?[i]` optionally copies. `v.at(i)` optionally borrows. `v.as_const_slice()` borrows a slice.
- `qq find "read line"`, `qq explain E123`, [ai.txt](https://qq-lang.com/ai.txt).
- Start at `i=0`. `unicode.next_grapheme(s,&i)?` borrows one cluster.

<!-- qq guide std -->
```text
std/str  buf_new() Buf  buf_with_cap(cap uint) Buf uses alloc  buf_from(s str) Buf uses alloc  Buf.push(s str) uses alloc  Buf.push_byte(b byte) uses alloc  Buf.push_bytes(b const []byte) uses alloc  Buf.push_hex_slice(data const []byte) uses alloc  Buf.as_str() str  Buf.take() Buf  split_once(s, sep str) ?(str, str)  split_by(s str, sep byte) SplitByte  trim(s str) str  parse_u64_strict(s str) uint!badint  parse_i64_strict(s str) int!badint
std/bytes  crc32(data str, init word = 0) word  crc32_bytes(data const []byte, init word = 0) word  reader(s const []byte) Reader  Reader.take(n uint) const []byte!short  Reader.u32_le() uint!short  writer() Writer  Writer.u32_le(v uint) uses alloc  Writer.as_str() str
std/crypto  sha256_bytes(s str) byte[32]  sha256_init() Sha256  Sha256.update_bytes(data const []byte) req data.len <= (_SHA256_MAX_BYTES - total)  Sha256.finish_bytes() byte[32]  hex_decode(s str, dst *str.Buf) bool uses alloc
std/vec  new<T>() Vec<T>  with_cap<T>(cap uint) Vec<T> uses alloc  zeros<T>(n uint) Vec<T> uses alloc  filled<T>(n uint, val T) Vec<T> uses alloc  Vec<T>.push(val T) uses alloc  Vec<T>.pop() ?T  Vec<T>.at(i uint) ?const *T  Vec<T>.at_mut(i uint) ?*T  Vec<T>.as_const_slice() const []T  Vec<T>.sort_by(cmp Fn(const *T, const *T) int)  Vec<T>.sort_by_key<K>(key Fn(const *T) K)
std/iter  refs<T>(src const []T) Refs<T>  Refs<T>.next() ?const *T
std/map  new<K, V>() Map<K, V>  Map<K, V>.get(key K) ?V  Map<K, V>.set(key K, val V) uses alloc
std/owned_map  new<V>() OwnedStrMap<V>  OwnedStrMap<V>.get(k str) ?V  OwnedStrMap<V>.get_ref(k str) ?const *V  OwnedStrMap<V>.get_mut(k str) ?*V  OwnedStrMap<V>.get_or_put_with(k str, mk Fn() V uses alloc) *V uses alloc  OwnedStrMap<V>.key_at(i uint) str  OwnedStrMap<V>.val_at(i uint) const *V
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
std/par  shared<T>(v T) Shared<T> uses alloc sync  shared_lock<T>(v T) SharedLock<T> uses alloc sync  SharedLock<T>.with_mut<R>(f Fn(*T) R uses alloc) R uses alloc sync  scope() Scope uses alloc  Scope.go<A>(f fn(A), arg A)!thread uses alloc sync  Scope.spawn<F>(task F)!thread uses alloc sync  Scope.wait() uses sync  pool_submit<A>(p const *sync.Pool, f fn(A), arg A) bool uses alloc sync
std/net  listen(host str, port uint) TcpListener!net uses net  connect(host str, port uint) TcpStream!net uses net  TcpListener.accept() TcpStream!net uses net  TcpStream.fd int  TcpStream.read_into(buf bytes) uint!net uses io  poller() Poller uses alloc  Poller.wait(timeout_ms int) uint!net uses alloc net io
std/http  serve_listen(host str, port uint) Server!net uses net  Server.accept_conn() Conn!net uses net  Conn.read_req(max_body uint, idle_timeout_ms int = net.DEFAULT_IO_TIMEOUT_MS, read_timeout_ms int = net.DEFAULT_IO_TIMEOUT_MS, raw_query bool = false, ready uint = 0, max_head uint = _http_head.MAX_BYTES, head_on_limit ?*bool = none) Req!badhttp|eof|limit|net|timeout uses alloc io net  Conn.write_resp(status uint, ct, body str, keep bool, timeout_ms int = net.DEFAULT_IO_TIMEOUT_MS)!net uses alloc io net  Req.path() str  Req.body() str
```

## Curated examples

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
  slot=counts.get_or_put_with(key.as_str(),||0)
  *slot+=1
 it.ok() else badjson
 counts

test "escaped and literal keys":
 doc="{\"x\":1,\"\\u0078\":2,\"y\":3}"
 key=str.buf_new()
 a=count(doc,Keys.decoded,&key)?
 b=count(doc,Keys.raw,&key)?
 assert(a.get("x")==2&&a.get("y")==1)
 assert(b.get("x")==1&&b.get("\\u0078")==1)

test "an invalid suffix fails the whole object":
 key=str.buf_new()
 _=count("{\"x\":1,bad}",Keys.decoded,&key) !badjson: return
 assert(false)
```

```qq
import std/par

total() uint!thread uses alloc sync:
 locked=par.shared_lock<uint>(0)
 scope=par.scope()
 for _..4:
  shared=locked.clone()
  scope.spawn(move|| {shared.mutate(|v| { *v+=1})})?
 scope.wait()
 locked.get()

test "each worker increments once":
 assert(total()? ==4)
```

## Verify a change

- Run `qq check --warn-leaks --dead FILE`, `qq test -t interp --strict-borrows FILE`, `qq d FILE`. `qq test specs -k NAME` filters recursively.
- Expect `invalid` with `_=parse("bad") catch { invalid: return }?` then `assert(false)`. Other tags fail via `?`.
- `qq fmt --check FILE` checks, `-w` writes. Rebuild with `--no-cache`. `qq safety --json FILE` lists obligations.
- `qq profile --json FILE` samples Linux x64 and ARM64 programs.
- On Linux, VS Code supports F5 and **qq: Debug Test**. `qq dap` launch takes `program` and optional `test`.
- Run `qq add SOURCE --dry-run --json` and `qq pkg-verify --json`. Minimize `[allow-unsafe]` grants.

See [language rules](https://raw.githubusercontent.com/qq-core/qq/61c9728c79b1058e58c8a3ab9d1def9aa847b571/SPEC.md) and [module contracts](https://raw.githubusercontent.com/qq-core/qq/61c9728c79b1058e58c8a3ab9d1def9aa847b571/STABILITY.md).
