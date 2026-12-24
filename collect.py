"""Freeze a paired whole-program run for the site."""
import ast
import gzip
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

data = Path(__file__).resolve().parent / "data"
if not __debug__:
    sys.exit("Run without -O so verification stays enabled.")
root, results = (Path(p).resolve() for p in sys.argv[1:3])
compiler_revision = sys.argv[3]
assert re.fullmatch("[0-9a-f]{40}", compiler_revision)
apps = root / "bench/apps"
sys.path.insert(0, str(apps))
from run import (LANGS, TASKS, RSS_METHOD, build, check_app, digest, round_orders, sha,
                 source_digest, source_metrics, source_paths)

paired = json.loads(results.read_text())
direct, native = "qq (direct)", "qq (C11+Clang)"
targets = paired["qq_targets"]
target = {"Linux x86_64": "x86_64-linux", "Linux aarch64": "aarch64-linux"}
qq = Path(os.environ.get("QQ_BIN", root / "bin/qq")).absolute()
env = dict(os.environ, QQ_STD=str(root / "std"))
assert paired["compiler_sha256"] == sha(qq.read_bytes()), "Use the compiler from the paired run."
assert paired["peak_rss"] == RSS_METHOD
assert targets == {direct: target[paired["platform"]], native: "native"}
assert paired["target"] == "both" and paired["runs"] == 10 and paired["warmup"] == 1
assert list(paired["tasks"]) == list(TASKS)
assert paired["versions"].keys() == LANGS.keys() | {"Clang"}
assert all(paired["versions"].values()) and paired["cpu"] and paired["os_version"]
assert re.fullmatch(r"\d{4}-\d\d-\d\d", paired["date"])
assert len(paired["cpu_affinity"]) == 1 and type(paired["cpu_affinity"][0]) is int and paired["cpu_affinity"][0] >= 0
labels = [direct, native, "Rust", "Go", "Python"]
paths = source_paths(TASKS)
files = [apps / "fixtures.py", *(p for group in paths.values() for p in group.values())]

# Pin the measured sources and fixture generator, even when the runner is newer.
subprocess.run(["git", "diff", "--exit-code", "--quiet", compiler_revision, "--",
                "std", "selfhost/src", *(f.relative_to(root) for f in files)], cwd=root, check=True)
files.append(apps / "run.py")
metrics = source_metrics(paths, qq, env)
sources = {}
for name, task in paired["tasks"].items():
    rows, src = task["programs"], paths[name]
    assert list(rows) == labels, name
    sources[name] = {lang: p.read_bytes().decode("utf-8") for lang, p in src.items()}
    assert task["qq_safety"] == check_app(qq, src["qq"], env)
    with tempfile.TemporaryDirectory() as tmp:
        commands = build(src, Path(tmp), qq, targets, env)
        binaries = {label: digest(cmd[0]) for label, cmd in commands.items()}
        assert task["qq_source_sha256"] == source_digest(targets, commands, binaries, paired["versions"]["qq"])
        for label, attrs in binaries.items():
            assert all(rows[label][k] == v for k, v in attrs.items()), (name, label, "executable")
    for label, row in rows.items():
        lang = "qq" if label in targets else label
        expected = metrics[src[lang].name]
        assert expected["o200k"], "Set QQ_TIKTOKEN_PATH to the js-tiktoken package directory."
        assert all(row[k] == v for k, v in expected.items()), (name, label, "source")
        assert sha(sources[name][lang].encode()) == row["sha256"]
        assert re.fullmatch("[0-9a-f]{64}", row["exe_sha256"])
        assert all(type(row[k]) is int and row[k] > 0 for k in ("exe_bytes", "peak_kib"))
        assert len(row["ns"]) == paired["runs"] and all(type(n) is int and n > 0 for n in row["ns"])
        if name == "links":
            assert row["output_bytes"] > 0 and re.fullmatch("[0-9a-f]{64}", row["output_sha256"])
    if name == "links":
        for key in ("output_bytes", "output_sha256"):
            assert rows[direct][key] == rows[native][key]
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / name
        output = TASKS[name](path)
        sample = path.read_bytes()
    assert len(sample) == task["input_bytes"] and sha(sample) == task["input_sha256"], name
    assert len(output) == task["output_bytes"] and sha(output) == task["output_sha256"], name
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


# Keep existing JSON readers working. The two views share the Rust, Go and Python samples.
def view(backend):
    tasks = {}
    for name, task in paired["tasks"].items():
        rows = task["programs"]
        tasks[name] = dict(task, programs={lang: rows[backend if lang == "qq" else lang] for lang in LANGS})
    return dict(platform=paired["platform"], target=targets[backend], versions=paired["versions"], tasks=tasks)


method = {k: paired[k] for k in ("date", "cpu", "cpu_affinity", "os_version", "runs", "warmup", "qq_targets",
                                 "compiler_sha256", "peak_rss")}
method["order_including_warmup"] = list(round_orders(labels, paired["runs"], paired["warmup"]))
method["sampling"] = "One interleaved run. The direct and native views share the same Rust, Go and Python samples."
report = dict(compiler_revision=compiler_revision, method=method, direct=view(direct), native=view(native),
              sources=sources, width=width, height=height)
data.mkdir(exist_ok=True)
with (data / "terrain.gz").open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as out:
    out.write(grid)


# Move the guide to the ZIP root. Link missing docs to the measured checkout.
def guide_link(match):
    href = urljoin("bench/apps/", match[1])
    path = root / href.partition("#")[0]
    if path not in files and not any(f.parent == path for f in files):
        href = urljoin(f"https://github.com/qq-core/qq/blob/{compiler_revision}/", href)
    return f"]({href})"


# Copy intact definitions for the paired runner. The other suites need files outside the ZIP.
def helpers(file, *names):
    text = file.read_text(encoding="utf-8")
    body = ast.parse(text).body
    keep = set(names)
    parts = []
    for node in body:
        if isinstance(node, ast.FunctionDef):
            name = node.name
        elif isinstance(node, ast.Assign):
            name = getattr(node.targets[0], "id", None)
        elif isinstance(node, (ast.Import, ast.ImportFrom)):
            parts.append(ast.get_source_segment(text, node))
            continue
        else:
            continue
        if name in keep:
            keep.remove(name)
            parts.append("\n" + ast.get_source_segment(text, node))
    assert not keep, (file, keep)
    return ("\n".join(parts) + "\n").encode()


with zipfile.ZipFile(data / "apps.zip", "w") as archive:
    def write(name, contents):
        info = zipfile.ZipInfo(name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, contents, compress_type=zipfile.ZIP_DEFLATED)

    guide = re.sub(r"\]\(([^)]+)\)", guide_link, (apps / "README.md").read_text(encoding="utf-8"))
    guide = guide.replace("From the repository root", "From the extracted folder")
    sdk = 'export QQ_BIN="$PWD/bin/qq"'
    assert sdk in guide
    guide = guide.replace(sdk, 'export QQ_BIN="$HOME/.qq/bin/qq"')
    title, body = guide.split("\n\n", 1)
    setup = f"We used {paired['versions']['qq']} at [revision {compiler_revision[:7]}](https://github.com/qq-core/qq/tree/{compiler_revision}). The programs and runner are complete. The ZIP includes the parts of `measure.py` and `compare_langs.py` they use. Adjust `QQ_BIN` below to point to the matching compiler. Set `QQ_STD` to the absolute path of its `std` folder if you keep the library elsewhere."
    write("README.md", f"{title}\n\n{setup}\n\n{body}".encode())
    write("bench/measure.py", helpers(apps.parent / "measure.py", "ROOT", "RUN_A64", "require_tools", "run", "round_orders"))
    write("bench/agent_cost/compare_langs.py", helpers(apps.parent / "agent_cost/compare_langs.py",
                                                     "ROOT", "resolve_tiktoken", "tokenize_batch", "split_qq_tests"))
    for file in [root / "LICENSE", *files]:
        write(file.relative_to(root).as_posix(), file.read_bytes())

report["archive_sha256"] = sha((data / "apps.zip").read_bytes())
(data / "results.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
