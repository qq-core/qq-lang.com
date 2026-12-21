Recursive Fibonacci ran faster with direct ARM64. Sorting was faster when qq generated C11 for Clang. On this Mac, qq 0.8.9 had a lower median than both C and Rust on all seven programs with direct ARM64 and on three with C11.

| Median (ms) | qq ARM64 | qq C11 | C | Rust |
| :--- | ---: | ---: | ---: | ---: |
| Integer mix | 147.30 | 146.42 | 148.27 | 151.48 |
| Fibonacci | 44.66 | 66.24 | 68.29 | 62.29 |
| Sieve | 12.85 | 15.98 | 15.02 | 15.12 |
| Sort | 14.08 | 12.64 | 101.42 | 25.76 |
| Matrix multiply | 5.09 | 5.29 | 5.24 | 10.40 |
| Hash map | 14.01 | 12.19 | 19.45 | 21.89 |
| Byte scan | 21.18 | 33.24 | 32.41 | 33.11 |

Each median covers seven fresh processes after two warmups. All four versions returned the same checksum for each program. The sort and hash map use different algorithms across languages, and small differences can change between runs.

To repeat the comparison, run `python3 -B bench/suite.py --qq bin/qq` from [this checkout](https://github.com/qq-core/qq/tree/1cc832774b8964b571eb5a9c634abab5e4d133b4). The [runner](https://github.com/qq-core/qq/blob/1cc832774b8964b571eb5a9c634abab5e4d133b4/bench/suite.py) includes the source for each program.
