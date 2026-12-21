Direct ARM64 had the lower median on four of seven programs. C11 was quicker on integer mix, sort and hash map. Against both C and Rust, qq 0.8.10 led on six programs with direct ARM64 and four with C11. C finished 0.91 ms ahead of direct ARM64 on integer mix.

| Median (ms) | qq ARM64 | qq C11 | C | Rust |
| :--- | ---: | ---: | ---: | ---: |
| Integer mix | 143.78 | 141.21 | 142.87 | 144.17 |
| Fibonacci | 43.09 | 64.87 | 66.53 | 62.96 |
| Sieve | 12.83 | 15.15 | 15.01 | 15.44 |
| Sort | 13.18 | 12.76 | 98.76 | 24.80 |
| Matrix multiply | 5.22 | 5.60 | 5.46 | 10.12 |
| Hash map | 12.50 | 11.50 | 18.87 | 21.46 |
| Byte scan | 20.09 | 32.50 | 32.65 | 35.63 |

We ran these smaller programs separately on an Apple M5 Max with macOS 27.2.1. For each job we timed qq C11 (`-t native -O3 --release`), qq ARM64 (`-t aarch64 --release`), Apple Clang 21.0.0 (`-O3`) and Rust 1.100.1 (`-O`), in that order. Each median covers seven fresh processes after two warmups, including startup, input generation, computation, printing and exit.

All four versions printed matching checksums. That check samples three sorted elements and sums the matrix. It can miss differences in individual values. Sort and hash map also compare different algorithms. For example, qq uses a radix hybrid, C uses quicksort and Rust uses `sort_unstable`.

To repeat the comparison, run `python3 -B bench/suite.py --qq bin/qq` from [this checkout](https://github.com/qq-core/qq/tree/2d4739820d1b92cb51a83eab199cbf8336f30127). The [runner](https://github.com/qq-core/qq/blob/2d4739820d1b92cb51a83eab199cbf8336f30127/bench/suite.py) includes the source for each program.
