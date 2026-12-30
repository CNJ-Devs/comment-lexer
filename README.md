# comment-lexer

Zero-dependency, synchronous, pure-JavaScript polyglot comment lexer that extracts accurate positioned comment spans across 25+ languages without regex false positives on strings, template literals, heredocs, JSX/TSX, or nested comments.

## Why `comment-lexer`?

Regex-based comment scanners break on real-world source files (`"https://..."` URLs inside strings, multiline template literals, Bash heredocs, Rust/Haskell nested block comments, C++/Rust raw strings, TSX generics vs JSX tags, and Vue/Svelte single-file components). `comment-lexer` uses a compact stateful lexer with zero runtime dependencies so downstream linters, TODO checkers, license scanners, and comment strippers get accurate spans out of the box.

## Status

Bootstrapped on the `v0.1.0` governance baseline; initial polyglot lexer implementation and comprehensive test suite are tracked in Issue #1.

## License

MIT
