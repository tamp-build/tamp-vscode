import * as cp from "node:child_process";
import { statSync } from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";

/**
 * Typed mirror of <c>TampBuild.TargetCatalogDto</c> in <c>Tamp.Core</c>.
 * The JSON shape is the public contract emitted by
 * <c>dotnet tamp --list --format=json</c>; keep this in sync with
 * <c>src/Tamp.Core/TampBuild.ListJson.cs</c>.
 */
export interface TargetCatalog {
    tamp_version: string;
    build_assembly: string;
    defaults: string[];
    targets: TargetEntry[];
    parameters: ParameterEntry[];
}

export interface TargetEntry {
    name: string;
    description?: string;
    phase?: string;
    tags: string[];
    top_level: boolean;
    is_default: boolean;
    depends_on: string[];
    order_after: string[];
    order_before: string[];
    triggers: string[];
    triggered_by: string[];
    on_failure_of: string[];
    requires_network: boolean;
    requires_docker: boolean;
    requires_admin: boolean;
    failure_mode: string;
    idempotent: boolean;
    timeout_ms: number | null;
    tool_requirements: { tool: string; min_version?: string }[];
}

export interface ParameterEntry {
    name: string;
    type: string;
    description?: string;
    default?: string;
    env_var: string;
    required: boolean;
}

/**
 * Resolve the Tamp workspace root inside a VS Code workspace folder.
 *
 * Returns the folder that contains `build/Build.cs` (the canonical Tamp
 * layout). Returns null if the folder isn't Tamp-managed — the caller
 * should hide the tree's contents when that happens.
 */
export function resolveTampRoot(workspaceFolder: vscode.WorkspaceFolder): string | null {
    const buildCs = vscode.Uri.joinPath(workspaceFolder.uri, "build", "Build.cs");
    try {
        // Cheap sync stat — activation already gated on `workspaceContains`
        // so the file is almost certainly there. Caller still handles null
        // because a contributor can delete Build.cs mid-session.
        if (statSync(buildCs.fsPath).isFile()) return workspaceFolder.uri.fsPath;
    } catch {
        // fall through — return null
    }
    return null;
}

/**
 * Spawn `dotnet tamp --list --format=json` in the given workspace root
 * and parse the catalog. Errors produced by the CLI (compile error in
 * Build.cs, dotnet-tamp tool missing, etc.) are surfaced as
 * <see cref="CatalogError"/> rather than thrown — the tree renders them
 * as a single diagnostic node so the user sees the friction without
 * digging through the developer console.
 */
export async function loadCatalog(tampRoot: string): Promise<TargetCatalog | CatalogError> {
    return new Promise(resolve => {
        const child = cp.spawn("dotnet", ["tamp", "--list", "--format=json"], {
            cwd: tampRoot,
            env: process.env,
            shell: false,
        });

        let stdout = "";
        let stderr = "";
        child.stdout.on("data", chunk => (stdout += chunk.toString()));
        child.stderr.on("data", chunk => (stderr += chunk.toString()));

        child.on("error", err => {
            resolve({
                kind: "spawn-failed",
                message: err.message,
                hint: "Is `dotnet` on your PATH? Install the .NET SDK and re-open the workspace.",
            });
        });

        child.on("close", code => {
            if (code !== 0) {
                resolve({
                    kind: "exit-nonzero",
                    code: code ?? -1,
                    stderr: stderr.trim() || stdout.trim(),
                    hint:
                        code === 127 || /tool.*not.*found/i.test(stderr)
                            ? "The `dotnet-tamp` local tool may not be restored. Run `dotnet tool restore` in this workspace."
                            : "`dotnet tamp --list` returned a non-zero exit. Inspect the stderr above.",
                });
                return;
            }

            // The CLI's JSON output is preceded by the framework banner on stdout.
            // The catalog itself is the LAST JSON object in stdout; find the
            // last '{' that starts at column 0 (the catalog is `WriteIndented`,
            // so its opening brace is column 0 of its own line).
            const lastBrace = stdout.lastIndexOf("\n{");
            const jsonStart = lastBrace >= 0 ? lastBrace + 1 : stdout.indexOf("{");
            if (jsonStart < 0) {
                // dotnet-tamp < 1.4.0 silently ignored unknown `--format` flags
                // and printed the text listing. Detect that shape so adopters
                // see an actionable hint rather than a generic parse error.
                const looksLikeTextListing = /^[A-Z][A-Za-z0-9_]*(\s+—\s+.*)?$/m.test(stdout);
                resolve({
                    kind: "cli-too-old",
                    hint:
                        "This workspace's build project pins a Tamp.Core older than 1.9.0 — the version that introduced " +
                        "`--format=json` (TAM-139). Two paths: (1) bump `<PackageVersion Include=\"Tamp.Core\" ...>` in " +
                        "this repo's `Directory.Packages.props` to >= 1.9.0, or (2) update your global tool with " +
                        "`dotnet tool update -g dotnet-tamp` if it's the one that's stale.",
                    rawStdoutPreview: looksLikeTextListing
                        ? stdout.split("\n").slice(0, 3).join("\n")
                        : stdout.slice(0, 200),
                });
                return;
            }
            try {
                const parsed = JSON.parse(stdout.slice(jsonStart)) as TargetCatalog;
                resolve(parsed);
            } catch (e) {
                resolve({
                    kind: "parse-failed",
                    message: e instanceof Error ? e.message : String(e),
                    stderr: stderr.trim(),
                });
            }
        });
    });
}

export type CatalogError =
    | { kind: "spawn-failed"; message: string; hint: string }
    | { kind: "exit-nonzero"; code: number; stderr: string; hint: string }
    | { kind: "parse-failed"; message: string; stderr: string }
    | { kind: "cli-too-old"; hint: string; rawStdoutPreview: string };

export function isCatalogError(value: TargetCatalog | CatalogError): value is CatalogError {
    return "kind" in value;
}

/**
 * Result of trying to load the catalog from the current workspace.
 * Discriminated on <c>kind</c> so callers can switch exhaustively.
 */
export type WorkspaceCatalogResult =
    | { kind: "no-workspace" }
    | { kind: "not-tamp-managed"; workspaceLabel: string }
    | {
          kind: "loaded";
          workspaceFolder: vscode.WorkspaceFolder;
          tampRoot: string;
          catalog: TargetCatalog | CatalogError;
      };

/**
 * Convenience — find the first workspace folder that is Tamp-managed
 * and load its catalog. Multi-root workspaces with multiple Tamp
 * scripts will need a per-folder picker later (filed under a future
 * polish ticket; v0.1 picks the first match deterministically).
 */
export async function loadCatalogForFirstTampWorkspace(): Promise<WorkspaceCatalogResult> {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) return { kind: "no-workspace" };

    for (const folder of folders) {
        const root = resolveTampRoot(folder);
        if (!root) continue;
        const catalog = await loadCatalog(root);
        return { kind: "loaded", workspaceFolder: folder, tampRoot: root, catalog };
    }

    return { kind: "not-tamp-managed", workspaceLabel: folders[0].name };
}

/** Resolved path to a target's Build.cs declaration, if locatable. */
export function tryResolveBuildCs(tampRoot: string): vscode.Uri | null {
    const p = path.join(tampRoot, "build", "Build.cs");
    try {
        statSync(p);
        return vscode.Uri.file(p);
    } catch {
        return null;
    }
}
