# Tamp for VS Code

> Discover, inspect, and run targets from your [Tamp](https://github.com/tamp-build/tamp) build script — without leaving the editor.

| | |
|---|---|
| Activates on | workspaces containing `build/Build.cs` or `.config/dotnet-tools.json` referencing `dotnet-tamp` |
| VS Code version | `^1.85.0` |
| Requires | `dotnet-tamp` global tool **1.9.0+** (run `dotnet tool update -g dotnet-tamp`) |

## What it gives you

- **Tamp activity-bar entry** with a tree of every top-level target, live from `dotnet tamp --list --format=json`.
- **Run / Dry Run / View Plan** — right-click any target in the tree, or click the inline CodeLenses above each `Target Foo => _ => _.…` declaration in your `Build.cs`.
- **View Plan** opens a side-panel webview showing the dep-first ordered target list, computed in-process from the catalog graph — no second CLI call, instant render.
- **Status-bar mirror** of catalog state (`Tamp: N targets`, `loading…`, red `error` when something's off).
- **Hover popups** on target names and wrapper namespaces (`DotNet`, `Yarn`, `Docker`, …) with deps, capability tags, command links, and deep links to the matching Tamp wiki page.
- **Run history** persisted per workspace under `.vscode/tamp-history.json` (with a one-shot prompt to add it to `.gitignore`). Re-run any past invocation from a quick-pick.
- **Run with Parameters…** — walk through every `[Parameter]` field via QuickPick / InputBox. Values that differ from the default are passed as `--<kebab-case-name>=<value>` and remembered per target. See [Parameters](#parameters).

## Install

Tamp for VS Code is **not** on the VS Code Marketplace today — it ships as a `.vsix` attachment on each [GitHub release](https://github.com/tamp-build/tamp-vscode/releases). Sideload it once and VS Code will keep the extension active across restarts:

```bash
# 1. Download the latest .vsix from
#    https://github.com/tamp-build/tamp-vscode/releases/latest
# 2. Install via the CLI:
code --install-extension tamp-vscode.vsix

# (or from inside VS Code: Command Palette → "Extensions: Install from VSIX…")
```

Updating to a new release means downloading the new `.vsix` and re-running the install command — VS Code doesn't auto-update sideloaded extensions. A future ticket will promote the extension to the Marketplace once it has more soak time.

## Quick start

1. Make sure you have a recent `dotnet-tamp` global tool:
   ```bash
   dotnet tool update -g dotnet-tamp     # need 1.9.0+
   ```
2. Open a Tamp-managed workspace (anything with `build/Build.cs`).
3. Click the hammer icon on the left activity bar → the **Targets** tree populates from your build script.
4. Right-click any target → **Run Target**. Output streams to the integrated terminal; the tree icon transitions idle → spinner → ✔ or ✘.

## Compatibility

| Component | Required version | Notes |
|---|---|---|
| VS Code | `≥ 1.85.0` | November 2023 baseline |
| `dotnet-tamp` global tool | `≥ 1.9.0` | The `--format=json` output (TAM-139) landed in 1.9.0; older versions surface a clear "dotnet-tamp is too old" diagnostic node. |
| `Tamp.Core` in the build script | `≥ 1.9.0` | Same reason — the build project's pinned Tamp version is what actually owns the JSON output. |

If the workspace's Tamp version is older, the tree shows a single diagnostic node with the actionable hint inline (no silent failures).

## Commands

| Command | Default keybinding | What it does |
|---|---|---|
| `Tamp: Refresh Targets` | — | Re-runs `tamp --list --format=json` and refreshes the tree. |
| `Tamp: Run Target` | — | Spawn `dotnet tamp <Target>` via the Task API. |
| `Tamp: Dry Run Target` | — | Same as Run with `--dry-run`. |
| `Tamp: View Target Plan` | — | Open the side-panel plan preview. |
| `Tamp: Run Target with Parameters…` | — | Walk through `[Parameter]` fields before invocation. |
| `Tamp: Show Run History` | — | Quick-pick over the persisted history; selection re-runs that invocation. |
| `Tamp: Show Output Channel` | — | Surface the **Tamp** diagnostic channel. |

## Parameters

`Tamp: Run Target with Parameters…` asks for each `[Parameter]` of the build class. An empty answer, or one equal to the default, is not passed.

- `dotnet` is started without a shell, so quotes, `&`, `;`, `$HOME` or `%PATH%` in a value need no escaping. VS Code replaces its own variables (`${workspaceFolder}`, `${env:NAME}`) in a value, as in every task, and has no way to escape them.
- A parameter with its own key, `[Parameter(Name = "custom-key")]`, cannot be set from the form, because Tamp's target catalog does not contain the key. Run the target from a terminal: `dotnet tamp <Target> --custom-key <value>`.
- `[Secret]` members are not in the form. Set the environment variable of the secret before you start VS Code, or let Tamp read it from the credential store of the system.

## Local development

```bash
npm install
npm run build         # esbuild → dist/extension.js
npm test              # unit tests, without VS Code; `npm run typecheck` runs them too
```

To iterate, open this folder in VS Code and **F5** (or `fn+F5` on Apple keyboards if function keys default to system actions). A second VS Code window opens with the extension auto-loaded (the Extension Development Host).

For a sideloadable `.vsix`:

```bash
npm run package       # tamp-vscode.vsix
code --install-extension tamp-vscode.vsix
```

## Roadmap

| Wave | Tickets | What landed |
|---|---|---|
| 1 — skeleton | TAM-141, TAM-142 | Activity-bar entry + manifest contributions + placeholder tree. |
| 2 — read-side | TAM-143, TAM-145 | Real target tree from `tamp --list --format=json`; dedicated output channel; status-bar mirror. |
| 3 — CodeLens + plan | TAM-144, TAM-148 | Inline `Run · Dry Run · View Plan` above each target declaration; client-side webview plan preview. |
| 4 — interactivity | TAM-146, TAM-147, TAM-149 | Parameter form; run history + gitignore prompt; hover provider with wiki links. |
| 5 — ship | TAM-150 | Marketplace listing + 128×128 icon + README polish. |

## Issues and feedback

File against [`tamp-build/tamp`](https://github.com/tamp-build/tamp/issues). Tag with `vscode-extension` so it lands in the right slice.

## License

MIT. See [LICENSE](LICENSE).
