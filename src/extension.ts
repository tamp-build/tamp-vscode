import * as vscode from "vscode";

/**
 * Entry point. VS Code calls this when an activation event fires (see
 * `activationEvents` in package.json — `workspaceContains:build/Build.cs`
 * or `workspaceContains:.config/dotnet-tools.json`).
 *
 * TAM-141 scope: scaffold + skeleton tree provider that proves the
 * activity-bar wiring works end-to-end. The tree is a placeholder; real
 * target discovery lands in TAM-143.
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
        vscode.commands.registerCommand("tamp.runTarget", (node: TampTargetNode | undefined) => {
            // Real implementation lands in TAM-143 — runs `dotnet tamp <name>` via
            // the VS Code task API so output streams to the integrated terminal.
            const name = node?.label ?? "<unknown>";
            vscode.window.showInformationMessage(`Tamp: Run ${name} (not yet implemented — TAM-143)`);
        }),
        vscode.commands.registerCommand("tamp.dryRunTarget", (node: TampTargetNode | undefined) => {
            const name = node?.label ?? "<unknown>";
            vscode.window.showInformationMessage(`Tamp: Dry-run ${name} (not yet implemented — TAM-148)`);
        }),
    );
}

export function deactivate(): void {
    // No persistent resources to tear down in the TAM-141 skeleton.
}

/**
 * Stub data provider. Real discovery (shell out to `dotnet tamp --list
 * --format=json`) lands in TAM-143; for now we return a single
 * "placeholder" node so the view body confirms the activity-bar +
 * view-container + view wiring is correct end-to-end.
 */
class TampTargetsProvider implements vscode.TreeDataProvider<TampTargetNode> {
    private readonly _onDidChangeTreeData = new vscode.EventEmitter<TampTargetNode | undefined>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    refresh(): void {
        this._onDidChangeTreeData.fire(undefined);
    }

    getTreeItem(element: TampTargetNode): vscode.TreeItem {
        const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
        item.contextValue = "tampTarget";
        item.iconPath = new vscode.ThemeIcon("symbol-method");
        item.tooltip = element.tooltip;
        return item;
    }

    getChildren(_element?: TampTargetNode): vscode.ProviderResult<TampTargetNode[]> {
        // Placeholder while target discovery is unimplemented (TAM-143).
        return [
            new TampTargetNode(
                "placeholder",
                "Skeleton node — real targets discovered via `tamp --list-json` in TAM-143.",
            ),
        ];
    }
}

class TampTargetNode {
    constructor(
        public readonly label: string,
        public readonly tooltip: string,
    ) {}
}
