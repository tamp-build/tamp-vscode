import * as vscode from "vscode";
import { TampTargetsProvider } from "./targetsProvider";
import { invokeTarget, resolveTargetName, type RunMode } from "./run";
import { TampCodeLensProvider } from "./codeLens";
import { TampStatusBar } from "./statusBar";
import { TampPlanView } from "./planView";
import { TampHoverProvider } from "./hoverProvider";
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
                await invokeTarget(provider, name, mode);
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
