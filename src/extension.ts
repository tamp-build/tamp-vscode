import * as vscode from "vscode";
import { TampTargetsProvider, TargetNode } from "./targetsProvider";
import { runTarget } from "./run";

/**
 * Entry point. VS Code calls this when an activation event fires (see
 * `activationEvents` in package.json — `workspaceContains:build/Build.cs`
 * or `workspaceContains:.config/dotnet-tools.json`).
 *
 * TAM-143 scope: real target tree via `dotnet tamp --list --format=json`
 * + run/dry-run via the Task API + per-session run-state tracking. The
 * skeleton from TAM-141 stays for the activity-bar / view-container /
 * command-stub wiring; this commit replaces the placeholder data
 * provider with one that talks to the real Tamp CLI.
 */
export function activate(context: vscode.ExtensionContext): void {
    const provider = new TampTargetsProvider();
    const treeView = vscode.window.createTreeView("tamp.targets", {
        treeDataProvider: provider,
        showCollapseAll: false,
    });

    context.subscriptions.push(
        treeView,
        vscode.commands.registerCommand("tamp.refreshTargets", () => provider.refresh()),
        vscode.commands.registerCommand("tamp.runTarget", (node: TargetNode | undefined) => {
            if (!node || node.kind !== "target") {
                vscode.window.showWarningMessage("Tamp: select a target in the Targets view first.");
                return;
            }
            return runTarget(provider, node.targetName, { dryRun: false });
        }),
        vscode.commands.registerCommand("tamp.dryRunTarget", (node: TargetNode | undefined) => {
            if (!node || node.kind !== "target") {
                vscode.window.showWarningMessage("Tamp: select a target in the Targets view first.");
                return;
            }
            return runTarget(provider, node.targetName, { dryRun: true });
        }),
        // Refresh the tree whenever workspace folders change (e.g. user
        // adds a Tamp-managed folder mid-session). Cheap — one CLI call.
        vscode.workspace.onDidChangeWorkspaceFolders(() => provider.refresh()),
    );

    // Initial population — kicks off the first `tamp --list --format=json`.
    void provider.refresh();
}

export function deactivate(): void {
    // No persistent resources to tear down — VS Code disposes the
    // tree view and command registrations via the subscriptions list.
}
