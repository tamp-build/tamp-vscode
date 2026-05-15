import * as vscode from "vscode";
import {
    loadCatalogForFirstTampWorkspace,
    isCatalogError,
    type TargetCatalog,
    type TargetEntry,
} from "./tampCli";
import { log } from "./output";

/**
 * Webview-backed plan preview (TAM-148). One panel per session,
 * reused across invocations so opening "View Plan" on a different
 * target reuses the existing tab instead of stacking new ones.
 *
 * The plan is computed client-side via a topological walk of the
 * catalog's `depends_on` graph — same shape `dotnet tamp <target>
 * --plan` would print, but we already have the graph in memory from
 * the last `--list --format=json` call, so there's no second CLI
 * invocation per preview.
 */
export class TampPlanView {
    private _panel: vscode.WebviewPanel | null = null;
    private readonly _extensionUri: vscode.Uri;

    constructor(extensionUri: vscode.Uri) {
        this._extensionUri = extensionUri;
    }

    /** Open or reveal the panel, then render the plan for `targetName`. */
    async show(targetName: string): Promise<void> {
        const result = await loadCatalogForFirstTampWorkspace();
        if (result.kind !== "loaded") {
            await vscode.window.showWarningMessage(
                "Tamp: open a Tamp-managed workspace before viewing a plan.",
            );
            return;
        }
        if (isCatalogError(result.catalog)) {
            await vscode.window.showWarningMessage(
                "Tamp: catalog isn't loaded — check the Tamp output channel for details.",
            );
            log.show(true);
            return;
        }

        const plan = computePlan(result.catalog, targetName);
        if (plan.kind === "unknown-target") {
            await vscode.window.showWarningMessage(
                `Tamp: no target named '${targetName}' in the current catalog.`,
            );
            return;
        }

        this.ensurePanel();
        this._panel!.title = `Plan: ${targetName}`;
        this._panel!.webview.html = renderPlanHtml(targetName, plan.entries, result.catalog.tamp_version);
        this._panel!.reveal(vscode.ViewColumn.Beside, /* preserveFocus */ true);
    }

    dispose(): void {
        this._panel?.dispose();
        this._panel = null;
    }

    private ensurePanel(): void {
        if (this._panel) return;
        this._panel = vscode.window.createWebviewPanel(
            "tamp.planView",
            "Tamp Plan",
            { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
            {
                enableScripts: false,
                localResourceRoots: [this._extensionUri],
                retainContextWhenHidden: true,
            },
        );
        this._panel.iconPath = vscode.Uri.joinPath(this._extensionUri, "media", "tamping-tool.svg");
        this._panel.onDidDispose(() => (this._panel = null));
    }
}

// ─── plan computation ───────────────────────────────────────────────────

export type PlanResult =
    | { kind: "unknown-target" }
    | { kind: "ok"; entries: TargetEntry[] };

/**
 * Topologically order the targets that `rootName` depends on
 * (transitively) plus the root itself. The order matches what
 * `dotnet tamp <root> --plan` would print:
 *   1. all deps of `rootName`, in dep-first order
 *   2. then `rootName` itself, last
 *
 * Cycles abort the walk and the partial order is returned — Tamp's
 * graph builder already rejects cycles at build time, so this is
 * defense-in-depth against a malformed catalog.
 */
export function computePlan(catalog: TargetCatalog, rootName: string): PlanResult {
    const byName = new Map(catalog.targets.map(t => [t.name, t] as const));
    if (!byName.has(rootName)) return { kind: "unknown-target" };

    const visited = new Set<string>();
    const visiting = new Set<string>();
    const out: TargetEntry[] = [];

    const visit = (name: string): void => {
        if (visited.has(name) || visiting.has(name)) return;
        const t = byName.get(name);
        if (!t) return; // forward edge to an unknown target — skip silently
        visiting.add(name);
        for (const dep of t.depends_on) visit(dep);
        visiting.delete(name);
        visited.add(name);
        out.push(t);
    };

    visit(rootName);
    return { kind: "ok", entries: out };
}

// ─── HTML rendering ─────────────────────────────────────────────────────

function renderPlanHtml(rootName: string, plan: TargetEntry[], tampVersion: string): string {
    const rows = plan
        .map((t, i) => {
            const isRoot = t.name === rootName;
            const depsLine =
                t.depends_on.length > 0
                    ? `<div class="deps">depends on: ${t.depends_on.map(d => `<span class="dep">${escapeHtml(d)}</span>`).join(" ")}</div>`
                    : "";
            const caps: string[] = [];
            if (t.requires_network) caps.push("network");
            if (t.requires_docker) caps.push("docker");
            if (t.requires_admin) caps.push("admin");
            const capsLine = caps.length > 0
                ? `<div class="caps">requires: ${caps.join(", ")}</div>`
                : "";
            const desc = t.description ? `<div class="desc">${escapeHtml(t.description)}</div>` : "";

            return `
                <li class="${isRoot ? "row root" : "row"}">
                    <div class="num">${i + 1}</div>
                    <div class="body">
                        <div class="name">${escapeHtml(t.name)}${isRoot ? ' <span class="badge">target</span>' : ""}</div>
                        ${desc}
                        ${depsLine}
                        ${capsLine}
                    </div>
                </li>`;
        })
        .join("\n");

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none';">
<title>Plan: ${escapeHtml(rootName)}</title>
<style>
    :root {
        color-scheme: light dark;
    }
    body {
        font-family: var(--vscode-font-family);
        font-size: var(--vscode-font-size);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        margin: 0;
        padding: 1rem 1.25rem;
    }
    header {
        border-bottom: 1px solid var(--vscode-panel-border);
        padding-bottom: 0.5rem;
        margin-bottom: 1rem;
    }
    h1 {
        margin: 0 0 0.25rem 0;
        font-size: 1.1rem;
    }
    .subtitle {
        color: var(--vscode-descriptionForeground);
        font-size: 0.85rem;
    }
    ol {
        list-style: none;
        padding: 0;
        margin: 0;
    }
    .row {
        display: flex;
        gap: 0.75rem;
        padding: 0.5rem 0;
        border-bottom: 1px dashed var(--vscode-panel-border);
    }
    .row:last-child {
        border-bottom: none;
    }
    .row.root .name {
        font-weight: 700;
        color: var(--vscode-textLink-activeForeground);
    }
    .num {
        flex: 0 0 1.5rem;
        text-align: right;
        font-variant-numeric: tabular-nums;
        color: var(--vscode-descriptionForeground);
    }
    .body {
        flex: 1 1 auto;
        min-width: 0;
    }
    .name {
        font-family: var(--vscode-editor-font-family);
        font-weight: 500;
    }
    .badge {
        display: inline-block;
        margin-left: 0.4rem;
        padding: 0.05em 0.4em;
        border-radius: 0.6em;
        font-size: 0.7em;
        background: var(--vscode-badge-background);
        color: var(--vscode-badge-foreground);
        vertical-align: middle;
    }
    .desc {
        color: var(--vscode-descriptionForeground);
        font-size: 0.85rem;
        margin-top: 0.15rem;
    }
    .deps,
    .caps {
        margin-top: 0.2rem;
        font-size: 0.78rem;
        color: var(--vscode-descriptionForeground);
    }
    .dep {
        font-family: var(--vscode-editor-font-family);
        padding: 0.05em 0.35em;
        margin-right: 0.25em;
        background: var(--vscode-textBlockQuote-background);
        border-radius: 0.3em;
    }
</style>
</head>
<body>
<header>
    <h1>Plan: ${escapeHtml(rootName)}</h1>
    <div class="subtitle">${plan.length} target${plan.length === 1 ? "" : "s"} · ordered dep-first · Tamp ${escapeHtml(tampVersion)}</div>
</header>
<ol>
${rows}
</ol>
</body>
</html>`;
}

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
