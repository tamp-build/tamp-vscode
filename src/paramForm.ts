import * as vscode from "vscode";
import type { ParameterEntry } from "./tampCli";

/** Map of parameter-name → user-supplied value. */
export type ParameterValues = Map<string, string>;

const LAST_VALUES_MEMENTO_KEY = "tamp.paramForm.lastValues";

/**
 * Sequentially prompt the user for a value for each parameter in
 * `parameters`. Skipping a prompt (Esc) cancels the whole flow and
 * returns null. Last-used values per-workspace are loaded as the
 * pre-filled default; the captured map is written back on a
 * successful submit so the next invocation starts where the previous
 * one ended.
 *
 * v0.1 scope: flat sequential prompt, no closure-resolved defaults,
 * no grouping (both filed under TAM-146 follow-up polish). Bool /
 * enum-shaped parameters get a quick-pick; everything else gets a
 * plain InputBox.
 */
export async function promptForParameters(
    context: vscode.ExtensionContext,
    targetName: string,
    parameters: ParameterEntry[],
): Promise<ParameterValues | null> {
    if (parameters.length === 0) return new Map();

    const lastByTarget = context.workspaceState.get<Record<string, Record<string, string>>>(
        LAST_VALUES_MEMENTO_KEY,
        {},
    );
    const previous = lastByTarget[targetName] ?? {};

    const captured: ParameterValues = new Map();

    for (let i = 0; i < parameters.length; i++) {
        const p = parameters[i];
        const lastVal = previous[p.name];
        const initialValue = lastVal ?? p.default ?? "";
        const stepLabel = `(${i + 1}/${parameters.length})`;

        const value = await promptOne(p, initialValue, targetName, stepLabel);
        if (value === null) return null; // user cancelled
        if (value !== "") captured.set(p.name, value);
    }

    // Persist what the user just submitted so the next pass pre-fills it.
    const next = { ...lastByTarget };
    next[targetName] = Object.fromEntries(captured);
    await context.workspaceState.update(LAST_VALUES_MEMENTO_KEY, next);

    return captured;
}

async function promptOne(
    p: ParameterEntry,
    initialValue: string,
    targetName: string,
    stepLabel: string,
): Promise<string | null> {
    const title = `Tamp: ${targetName} — parameters`;
    const placeholder = p.description
        ? `${p.description}${p.default ? ` (default: ${p.default})` : ""}`
        : p.default
        ? `default: ${p.default}`
        : "";

    if (looksBoolean(p)) {
        const picked = await vscode.window.showQuickPick(
            [
                { label: "true", description: initialValue === "true" ? "(current)" : undefined },
                { label: "false", description: initialValue === "false" ? "(current)" : undefined },
                { label: "(use default)", description: p.default ?? "" },
            ],
            { title: `${title} ${stepLabel}`, placeHolder: `${p.name}: ${placeholder}` },
        );
        if (!picked) return null;
        if (picked.label === "(use default)") return "";
        return picked.label;
    }

    return (await vscode.window.showInputBox({
        title: `${title} ${stepLabel}`,
        prompt: p.name + (p.env_var ? `   (env: ${p.env_var})` : ""),
        placeHolder: placeholder,
        value: initialValue,
        ignoreFocusOut: true,
    })) ?? null;
}

function looksBoolean(p: ParameterEntry): boolean {
    const t = p.type.toLowerCase();
    return t === "boolean" || t === "bool" || t === "system.boolean";
}

/**
 * Render parameter overrides as `--<name> <value>` flags for the Tamp
 * CLI. Values containing whitespace are passed as a single
 * already-shell-quoted token (the Task API spawns through a shell, so
 * the surrounding double-quotes survive verbatim).
 */
export function paramsToArgs(values: ParameterValues): string[] {
    const args: string[] = [];
    for (const [name, value] of values) {
        args.push(`--${name}`, value);
    }
    return args;
}
