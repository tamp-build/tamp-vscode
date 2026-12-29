# Changelog

All notable changes to **Tamp for VS Code** are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [SemVer](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-28

`Run Target with Parameters…` did not work for any normally named parameter in 0.1.0. Nothing has to be changed after the update; the form starts from the defaults once, because the answers that 0.1.0 remembered are not used.

### Fixed

- **`Run Target with Parameters…` sets the parameters** (#6). It passed the C# member name (`--Configuration Release`), and Tamp binds only the kebab-case key. With Tamp.Core 1.15.1 and later the run stopped with `Unknown argument: --Configuration`; with 1.9.0 to 1.15.0 the value was ignored and the target ran with its defaults. It now passes `--configuration=Release`, by the rule Tamp itself uses.
  - Only values that differ from the default are passed, so pressing Enter through the form is the same as `Run Target`. In 0.1.0 it passed every default back, `System.String[]` for an array among them.
  - A parameter with a key of its own, `[Parameter(Name = "custom-key")]`, still cannot be set from the form: Tamp's target catalog does not contain that key. With Tamp.Core 1.15.1 and later the run stops with `Unknown argument`; run such a target from a terminal.
- **Values and target names reach Tamp as they were typed** (#8). They went through the shell of the integrated terminal, which split, expanded or executed part of them: a URL with `&` in it failed, `$HOME` was expanded, and in bash `1.2.3;whoami` ran `whoami`. `dotnet` is now started without a shell. VS Code's own variables, such as `${workspaceFolder}` and `${env:NAME}`, are still replaced in a value, as they are in every VS Code task.

### Changed

- **Run, Dry Run, View Plan and Run with Parameters from the command palette offer the targets of the workspace**, the default target first, instead of a text field (#8).

## [0.1.0] - 2026-05-15

First public release. Covers the full TAM-138 epic (TAM-141 through TAM-150).

### Added

- **Activity-bar entry** with a monochrome tamping-tool icon that respects the active theme.
- **Targets tree** populated live from `dotnet tamp --list --format=json`. Per-target run state (idle → spinner → ✔ / ✘) reflects in the icon. Hover surfaces description, deps, phase, capability tags. (TAM-141, TAM-142, TAM-143)
- **Run / Dry Run / View Plan** invocations via the tree right-click menu, inline CodeLenses above every `Target Foo => _ => _.…` declaration, or the command palette. Output streams to the integrated terminal via the VS Code Task API. (TAM-144)
- **Plan-preview webview side panel** computed client-side from the catalog dependency graph — no second CLI call, instant render. Reuses one panel across invocations. (TAM-148)
- **Dedicated Tamp output channel** for catalog-load lifecycle, CLI stderr blocks, and command-dispatch trace. (TAM-145)
- **Status-bar item** that mirrors the catalog state (`Tamp: N targets`, `loading`, red `error`). Clicking opens the output channel. (TAM-145)
- **Hover popups** on target names (description + deps + run/dry-run/plan links + wiki link) and Tamp wrapper namespaces (`DotNet`, `Yarn`, `Docker`, `Vite`, `Playwright`, `Turbo`, `TruffleHog`, `CodeQL`, `GraphQLCodegen`, `Grype`, `Syft`, `Sonar` → matching per-tool wiki page). (TAM-149)
- **Run history** persisted per-workspace to `.vscode/tamp-history.json` (capped at 50 entries). First write in a git-tracked workspace triggers a one-shot prompt to add the file to `.gitignore`. `Tamp: Show Run History` quick-pick re-runs past invocations. (TAM-147)
- **Run with Parameters…** walks every `[Parameter]` field — QuickPick for bools, InputBox with the previous value (or declared default) for everything else. Last-submitted values are remembered per `(workspace, target)`. (TAM-146)
- **Friendly "dotnet-tamp is too old" diagnostic** when the workspace's Tamp version predates `--format=json` (TAM-139, shipped in 1.9.0). Surfaces the actionable update hint inline.
- **Brand icon, gallery banner, and Marketplace-shaped listing copy** in the manifest, ready for a future `vsce publish`. (TAM-150)
- **CI + Release workflows.** Every PR / `main` push lints, type-checks, builds, and packages the `.vsix` as a workflow artifact. Tag-driven releases wait for CI green on the same commit and attach the `.vsix` to an auto-noted GitHub release. **Install path is sideload-from-release** via `code --install-extension tamp-vscode.vsix` — Marketplace publish is deferred until more real-workspace soak time.

### Requires

- VS Code `≥ 1.85.0`
- `dotnet-tamp` global tool `≥ 1.9.0`
- The workspace's `Tamp.Core` pin `≥ 1.9.0`
