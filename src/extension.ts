import * as vscode from "vscode";
import { TampTargetsProvider } from "./targetsProvider";
import { invokeTarget, resolveTargetName, type RunMode } from "./run";
import { TampCodeLensProvider } from "./codeLens";

/**
 * Entry point. VS Code calls this when an activation event fires (see
 * `activationEvents` in package.json — `workspaceContains:build/Build.cs`
 * or `workspaceContains:.config/dotnet-tools.json`).
 *
 * Today (TAM-141 + TAM-143 + TAM-144):
 *  - Activity-bar entry + `Tamp ▸ Targets` tree powered by `tamp --list --format=json`.
 *  - Right-click each target in the tree → Run / Dry Run / View Plan.
 *  - Inline CodeLenses above every `Target Foo => _ => _.…` declaration in build script files.
 *  - Per-session run-state tracking with idle/running/success/failure icon transitions.
 */
export function activate(context: vscode.ExtensionContext): void {
    const provider = new TampTargetsProvider();
    const lensProvider = new TampCodeLensProvider();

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
                await invokeTarget(provider, name, mode);
            },
        );

    context.subscriptions.push(
        treeView,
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
        runCommand("run", "run"),
        runCommand("dry-run", "dry-run"),
        runCommand("plan", "view the plan for"),
        // Refresh on workspace-folder change (multi-root add/remove).
        vscode.workspace.onDidChangeWorkspaceFolders(() => provider.refresh()),
    );

    void provider.refresh();
}

export function deactivate(): void {
    // VS Code disposes the tree view, lens provider, and command
    // registrations via the subscriptions list.
}
