import * as vscode from "vscode";
import { TampTargetsProvider } from "./targetsProvider";
import { invokeTarget, resolveTargetName, type RunMode } from "./run";
import { TampCodeLensProvider } from "./codeLens";
import { TampStatusBar } from "./statusBar";
import { log } from "./output";

/**
 * Entry point. VS Code calls this when an activation event fires (see
 * `activationEvents` in package.json — `workspaceContains:build/Build.cs`
 * or `workspaceContains:.config/dotnet-tools.json`).
 *
 * Today (TAM-141 + TAM-143 + TAM-144 + TAM-145):
 *  - Activity-bar entry + `Tamp ▸ Targets` tree powered by `tamp --list --format=json`.
 *  - Run / Dry Run / View Plan from the tree, the CodeLenses, or the command palette.
 *  - Inline CodeLenses above every `Target Foo => _ => _.…` declaration.
 *  - Dedicated **Tamp** output channel for catalog-load / invocation diagnostics.
 *  - Status-bar item that mirrors the catalog state (loading / target count / error).
 */
export function activate(context: vscode.ExtensionContext): void {
    log.info("activating tamp-vscode");

    const provider = new TampTargetsProvider();
    const lensProvider = new TampCodeLensProvider();
    const statusBar = new TampStatusBar();

    const treeView = vscode.window.createTreeView("tamp.targets", {
        treeDataProvider: provider,
        showCollapseAll: false,
    });

    const runCommand = (mode: RunMode, verb: string) =>
        vscode.commands.registerCommand(
            mode === "run" ? "tamp.runTarget"
            : mode === "dry-run" ? "tamp.dryRunTarget"
            : "tamp.viewPlan",
            async (arg: unknown) => {
                const name = await resolveTargetName(provider, arg, verb);
                if (!name) return;
                log.info(`invoke ${mode} → ${name}`);
                await invokeTarget(provider, name, mode);
            },
        );

    context.subscriptions.push(
        treeView,
        statusBar,
        provider.onDidChangeStatus(state => statusBar.set(state)),
        vscode.languages.registerCodeLensProvider(
            { language: "csharp", scheme: "file" },
            lensProvider,
        ),
        vscode.commands.registerCommand("tamp.refreshTargets", async () => {
            await provider.refresh();
            // Re-emit lenses too — target shape may have changed if the
            // user just edited Build.cs.
            lensProvider.fire();
        }),
        vscode.commands.registerCommand("tamp.showOutput", () => log.show(true)),
        runCommand("run", "run"),
        runCommand("dry-run", "dry-run"),
        runCommand("plan", "view the plan for"),
        // Refresh on workspace-folder change (multi-root add/remove).
        vscode.workspace.onDidChangeWorkspaceFolders(() => provider.refresh()),
        // Output channel is the longest-lived resource — dispose it last.
        { dispose: () => log.dispose() },
    );

    void provider.refresh();
}

export function deactivate(): void {
    // VS Code disposes the tree view, lens provider, status bar, and
    // command registrations via the subscriptions list.
}
