"""Freeze verified benchmark data for the site. Run this only when publishing new results."""
import gzip
import hashlib
import json
import re
import struct
import sys
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import urljoin

data = Path(__file__).resolve().parent / "data"
if not __debug__:
    sys.exit("Run without -O so verification stays enabled.")
root, arm_file, native_file = map(Path, sys.argv[1:4])
compiler_revision = sys.argv[4]
assert len(compiler_revision) == 40 and set(compiler_revision) <= set("0123456789abcdef")
apps = root / "bench/apps"
sys.path.insert(0, str(apps))
import fixtures

direct, native = [json.loads(p.read_text()) for p in (arm_file, native_file)]
assert direct["target"] == "aarch64" and native["target"] == "native"
assert direct["platform"] == native["platform"]
assert direct["tasks"].keys() == native["tasks"].keys() == {"reports", "stacks", "terrain", "links"}
langs = {"qq": "qq", "Rust": "rs", "Go": "go", "Python": "py"}
files = [apps / name for name in ("run.py", "fixtures.py")]
files.extend([apps.parent / "measure.py", apps.parent / "agent_cost/compare_langs.py"])
sources = {}
for name, task in direct["tasks"].items():
    other = native["tasks"][name]
    for key in ("input_bytes", "input_sha256", "output_bytes", "output_sha256"):
        assert task[key] == other[key]
    sources[name] = {}
    folder = (apps.parent if name == "links" else apps) / name
    for lang, ext in langs.items():
        assert direct["versions"][lang] == native["versions"][lang]
        path = folder / f"{name}.{ext}"
        files.append(path)
        text = path.read_text(encoding="utf-8")
        sources[name][lang] = text
        a, b = [t["programs"][lang] for t in (task, other)]
        assert a["sha256"] == b["sha256"] == hashlib.sha256(text.encode()).hexdigest(), path
        if name == "links":
            assert a["output_bytes"] == b["output_bytes"] and a["output_sha256"] == b["output_sha256"]
        assert a["lines"] == b["lines"] == len(text.splitlines())
        assert a["o200k"] == b["o200k"] and a["o200k"] > 0
        assert len(a["ns"]) == len(b["ns"]) == 12 and min(a["ns"] + b["ns"]) > 0

# Keep one valid predecessor per reachable cell. Every step strictly lowers the cost.
with tempfile.TemporaryDirectory() as tmp:
    file = Path(tmp) / "terrain"
    output = fixtures.terrain(file)
    sample = file.read_bytes()
task = direct["tasks"]["terrain"]
assert hashlib.sha256(sample).hexdigest() == task["input_sha256"]
assert hashlib.sha256(output).hexdigest() == task["output_sha256"]
width, height = struct.unpack_from("<II", sample)
cost = struct.unpack(f"<{width * height}I", output)
grid = bytearray(sample[8:])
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

data.mkdir(exist_ok=True)
(data / "terrain.gz").write_bytes(gzip.compress(grid, mtime=0))
report = dict(compiler_revision=compiler_revision, direct=direct, native=native, sources=sources, width=width, height=height)
(data / "results.json").write_text(json.dumps(report, indent=2) + "\n")


# Move the guide to the ZIP root. Link missing docs to the measured checkout.
def guide_link(match):
    href = urljoin("bench/apps/", match[1])
    path = root / href.partition("#")[0]
    if path not in files and not any(f.parent == path for f in files):
        href = urljoin(f"https://github.com/qq-core/qq/blob/{compiler_revision}/", href)
    return f"]({href})"


with zipfile.ZipFile(data / "apps.zip", "w") as archive:
    def write(name, contents):
        info = zipfile.ZipInfo(name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, contents, compress_type=zipfile.ZIP_DEFLATED)

    guide = re.sub(r"\]\(([^)]+)\)", guide_link, (apps / "README.md").read_text(encoding="utf-8"))
    title, body = guide.split("\n\n", 1)
    setup = f"From the extracted folder, set `QQ_BIN` to the absolute path of your {direct['versions']['qq']} executable. With the default macOS or Linux install, run `export QQ_BIN=\"$HOME/.qq/bin/qq\"` before the commands below."
    write("README.md", f"{title}\n\n{setup}\n\n{body}".encode())
    for file in [root / "LICENSE", *files]:
        write(file.relative_to(root).as_posix(), file.read_bytes())
