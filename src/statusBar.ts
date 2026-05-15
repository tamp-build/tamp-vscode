import * as vscode from "vscode";

/** Catalog-load lifecycle state surfaced to the status bar (TAM-145). */
export type CatalogState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "no-workspace" }
    | { kind: "not-tamp-managed" }
    | { kind: "ready"; targetCount: number; tampVersion: string }
    | { kind: "error"; summary: string };

/**
 * Status-bar item on the left side that mirrors the Tamp catalog
 * state. Clicking it reveals the Tamp output channel so an operator
 * can read the full diagnostic trail without having to fish through
 * the developer console.
 *
 * Hidden when there's no workspace / no Tamp script — keeps the
 * status bar uncluttered for unrelated repos.
 */
export class TampStatusBar implements vscode.Disposable {
    private readonly _item: vscode.StatusBarItem;

    constructor() {
        this._item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
        this._item.command = "tamp.showOutput";
        this._item.name = "Tamp";
    }

    set(state: CatalogState): void {
        switch (state.kind) {
            case "no-workspace":
            case "not-tamp-managed":
                this._item.hide();
                return;

            case "idle":
                this._item.text = "$(tools) Tamp";
                this._item.tooltip = "Tamp — click to show the output channel";
                this._item.backgroundColor = undefined;
                this._item.show();
                return;

            case "loading":
                this._item.text = "$(loading~spin) Tamp: loading";
                this._item.tooltip = "Running dotnet tamp --list --format=json…";
                this._item.backgroundColor = undefined;
                this._item.show();
                return;

            case "ready":
                this._item.text = `$(tools) Tamp: ${state.targetCount} target${state.targetCount === 1 ? "" : "s"}`;
                this._item.tooltip = new vscode.MarkdownString(
                    `**Tamp ${state.tampVersion}**\n\n` +
                        `${state.targetCount} top-level target${state.targetCount === 1 ? "" : "s"} loaded.\n\n` +
                        "Click to show the output channel.",
                );
                this._item.backgroundColor = undefined;
                this._item.show();
                return;

            case "error":
                this._item.text = "$(error) Tamp: error";
                this._item.tooltip = new vscode.MarkdownString(
                    `**Catalog load failed:** ${state.summary}\n\n` +
                        "Click to show the output channel for the full trail.",
                );
                this._item.backgroundColor = new vscode.ThemeColor("statusBarItem.errorBackground");
                this._item.show();
                return;
        }
    }

    dispose(): void {
        this._item.dispose();
    }
}
