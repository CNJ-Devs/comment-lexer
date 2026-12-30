# AGENTS.md

`comment-lexer` is a zero-dependency, synchronous, pure-JavaScript polyglot comment lexer that extracts positioned comment spans (`{ kind, raw, text, startLine, endLine, startOffset, endOffset }`) across 25+ languages without regex false positives on strings, template literals, heredocs, JSX/TSX, or nested comments.

## Scope & Architecture Invariants

1. **Zero Runtime Dependencies**: `package.json` MUST keep zero `dependencies` (`devDependencies` are strictly for differential/regression tests such as `acorn` and are never imported by `src/`).
2. **Extract Only, Never Search**: `src/` owns lexical comment extraction and language definitions only — never TODO/FIXME keyword matching, file-system walking, CLI reporters, or full AST semantics.
3. **Data-Driven Core & Linear-Time Safety**: Prefer declarative language definitions over duplicated per-language scanners, keep code clear and maintainable (no code-golf), and prevent catastrophic regex backtracking (ReDoS).
4. **Synchronous Pure-JS ESM (Node >= 20)**: All public exports in `src/index.mjs` are synchronous pure JavaScript without native addons or async WASM initialization.

## Governance (`v0.1.0` Three-Piece Suite)

- **OFIDD (`v0.1.0`, `33af2465592a6d35585430be0c7cb48db69176f1`)**: Repository governance, Issue/PR templates, and `.ofidd/config.json` follow [`CNJ-Devs/ofidd`](https://github.com/CNJ-Devs/ofidd) (`v0.1.0`).
- **Trust Gates (`v0.1.0`, `fefb649a631d749ff45f04f9ab3c990d88e298cf`)**: Run deterministic verification gates on final `HEAD` before opening/updating PRs:
  - Local uncommitted ratchet: `npx --yes --package=https://github.com/CNJ-Devs/trust-gates/archive/fefb649a631d749ff45f04f9ab3c990d88e298cf.tar.gz -- trust-gates-run --repo .`
  - Pre-PR branch ratchet: `npx --yes --package=https://github.com/CNJ-Devs/trust-gates/archive/fefb649a631d749ff45f04f9ab3c990d88e298cf.tar.gz -- trust-gates-run --repo . --branch --base "$(git merge-base main HEAD)"`
- **Truth Lines (`v0.1.0`, `ed57fff2bd5aeed39abfd3b2600adb01e78cf8af`)**: Use [`CNJ-Devs/truth-lines`](https://github.com/CNJ-Devs/truth-lines) (`v0.1.0`) for pre-code alignment and post-green independent white-box review.
