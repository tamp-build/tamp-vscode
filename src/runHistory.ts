import * as vscode from "vscode";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { log } from "./output";

/** One row in the per-workspace run-history log. */
export interface HistoryEntry {
    target: string;
    mode: "run" | "dry-run";
    timestamp_ms: number;
    duration_ms: number;
    exit_code: number;
    tamp_version: string | null;
}

interface HistoryFile {
    schema: 1;
    entries: HistoryEntry[];
}

const HISTORY_FILE_REL = ".vscode/tamp-history.json";
const MAX_ENTRIES = 50;
const GITIGNORE_REMINDER_KEY = "tamp.runHistory.gitignorePromptDismissed";

/**
 * Per-workspace run-history store (TAM-147). Persists the last 50
 * Tamp invocations to `.vscode/tamp-history.json`. On the first write
 * in a git-tracked workspace, prompts the user to add the file to
 * `.gitignore`; per-user "Don't ask again" is stored in workspace
 * state.
 *
 * Storage shape is intentionally JSON-on-disk (rather than VS Code
 * memento) so a contributor pairing in the same workspace can see
 * what the other ran without sharing extension state.
 */
export class RunHistory {
    constructor(private readonly _context: vscode.ExtensionContext) {}

    /** Append an entry; trims to the last MAX_ENTRIES. */
    async record(entry: HistoryEntry): Promise<void> {
        const workspaceRoot = firstWorkspaceFolder();
        if (!workspaceRoot) return;

        const file = await this.loadFor(workspaceRoot);
        file.entries.push(entry);
        if (file.entries.length > MAX_ENTRIES) {
            file.entries.splice(0, file.entries.length - MAX_ENTRIES);
        }

        await this.writeFor(workspaceRoot, file);
        await this.maybePromptGitignore(workspaceRoot);
    }

    /** Return the latest entries (most-recent first). */
    async list(): Promise<HistoryEntry[]> {
        const workspaceRoot = firstWorkspaceFolder();
        if (!workspaceRoot) return [];
        const file = await this.loadFor(workspaceRoot);
        return [...file.entries].reverse();
    }

    private async loadFor(workspaceRoot: string): Promise<HistoryFile> {
        const fullPath = path.join(workspaceRoot, HISTORY_FILE_REL);
        try {
            const raw = await fs.readFile(fullPath, "utf-8");
            const parsed = JSON.parse(raw) as HistoryFile;
            if (parsed.schema !== 1 || !Array.isArray(parsed.entries)) {
                log.warn(`run-history file at ${fullPath} has an unrecognized schema; starting fresh`);
                return { schema: 1, entries: [] };
            }
            return parsed;
        } catch (e) {
            const code = (e as NodeJS.ErrnoException).code;
            if (code !== "ENOENT") log.warn(`run-history load failed (${code ?? "unknown"}); starting fresh`);
            return { schema: 1, entries: [] };
        }
    }

    private async writeFor(workspaceRoot: string, file: HistoryFile): Promise<void> {
        const fullPath = path.join(workspaceRoot, HISTORY_FILE_REL);
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, JSON.stringify(file, null, 2) + "\n", "utf-8");
    }

    /**
     * Show a one-shot prompt asking the user to add
     * `.vscode/tamp-history.json` to `.gitignore`. Skipped if:
     *  - the workspace isn't a git repo (no `.git` dir)
     *  - a `.gitignore` already covers the file
     *  - the user has already picked "Don't ask again"
     */
    private async maybePromptGitignore(workspaceRoot: string): Promise<void> {
        if (this._context.workspaceState.get<boolean>(GITIGNORE_REMINDER_KEY)) return;

        try {
            await fs.stat(path.join(workspaceRoot, ".git"));
        } catch {
            return; // not a git repo — no .gitignore to prompt about
        }

        const gitignorePath = path.join(workspaceRoot, ".gitignore");
        let existing = "";
        try {
            existing = await fs.readFile(gitignorePath, "utf-8");
        } catch {
            // No .gitignore at all — still worth prompting (creates one).
        }
        if (coversTampHistory(existing)) {
            // Already covered by a broader rule like `.vscode/` — record
            // that fact so we don't re-stat on every subsequent write.
            await this._context.workspaceState.update(GITIGNORE_REMINDER_KEY, true);
            return;
        }

        const pick = await vscode.window.showInformationMessage(
            "Tamp records build runs to `.vscode/tamp-history.json`. Add it to `.gitignore`?",
            { modal: false },
            "Add to .gitignore",
            "Not now",
            "Don't ask again",
        );

        if (pick === "Add to .gitignore") {
            const next = existing.endsWith("\n") || existing.length === 0
                ? existing + "\n# Tamp VS Code extension run history\n.vscode/tamp-history.json\n"
                : existing + "\n\n# Tamp VS Code extension run history\n.vscode/tamp-history.json\n";
            await fs.writeFile(gitignorePath, next, "utf-8");
            await this._context.workspaceState.update(GITIGNORE_REMINDER_KEY, true);
            log.info(`appended .vscode/tamp-history.json to ${gitignorePath}`);
        } else if (pick === "Don't ask again") {
            await this._context.workspaceState.update(GITIGNORE_REMINDER_KEY, true);
        }
        // "Not now" → leave the prompt pending; we'll ask again next write.
    }
}

function firstWorkspaceFolder(): string | null {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) return null;
    return folders[0].uri.fsPath;
}

function coversTampHistory(gitignore: string): boolean {
    if (!gitignore) return false;
    // Strip trailing whitespace per line, drop comments + blanks.
    const lines = gitignore
        .split(/\r?\n/)
        .map(l => l.split("#")[0].trim())
        .filter(Boolean);
    for (const l of lines) {
        if (l === ".vscode/tamp-history.json") return true;
        if (l === ".vscode/" || l === ".vscode" || l === ".vscode/*") return true;
        if (l === ".vscode/*.json") return true;
        // Bare `*.json` deliberately NOT treated as coverage — it's too
        // broad a glob to silently absorb our file into.
    }
    return false;
}
