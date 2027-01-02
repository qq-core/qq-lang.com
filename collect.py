"""Freeze a whole-program run for the site."""
import ast
import gzip
import io
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import urljoin


# Other suites need files outside the ZIP. Keep the runner's imports and their local dependencies.
def helpers(file, text, names):
    definitions = {}
    keep = set()
    body = ast.parse(text, file).body
    for node in body:
        if isinstance(node, ast.FunctionDef):
            definitions[node.name] = node
        elif isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            definitions[node.targets[0].id] = node
        elif isinstance(node, (ast.Import, ast.ImportFrom)):
            keep.add(node)
    assert names and names <= definitions.keys(), (file, names - definitions.keys())
    pending = list(names)
    while pending:
        node = definitions[pending.pop()]
        if node in keep:
            continue
        keep.add(node)
        pending.extend(n.id for n in ast.walk(node)
                       if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load) and n.id in definitions)
    parts = []
    for node in body:
        if node not in keep:
            continue
        if isinstance(node, ast.FunctionDef) and node.decorator_list:
            # The function's own span starts at def. Include its decorators.
            node.lineno = node.decorator_list[0].lineno
        prefix = "" if isinstance(node, (ast.Import, ast.ImportFrom)) else "\n"
        parts.append(prefix + ast.get_source_segment(text, node))
    return ("\n".join(parts) + "\n").encode()


def module_path(module):
    path = "bench/" + module.replace(".", "/") + ".py"
    assert Path(sys.modules[module].__file__).resolve() == root / path, f"Expected the measured {path}."
    return path


def pinned_helpers(module, imports):
    path = module_path(module)
    names = {alias.name for node in imports if node.module == module for alias in node.names}
    current = helpers(path, (root / path).read_text(encoding="utf-8"), names)
    text = subprocess.check_output(["git", "show", f"{compiler_revision}:{path}"],
                                   cwd=root, encoding="utf-8")
    assert current == helpers(path, text, names), f"Use the {path} definitions from the measured run."
    return path, current


def pinned_file(path):
    measured = subprocess.check_output(["git", "show", f"{compiler_revision}:{path}"], cwd=root)
    assert (root / path).read_bytes() == measured, f"Use {path} from the measured run."
    return measured


data = Path(__file__).resolve().parent / "data"
if not __debug__:
    sys.exit("Run without -O so verification stays enabled.")
root, results = (Path(p).resolve() for p in sys.argv[1:3])
compiler_revision = sys.argv[3]
assert re.fullmatch("[0-9a-f]{40}", compiler_revision)
apps = root / "bench/apps"
sys.path.insert(0, str(apps))
import run as benchmark
from run import (LANGS, TASKS, RSS_METHOD, build, check_app, digest, round_orders, sha,
                 source_digest, source_metrics, source_paths)

result = json.loads(results.read_text())
qq = Path(os.environ.get("QQ_BIN", root / "bin/qq")).absolute()
env = dict(os.environ, QQ_STD=str(root / "std"))
assert result["compiler_sha256"] == sha(qq.read_bytes()), "Use the compiler from the measured run."
assert result["peak_rss"] == RSS_METHOD
assert result["platform"] in ("Linux x86_64", "Linux aarch64") and result["target"] == "native"
assert result["runs"] == 12 and result["warmup"] == 1
assert result["order_including_warmup"] == [list(row) for row in round_orders(LANGS, 12, 1)]
assert list(result["tasks"]) == list(TASKS)
assert result["versions"].keys() == LANGS.keys() | {"Clang"}
assert all(result["versions"].values()) and result["cpu"] and result["os_version"]
assert re.fullmatch(r"\d{4}-\d\d-\d\d", result["date"])
assert len(result["cpu_affinity"]) == 1 and type(result["cpu_affinity"][0]) is int and result["cpu_affinity"][0] >= 0
paths = source_paths(TASKS)
runner = apps / "run.py"
assert Path(benchmark.__file__).resolve() == runner
fixtures = apps / "fixtures.py"
files = [fixtures, *(p for group in paths.values() for p in group.values()), runner]

# Pin the measured sources, fixture generator and runner.
subprocess.run(["git", "diff", "--exit-code", "--quiet", compiler_revision, "--",
                "std", "selfhost/src", *(f.relative_to(root) for f in files)], cwd=root, check=True)
# Some runners load the receipt checker through apps.release. Pin the helpers Python actually loaded.
support = {}
for name in ("direct_host", "verify_receipts", "wasm_sections", "apps.release"):
    if name in sys.modules:
        path = module_path(name)
        support[path] = pinned_file(path)
imports = [node for source in (runner.read_bytes(), fixtures.read_bytes(), *support.values())
           for node in ast.walk(ast.parse(source)) if isinstance(node, ast.ImportFrom)]
archived_helpers = dict(pinned_helpers(module, imports) for module in ("measure", "agent_cost.compare_langs"))
archived_helpers.update(support)

method = {k: result[k] for k in ("date", "cpu", "cpu_affinity", "os_version", "runs", "warmup", "compiler_sha256",
                                 "peak_rss", "order_including_warmup")}
# Older runners recorded fewer settings. Keep only those checked against the measured runner.
for key, name in (("go_environment", "GO_BUILD_OVERRIDES"), ("go_runtime_unset", "GO_RUNTIME_UNSET"),
                  ("python_flags", "PYTHON_FLAGS")):
    assert (key in result) == hasattr(benchmark, name), f"Check {key} against the measured runner."
    if key in result:
        setting = getattr(benchmark, name)
        assert result[key] == (list(setting) if isinstance(setting, tuple) else setting), f"Unexpected {key}."
        method[key] = result[key]

metrics = source_metrics(paths, qq, env)
sources = {}
for name, task in result["tasks"].items():
    rows, src = task["programs"], paths[name]
    assert list(rows) == list(LANGS), name
    sources[name] = {lang: p.read_bytes().decode("utf-8") for lang, p in src.items()}
    assert task["qq_safety"] == check_app(qq, src["qq"], env)
    for lang, row in rows.items():
        expected = metrics[src[lang].name]
        assert expected["o200k"], "Set QQ_TIKTOKEN_PATH to the js-tiktoken package directory."
        assert all(row[k] == v for k, v in expected.items()), (name, lang, "source")
        assert sha(sources[name][lang].encode()) == row["sha256"]
        assert re.fullmatch("[0-9a-f]{64}", row["exe_sha256"])
        assert all(type(row[k]) is int and row[k] > 0 for k in ("exe_bytes", "peak_kib"))
        assert len(row["ns"]) == result["runs"] and all(type(n) is int and n > 0 for n in row["ns"])
    with tempfile.TemporaryDirectory() as tmp:
        commands = build(src, Path(tmp), qq, env)
        binaries = {label: digest(cmd[0]) for label, cmd in commands.items()}
        assert task["qq_source_sha256"] == source_digest(result["target"], commands, binaries, result["versions"]["qq"])
        for label, attrs in binaries.items():
            assert all(rows[label][k] == v for k, v in attrs.items()), (name, label, "executable")
        path = Path(tmp) / name
        output = TASKS[name](path)
        sample = path.read_bytes()
        assert len(sample) == task["input_bytes"] and sha(sample) == task["input_sha256"], name
        assert len(output) == task["output_bytes"] and sha(output) == task["output_sha256"], name
        # Replay just the warmup. The runner checks exact bytes except for equivalent JSON in links.
        _, outputs = benchmark.measure(commands, path, output, method["order_including_warmup"][:1])
        if name == "links":
            for lang, row in rows.items():
                body = outputs[lang]
                assert len(body) == row["output_bytes"] and sha(body) == row["output_sha256"], (name, lang, "output")
    if name == "terrain":
        terrain, costs = sample, output

# Keep one valid predecessor per reachable cell. Every step strictly lowers the cost.
width, height = struct.unpack_from("<II", terrain)
cost = struct.unpack(f"<{width * height}I", costs)
grid = bytearray(terrain[8:])
assert grid[0] and cost[0] == 0
for i, w in enumerate(grid):
    parent = 4
    if i and cost[i] != 0xFFFFFFFF:
        assert w
        for k, j in enumerate((i - 1, i + 1, i - width, i + width)):
            if 0 <= j < len(grid) and (k >= 2 or i // width == j // width) and cost[j] + w == cost[i]:
                parent = k
                break
        assert parent < 4
    grid[i] = w * 8 + parent


report = dict(compiler_revision=compiler_revision, method=method, platform=result["platform"], target=result["target"],
              versions=result["versions"], tasks=result["tasks"], sources=sources, width=width, height=height)


# The guide and its links can be newer than the measured compiler.
guide_revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()


def guide_link(match):
    if match[1] == "#separate-runners":
        return "](https://qq-lang.com/benchmarks/#runners)"
    href = urljoin("bench/apps/README.md", match[1])
    path = root / href.partition("#")[0]
    if path not in files and not any(f.parent == path for f in files):
        kind = "tree" if path.is_dir() else "blob"
        href = urljoin(f"https://github.com/qq-core/qq/{kind}/{guide_revision}/", href)
    return f"]({href})"


def replace_note(guide, link, note):
    # The checkout can describe a different run. Each note has a single link to its results.
    matches = [line for line in guide.splitlines() if f"]({link})" in line]
    assert len(matches) == 1, f"Check the benchmark guide paragraph linking to {link}."
    return guide.replace(matches[0], note)


bundle = io.BytesIO()
with zipfile.ZipFile(bundle, "w") as archive:
    def write(name, contents):
        info = zipfile.ZipInfo(name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, contents, compress_type=zipfile.ZIP_DEFLATED)

    guide = (apps / "README.md").read_text(encoding="utf-8")
    # Only the whole-program runner ships in the ZIP. Keep the link to the other runners.
    guide = guide.partition("\n## Separate runners\n")[0]
    command = (f"GOTOOLCHAIN={result['versions']['Go']} taskset -c {method['cpu_affinity'][0]} "
               f"python3 -B bench/apps/run.py --runs {method['runs']} --rss --json")
    guide = replace_note(guide, "https://qq-lang.com/benchmarks/#method",
                         f"We ran `{command}` on Linux with GNU time and `taskset`. Pick an available CPU on your machine. "
                         "Install Node.js and `js-tiktoken` to include token counts.")
    guide = replace_note(guide, "../../README.md#how-fast-is-qq",
                         "For each [published task](https://qq-lang.com/benchmarks/), read `qq_pretty_prod_o200k` for qq and `prod_o200k` for the other languages. "
                         "We count production code after `qq fmt --pretty` for qq and as written for the other languages. The runner compiles the original files.")
    guide = re.sub(r"\]\(([^)]+)\)", guide_link, guide)
    guide = guide.replace("the repository root", "the extracted folder").replace("this checkout’s", "the extracted folder’s")
    for command in re.findall(r"^python3 (?:-B )?(\S+\.py)\b", guide, re.MULTILINE):
        assert root / command in files, f"Guide uses a script outside the ZIP: {command}"
    sdk = 'export QQ_BIN="$PWD/bin/qq"'
    assert sdk in guide
    guide = guide.replace(sdk, 'export QQ_BIN="$HOME/.qq/bin/qq"')
    title, body = guide.split("\n\n", 1)
    setup = f"We used {result['versions']['qq']} at [revision {compiler_revision[:7]}](https://github.com/qq-core/qq/tree/{compiler_revision}). The programs and runner are complete. The ZIP includes the parts of `measure.py` and `compare_langs.py` they use. Adjust `QQ_BIN` below to point to the matching compiler. Set `QQ_STD` to the absolute path of its `std` folder if you keep the library elsewhere."
    write("README.md", f"{title}\n\n{setup}\n\n{body}".encode())
    for path, contents in archived_helpers.items():
        write(path, contents)
    for file in [root / "LICENSE", *files]:
        write(file.relative_to(root).as_posix(), file.read_bytes())

# Check the extracted runner without the checkout, PYTHONPATH or installed packages.
with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(bundle) as archive:
    archive.extractall(tmp)
    subprocess.run([sys.executable, "-B", "-E", "-S", "bench/apps/run.py", "--help"],
                   cwd=tmp, check=True, stdout=subprocess.DEVNULL)

data.mkdir(exist_ok=True)
with (data / "terrain.gz").open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as out:
    out.write(grid)
(data / "apps.zip").write_bytes(bundle.getvalue())
report["archive_sha256"] = sha(bundle.getvalue())
(data / "results.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
