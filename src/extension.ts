import * as vscode from "vscode";
import { TampTargetsProvider } from "./targetsProvider";
import { invokeTarget, resolveTargetName, type RunMode } from "./run";
import { TampCodeLensProvider } from "./codeLens";
import { TampStatusBar } from "./statusBar";
import { TampPlanView } from "./planView";
import { TampHoverProvider } from "./hoverProvider";
import { RunHistory, type HistoryEntry } from "./runHistory";
import { promptForParameters, paramsToArgs } from "./paramForm";
import { loadCatalogForFirstTampWorkspace, isCatalogError } from "./tampCli";
import { log } from "./output";

/**
 * Entry point. VS Code calls this when an activation event fires (see
 * `activationEvents` in package.json — `workspaceContains:build/Build.cs`
 * or `workspaceContains:.config/dotnet-tools.json`).
 *
 * Today (TAM-141 + TAM-143 + TAM-144 + TAM-145 + TAM-148):
 *  - Activity-bar entry + `Tamp ▸ Targets` tree from `tamp --list --format=json`.
 *  - Run / Dry Run from tree, CodeLenses, or command palette → integrated terminal.
 *  - View Plan opens a webview side panel with the dep-first ordered target list,
 *    computed client-side from the catalog graph (no second CLI call).
 *  - Inline CodeLenses above every `Target Foo => _ => _.…` declaration.
 *  - Dedicated **Tamp** output channel + status-bar item.
 */
export function activate(context: vscode.ExtensionContext): void {
    log.info("activating tamp-vscode");

    const provider = new TampTargetsProvider();
    const lensProvider = new TampCodeLensProvider();
    const statusBar = new TampStatusBar();
    const planView = new TampPlanView(context.extensionUri);
    const history = new RunHistory(context);

    const treeView = vscode.window.createTreeView("tamp.targets", {
        treeDataProvider: provider,
        showCollapseAll: false,
    });

    const executeCommand = (mode: RunMode) =>
        vscode.commands.registerCommand(
            mode === "run" ? "tamp.runTarget" : "tamp.dryRunTarget",
            async (arg: unknown) => {
                const verb = mode === "run" ? "run" : "dry-run";
                const name = await resolveTargetName(provider, arg, verb);
                if (!name) return;
                log.info(`invoke ${mode} → ${name}`);
                await invokeTarget(provider, name, mode, history);
            },
        );

    context.subscriptions.push(
        treeView,
        statusBar,
        planView,
        provider.onDidChangeStatus(state => statusBar.set(state)),
        vscode.languages.registerCodeLensProvider(
            { language: "csharp", scheme: "file" },
            lensProvider,
        ),
        vscode.languages.registerHoverProvider(
            { language: "csharp", scheme: "file" },
            new TampHoverProvider(),
        ),
        vscode.commands.registerCommand("tamp.refreshTargets", async () => {
            await provider.refresh();
            lensProvider.fire();
        }),
        vscode.commands.registerCommand("tamp.showOutput", () => log.show(true)),
        vscode.commands.registerCommand("tamp.runTargetWithParams", async (arg: unknown) => {
            const name = await resolveTargetName(provider, arg, "run with parameters");
            if (!name) return;

            // Reload the catalog so the parameter list is current (the
            // user may have edited Build.cs since the last refresh).
            const result = await loadCatalogForFirstTampWorkspace();
            if (result.kind !== "loaded" || isCatalogError(result.catalog)) {
                await vscode.window.showWarningMessage(
                    "Tamp: catalog isn't loaded — check the Tamp output channel.",
                );
                return;
            }
            const values = await promptForParameters(context, name, result.catalog.parameters);
            if (!values) return;   // user cancelled
            const paramArgs = paramsToArgs(values);
            log.info(`invoke run+params → ${name} ${paramArgs.join(" ")}`);
            await invokeTarget(provider, name, "run", history, paramArgs);
        }),
        vscode.commands.registerCommand("tamp.showRunHistory", async () => {
            const entries = await history.list();
            if (entries.length === 0) {
                await vscode.window.showInformationMessage(
                    "Tamp: no run history yet — run a target first.",
                );
                return;
            }
            const picked = await vscode.window.showQuickPick(
                entries.map(e => historyToQuickPick(e)),
                { placeHolder: "Re-run a recent Tamp invocation", matchOnDescription: true },
            );
            if (!picked) return;
            log.info(`re-run from history: ${picked.entry.mode} ${picked.entry.target}`);
            await invokeTarget(provider, picked.entry.target, picked.entry.mode, history);
        }),
        vscode.commands.registerCommand("tamp.viewPlan", async (arg: unknown) => {
            const name = await resolveTargetName(provider, arg, "view the plan for");
            if (!name) return;
            log.info(`view plan → ${name}`);
            await planView.show(name);
        }),
        executeCommand("run"),
        executeCommand("dry-run"),
        // Refresh on workspace-folder change (multi-root add/remove).
        vscode.workspace.onDidChangeWorkspaceFolders(() => provider.refresh()),
        // Output channel is the longest-lived resource — dispose it last.
        { dispose: () => log.dispose() },
    );

    void provider.refresh();
}

export function deactivate(): void {
    // VS Code disposes the tree view, lens provider, status bar, plan
    // view, and command registrations via the subscriptions list.
}

/** Format a history entry for the run-history quick-pick. */
function historyToQuickPick(entry: HistoryEntry): vscode.QuickPickItem & { entry: HistoryEntry } {
    const when = new Date(entry.timestamp_ms);
    const ago = humanizeAgo(Date.now() - entry.timestamp_ms);
    const outcome = entry.exit_code === 0 ? "$(pass)" : "$(error)";
    const modeBadge = entry.mode === "dry-run" ? " (dry-run)" : "";
    return {
        label: `${outcome} ${entry.target}${modeBadge}`,
        description: `${(entry.duration_ms / 1000).toFixed(1)}s · ${ago}`,
        detail: when.toLocaleString(),
        entry,
    };
}

function humanizeAgo(ms: number): string {
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s}s ago`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h}h ago`;
    const d = Math.round(h / 24);
    return `${d}d ago`;
}
