import * as vscode from "vscode";
import { loadCatalogForFirstTampWorkspace, isCatalogError, type TargetEntry } from "./tampCli";

/**
 * Hover popup for identifiers inside Tamp build scripts (TAM-149).
 *
 * Two surfaces:
 *  1. Target names — when the word under the cursor matches a target
 *     in the loaded catalog, render the same description / deps /
 *     phase / capability picture the tree tooltip uses, plus a deep
 *     link to the wiki's Build Script Authoring page.
 *  2. Wrapper namespaces — `DotNet`, `Yarn`, `Docker`, `Vite`, etc.
 *     resolve to a link to the wrapper's per-tool wiki page so users
 *     can jump from `DotNet.Build(...)` straight to the canonical
 *     example shapes.
 *
 * Catalog is fetched fresh per hover; the call is cheap when the
 * catalog is already cached upstream, and it avoids any synchronization
 * gymnastics between the hover provider and the tree provider.
 */
export class TampHoverProvider implements vscode.HoverProvider {
    private static readonly _wrapperWikiPages = new Map<string, string>([
        ["DotNet",        "Tamp-NetCli"],
        ["Yarn",          "Tamp-Yarn"],
        ["YarnWorkspaces", "Tamp-Yarn"],
        ["YarnNpm",       "Tamp-Yarn"],
        ["Vite",          "Tamp-Vite"],
        ["Docker",        "Tamp-Docker"],
        ["Playwright",    "Tamp-Playwright"],
        ["Turbo",         "Tamp-Turbo"],
        ["TruffleHog",    "Tamp-TruffleHog"],
        ["CodeQL",        "Tamp-CodeQL"],
        ["GraphQLCodegen", "Tamp-GraphQLCodegen"],
        ["Grype",         "Tamp-Grype"],
        ["Syft",          "Tamp-Syft"],
        ["Sonar",         "Tamp-Sonar"],
        ["SonarScanner",  "Tamp-Sonar"],
    ]);

    async provideHover(
        document: vscode.TextDocument,
        position: vscode.Position,
    ): Promise<vscode.Hover | undefined> {
        if (!isTampBuildScript(document)) return undefined;
        const wordRange = document.getWordRangeAtPosition(position, /\b[A-Za-z_]\w*\b/);
        if (!wordRange) return undefined;
        const word = document.getText(wordRange);

        // Wrapper namespace → per-tool wiki page (cheap; no catalog load).
        const wrapperPage = TampHoverProvider._wrapperWikiPages.get(word);
        if (wrapperPage) return wrapperHover(word, wrapperPage, wordRange);

        // Target name → catalog lookup. Load is fast when warm.
        const result = await loadCatalogForFirstTampWorkspace();
        if (result.kind !== "loaded" || isCatalogError(result.catalog)) return undefined;

        const entry = result.catalog.targets.find(t => t.name === word);
        if (!entry) return undefined;
        return targetHover(entry, wordRange);
    }
}

function isTampBuildScript(document: vscode.TextDocument): boolean {
    if (document.languageId !== "csharp") return false;
    const path = document.uri.fsPath.replace(/\\/g, "/");
    return /\/(?:build|_build|\.tamp\/build)\//.test(path);
}

function wrapperHover(word: string, wikiPage: string, range: vscode.Range): vscode.Hover {
    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = true;
    md.supportHtml = false;
    md.appendMarkdown(`**${word}** — Tamp wrapper facade\n\n`);
    md.appendMarkdown(
        `[Open Tamp wiki → ${wikiPage}](https://github.com/tamp-build/tamp/wiki/${wikiPage})\n`,
    );
    return new vscode.Hover(md, range);
}

function targetHover(t: TargetEntry, range: vscode.Range): vscode.Hover {
    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = true;
    md.appendMarkdown(`**${t.name}**${t.is_default ? " · _default_" : ""}${!t.top_level ? " · _internal_" : ""}\n\n`);
    if (t.description) md.appendMarkdown(`${t.description}\n\n`);
    if (t.depends_on.length > 0) {
        md.appendMarkdown(`**Depends on:** ${t.depends_on.map(d => "`" + d + "`").join(" · ")}\n\n`);
    }
    if (t.triggers.length > 0) {
        md.appendMarkdown(`**Triggers:** ${t.triggers.map(d => "`" + d + "`").join(" · ")}\n\n`);
    }
    if (t.on_failure_of.length > 0) {
        md.appendMarkdown(`**On failure of:** ${t.on_failure_of.map(d => "`" + d + "`").join(" · ")}\n\n`);
    }
    if (t.phase) md.appendMarkdown(`**Phase:** \`${t.phase}\`\n\n`);
    const caps: string[] = [];
    if (t.requires_network) caps.push("network");
    if (t.requires_docker) caps.push("docker");
    if (t.requires_admin) caps.push("admin");
    if (caps.length > 0) md.appendMarkdown(`**Requires:** ${caps.join(", ")}\n\n`);
    md.appendMarkdown("---\n\n");
    md.appendMarkdown(
        "[Run](command:tamp.runTarget?" +
            encodeURIComponent(JSON.stringify(t.name)) +
            ") · [Dry Run](command:tamp.dryRunTarget?" +
            encodeURIComponent(JSON.stringify(t.name)) +
            ") · [View Plan](command:tamp.viewPlan?" +
            encodeURIComponent(JSON.stringify(t.name)) +
            ")\n\n",
    );
    md.appendMarkdown(
        "[Tamp wiki → Build Script Authoring](https://github.com/tamp-build/tamp/wiki/Build-Script-Authoring)\n",
    );
    return new vscode.Hover(md, range);
}
