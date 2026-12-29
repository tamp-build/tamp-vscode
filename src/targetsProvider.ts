import * as vscode from "vscode";
import {
    loadCatalogForFirstTampWorkspace,
    isCatalogError,
    type TargetEntry,
    type CatalogError,
} from "./tampCli";
import { log } from "./output";
import type { CatalogState } from "./statusBar";

/** In-memory per-session run state for each target. */
export type RunState = "idle" | "running" | "success" | "failure";

/**
 * Tree-view data provider for the **Tamp ▸ Targets** view. Pulls the
 * target catalog via <c>dotnet tamp --list --format=json</c>, renders
 * one node per top-level target, and tracks a per-session run state
 * map so the icon reflects what just happened.
 */
export class TampTargetsProvider implements vscode.TreeDataProvider<TargetNode> {
    private readonly _onDidChange = new vscode.EventEmitter<TargetNode | undefined>();
    readonly onDidChangeTreeData = this._onDidChange.event;

    private readonly _onDidChangeStatus = new vscode.EventEmitter<CatalogState>();
    /** Emits whenever the catalog-load lifecycle moves through a state. */
    readonly onDidChangeStatus = this._onDidChangeStatus.event;

    private _nodes: TargetNode[] = [];
    private _errorNode: TargetNode | null = null;
    private _tampRoot: string | null = null;
    private readonly _runStates = new Map<string, RunState>();

    /** Workspace-resolved Tamp root, or null if no Tamp script is detected. */
    get tampRoot(): string | null {
        return this._tampRoot;
    }

    /** The targets in the tree, in tree order. Empty until a catalog has loaded, and when it failed to load. */
    get targets(): TargetEntry[] {
        return this._nodes.flatMap(n => n.target ?? []);
    }

    /** Re-runs target discovery and fires a tree refresh. */
    async refresh(): Promise<void> {
        this._onDidChangeStatus.fire({ kind: "loading" });
        log.info("refreshing catalog…");

        const result = await loadCatalogForFirstTampWorkspace();

        this._nodes = [];
        this._errorNode = null;
        this._tampRoot = null;

        switch (result.kind) {
            case "no-workspace":
                log.info("no workspace folder open — hiding tree");
                this._onDidChangeStatus.fire({ kind: "no-workspace" });
                this._onDidChange.fire(undefined);
                return;

            case "not-tamp-managed":
                log.info(`workspace '${result.workspaceLabel}' has no build/Build.cs — hiding tree`);
                this._onDidChangeStatus.fire({ kind: "not-tamp-managed" });
                this._onDidChange.fire(undefined);
                return;

            case "loaded": {
                this._tampRoot = result.tampRoot;
                if (isCatalogError(result.catalog)) {
                    const err = result.catalog;
                    this._errorNode = TargetNode.forError(err);
                    log.error(`catalog load failed: ${err.kind}`);
                    if (err.kind === "exit-nonzero") {
                        log.block("stderr", err.stderr);
                        log.info(`hint: ${err.hint}`);
                    } else if (err.kind === "spawn-failed") {
                        log.info(`hint: ${err.hint}`);
                    } else if (err.kind === "cli-too-old") {
                        log.info(`hint: ${err.hint}`);
                        log.block("stdout preview", err.rawStdoutPreview);
                    } else {
                        log.info(`parse error: ${err.message}`);
                        log.block("stderr", err.stderr);
                    }
                    this._onDidChangeStatus.fire({ kind: "error", summary: summarizeError(err) });
                    this._onDidChange.fire(undefined);
                    return;
                }
                const topLevel = result.catalog.targets.filter(t => t.top_level);
                topLevel.sort((a, b) => a.name.localeCompare(b.name));
                this._nodes = topLevel.map(t =>
                    TargetNode.forTarget(t, this._runStates.get(t.name) ?? "idle"),
                );
                log.info(`catalog loaded — ${topLevel.length} top-level target${topLevel.length === 1 ? "" : "s"} (tamp ${result.catalog.tamp_version})`);
                this._onDidChangeStatus.fire({
                    kind: "ready",
                    targetCount: topLevel.length,
                    tampVersion: result.catalog.tamp_version,
                });
                this._onDidChange.fire(undefined);
                return;
            }
        }
    }

    /** Update the in-memory run state for a target and re-emit the affected node. */
    setRunState(targetName: string, state: RunState): void {
        this._runStates.set(targetName, state);
        for (let i = 0; i < this._nodes.length; i++) {
            if (this._nodes[i].targetName === targetName && this._nodes[i].target) {
                this._nodes[i] = TargetNode.forTarget(this._nodes[i].target!, state);
                this._onDidChange.fire(this._nodes[i]);
                return;
            }
        }
    }

    getTreeItem(element: TargetNode): vscode.TreeItem {
        return element.toTreeItem();
    }

    getChildren(element?: TargetNode): vscode.ProviderResult<TargetNode[]> {
        if (element) return [];
        if (this._errorNode) return [this._errorNode];
        return this._nodes;
    }
}

/**
 * One row in the targets view. Either represents a real target (which
 * is invokable via the run/dry-run commands) or a diagnostic placeholder
 * for catalog-load failures.
 */
export class TargetNode {
    private constructor(
        readonly kind: "target" | "error",
        readonly targetName: string,
        readonly target: TargetEntry | null,
        readonly runState: RunState,
        readonly errorPayload: CatalogError | null,
    ) {}

    static forTarget(target: TargetEntry, runState: RunState): TargetNode {
        return new TargetNode("target", target.name, target, runState, null);
    }

    static forError(err: CatalogError): TargetNode {
        return new TargetNode("error", "<catalog-error>", null, "idle", err);
    }

    toTreeItem(): vscode.TreeItem {
        if (this.kind === "error") {
            const err = this.errorPayload!;
            const summary =
                err.kind === "spawn-failed"
                    ? `Couldn't spawn dotnet — ${err.message}`
                    : err.kind === "exit-nonzero"
                    ? `tamp --list exited ${err.code}`
                    : err.kind === "cli-too-old"
                    ? "dotnet-tamp is too old"
                    : `Couldn't parse tamp --list output`;
            const item = new vscode.TreeItem(summary, vscode.TreeItemCollapsibleState.None);
            item.contextValue = "tampCatalogError";
            item.iconPath = new vscode.ThemeIcon("error", new vscode.ThemeColor("errorForeground"));
            const hint =
                err.kind === "cli-too-old" || err.kind === "spawn-failed" || err.kind === "exit-nonzero"
                    ? err.hint
                    : err.kind === "parse-failed"
                    ? err.stderr
                    : "";
            item.tooltip = new vscode.MarkdownString(
                `**${summary}**\n\n` + (hint ? "```\n" + hint + "\n```\n" : ""),
            );
            return item;
        }

        const t = this.target!;
        const item = new vscode.TreeItem(t.name, vscode.TreeItemCollapsibleState.None);
        item.contextValue = "tampTarget";
        item.iconPath = stateIcon(this.runState);
        item.description = t.is_default
            ? "default" + (t.description ? " · " + t.description : "")
            : t.description;
        item.tooltip = buildTargetTooltip(t, this.runState);
        return item;
    }
}

function stateIcon(state: RunState): vscode.ThemeIcon {
    switch (state) {
        case "running":
            return new vscode.ThemeIcon("loading~spin");
        case "success":
            return new vscode.ThemeIcon("pass", new vscode.ThemeColor("testing.iconPassed"));
        case "failure":
            return new vscode.ThemeIcon("error", new vscode.ThemeColor("testing.iconFailed"));
        case "idle":
        default:
            return new vscode.ThemeIcon("symbol-method");
    }
}

function summarizeError(err: CatalogError): string {
    switch (err.kind) {
        case "spawn-failed":   return `dotnet not on PATH`;
        case "exit-nonzero":   return `tamp --list exited ${err.code}`;
        case "cli-too-old":    return `dotnet-tamp too old for --format=json`;
        case "parse-failed":   return `couldn't parse tamp --list output`;
    }
}

function buildTargetTooltip(t: TargetEntry, state: RunState): vscode.MarkdownString {
    const md = new vscode.MarkdownString(undefined, true);
    md.supportThemeIcons = true;
    md.appendMarkdown(`**${t.name}**${t.is_default ? " · _default_" : ""}\n\n`);
    if (t.description) md.appendMarkdown(`${t.description}\n\n`);
    if (state !== "idle") md.appendMarkdown(`Last run: **${state}**\n\n`);
    if (t.depends_on.length > 0) md.appendMarkdown(`Depends on: ${t.depends_on.map(d => "`" + d + "`").join(", ")}\n\n`);
    if (t.phase) md.appendMarkdown(`Phase: \`${t.phase}\`\n\n`);
    const caps: string[] = [];
    if (t.requires_network) caps.push("network");
    if (t.requires_docker) caps.push("docker");
    if (t.requires_admin) caps.push("admin");
    if (caps.length > 0) md.appendMarkdown(`Requires: ${caps.join(", ")}\n\n`);
    return md;
}
