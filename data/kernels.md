Both qq backends had lower median times than C and Rust on all seven programs in this run. Direct ARM64 led on integer mix and sieve. C11 led on the other five. The gap on byte scan was 0.01 ms.

| Median (ms) | qq ARM64 | qq C11 | C | Rust |
| :--- | ---: | ---: | ---: | ---: |
| Integer mix | 114.12 | 114.30 | 133.69 | 134.36 |
| Fibonacci | 38.88 | 38.01 | 59.47 | 55.54 |
| Sieve | 10.73 | 10.82 | 12.94 | 11.71 |
| Sort | 12.53 | 11.56 | 90.90 | 23.51 |
| Matrix multiply | 3.55 | 3.39 | 4.06 | 4.23 |
| Hash map | 9.21 | 8.61 | 15.61 | 17.04 |
| Byte scan | 18.12 | 18.11 | 28.71 | 28.89 |

We ran this suite separately on an Apple M5 Max with macOS 27.2.1, qq 0.8.11, Apple Clang 21.0.0 and Rust 1.100.1.

The runner builds qq ARM64 with `-t aarch64 --release`, qq C11 with `-t native -O3 --release`, C with `clang -O3` and Rust with `rustc -O`. After two warmups per program, it varies the order across seven measured rounds and reports the median. Each run starts a fresh process. Timing includes startup, input generation, computation, checksums, printing and exit. Builds and output comparisons happen outside the timer.

The [timing code](https://github.com/qq-core/qq/blob/60efab2b90363a11a77fe1d2c230f46f28ddfc3a/bench/measure.py) checks that each program’s output stays consistent and matches a fixed reference value. Sort verifies strict ascending order and weights every value by position. Matrix multiply uses a weighted sum of all cells. Matching checksums can still miss individual errors. Both checks changed since 0.8.10, so compare those timings within this run.

Four qq kernels (`sieve`, `quicksort`, `matmul` and `byte_scan`) use `uses mem` with raw `alloc` buffers. Their Rust versions use safe `Vec` indexing. Sort and hash map also measure algorithm choices. qq uses a radix hybrid and an unkeyed `U64Map`. C uses Hoare quicksort and a linear-probing table. Rust uses `sort_unstable` and its default SipHash `HashMap`.

To repeat the comparison, run `python3 -B bench/suite.py --qq bin/qq` from [this checkout](https://github.com/qq-core/qq/tree/60efab2b90363a11a77fe1d2c230f46f28ddfc3a). The [runner](https://github.com/qq-core/qq/blob/60efab2b90363a11a77fe1d2c230f46f28ddfc3a/bench/suite.py) includes the source for each program. It times direct ARM64 only on Apple Silicon macOS.
