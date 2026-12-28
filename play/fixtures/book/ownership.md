# Ownership

## Move a value

This program prints `7`.

```qq run playground
main() uses io: print_u(7)
```

*Listing 1. Print the value `7`*

## Main

See [Supported targets](../../SPEC.md#compilers--targets) in the language reference. Open [ai.txt](../../ai.txt) for the short syntax guide.

```svg diagram
<svg viewBox="0 0 340 100">
  <title>A value moves to a new name</title>
  <rect class="node" x="16" y="22" width="118" height="56" rx="6"/>
  <text class="label" x="75" y="56" text-anchor="middle">value</text>
  <path class="edge" d="M 140,50 H 194 M 187,44 L 194,50 L 187,56"/>
  <rect class="accent" x="206" y="22" width="118" height="56" rx="6"/>
  <text class="label" x="265" y="56" text-anchor="middle">new name</text>
</svg>
```

| Bits | Unsigned | Signed | Floating point |
| --- | --- | --- | --- |
| 32 | `word` | `i32` | `f32` |

## Résumé

See [Compilation](compilation.md) for the next chapter.
