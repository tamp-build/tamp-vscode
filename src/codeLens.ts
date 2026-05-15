import * as vscode from "vscode";

/**
 * Emits inline **Run · Dry Run · View Plan** CodeLenses above every
 * `Target Foo => _ => _.…` declaration in a Tamp build script
 * (TAM-144). Detection is regex-based — we don't pull in a C# parser
 * for v0.1; the canonical declaration shape is structurally simple and
 * users who deviate from it can run targets via the tree view instead.
 *
 * Each lens fires the same polymorphic command the tree-view context
 * menu uses (`tamp.runTarget` / `tamp.dryRunTarget` / `tamp.viewPlan`),
 * passing the target name as a string. The handler downstream branches
 * on argument type — TreeNode for the tree path, string for the lens.
 */
export class TampCodeLensProvider implements vscode.CodeLensProvider {
    private readonly _onDidChange = new vscode.EventEmitter<void>();
    readonly onDidChangeCodeLenses = this._onDidChange.event;

    /** Re-emit lenses (e.g. when the catalog refreshes). */
    fire(): void {
        this._onDidChange.fire();
    }

    provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
        if (!isTampBuildScript(document)) return [];

        const lenses: vscode.CodeLens[] = [];
        const text = document.getText();

        // Match `Target Foo => _ => _` with optional leading whitespace, attributes,
        // or access modifier. Group 1 captures the target identifier.
        const re = /^\s*(?:\[[^\]]*\]\s*)*(?:public\s+|internal\s+|private\s+|protected\s+)?Target\s+([A-Za-z_]\w*)\s*=>\s*_\s*=>\s*_\b/gm;

        for (let m = re.exec(text); m !== null; m = re.exec(text)) {
            const targetName = m[1];
            const lineStart = document.positionAt(m.index);
            const range = new vscode.Range(lineStart, lineStart);

            lenses.push(
                new vscode.CodeLens(range, {
                    title: "$(play) Run",
                    command: "tamp.runTarget",
                    arguments: [targetName],
                    tooltip: `Run target '${targetName}' via dotnet tamp`,
                }),
                new vscode.CodeLens(range, {
                    title: "$(debug-alt) Dry Run",
                    command: "tamp.dryRunTarget",
                    arguments: [targetName],
                    tooltip: `Dry-run '${targetName}' — print every CommandPlan, execute nothing`,
                }),
                new vscode.CodeLens(range, {
                    title: "$(list-tree) View Plan",
                    command: "tamp.viewPlan",
                    arguments: [targetName],
                    tooltip: `Render the dependency graph for '${targetName}'`,
                }),
            );
        }

        return lenses;
    }
}

/**
 * Heuristic: a C# file is a Tamp build script when it lives under a
 * `build/` (or `_build/` / `.tamp/build/`) directory anywhere up the
 * tree. The activation gate already requires `build/Build.cs`, but
 * adopters can split their build into multiple .cs files in the same
 * dir; covering all of them is cheaper than only matching `Build.cs`.
 */
function isTampBuildScript(document: vscode.TextDocument): boolean {
    if (document.languageId !== "csharp") return false;
    const path = document.uri.fsPath.replace(/\\/g, "/");
    return /\/(?:build|_build|\.tamp\/build)\//.test(path);
}
