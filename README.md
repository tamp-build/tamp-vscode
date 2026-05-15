# Tamp for VS Code

Discover, inspect, and run targets from your [Tamp](https://github.com/tamp-build/tamp) build script directly from the VS Code activity bar.

| | |
|---|---|
| Status | **preview** — TAM-141 skeleton |
| Activates on | workspaces containing `build/Build.cs` or `.config/dotnet-tools.json` referencing `dotnet-tamp` |
| VS Code version | `^1.85.0` |

## What it does (today, in the skeleton)

- Adds a **Tamp** entry to the activity bar (the vertical strip on the far left, alongside Explorer / Source Control / Run).
- Renders a placeholder **Targets** view.
- Registers placeholder commands: `Tamp: Refresh Targets`, `Tamp: Run Target`, `Tamp: Dry Run Target`.

Real target discovery and execution land in subsequent tickets — see the [TAM-138 epic](https://github.com/tamp-build/tamp/issues) on YouTrack.

## Local development

```bash
npm install
npm run build         # esbuild → dist/extension.js
```

To iterate, open this folder in VS Code and press **F5**. A second VS Code window opens with the extension auto-loaded (the Extension Development Host). The Tamp activity-bar icon shows up there.

To produce a sideloadable `.vsix`:

```bash
npm run package       # writes tamp-vscode.vsix
code --install-extension tamp-vscode.vsix
```

## Roadmap

| Wave | Tickets | What lands |
|---|---|---|
| 1 — skeleton (you are here) | TAM-141, TAM-142 | Activity-bar entry + placeholder view + command stubs. |
| 2 — read-side | TAM-143, TAM-145 | Real target tree via `tamp --list-json` + output channel + status bar. |
| 3 — CodeLens + plan | TAM-144, TAM-148 | Inline `Run · Dry Run · View Plan` above each `Target Foo` declaration. |
| 4 — interactivity | TAM-146, TAM-147, TAM-149 | Parameter webform + per-workspace run history + wiki-aware hovers. |
| 5 — ship | TAM-150 | Marketplace listing, screenshots, 128×128 icon. |

## License

MIT. See [LICENSE](LICENSE).
