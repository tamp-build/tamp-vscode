import * as vscode from "vscode";
import type { ParameterEntry } from "./tampCli";

/** Map of parameter-name → user-supplied value. */
export type ParameterValues = Map<string, string>;

// 0.1.0 stored every answer under "tamp.paramForm.lastValues", untouched defaults included. Those are not
// read back: a default that has changed since (a version, a date) would be sent as if the user had typed it.
const LAST_VALUES_MEMENTO_KEY = "tamp.paramForm.changedValues";

/**
 * Sequentially prompt the user for a value for each parameter in
 * `parameters`. Skipping a prompt (Esc) cancels the whole flow and
 * returns null. Only the values that differ from the catalog default
 * are returned; an empty answer means "use the default". `[Secret]`
 * members are not in the catalog, so the form never asks for one.
 * Last-used values per-workspace are loaded as the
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
        const initialValue = lastVal ?? defaultOf(p);
        const stepLabel = `(${i + 1}/${parameters.length})`;

        const value = await promptOne(p, initialValue, targetName, stepLabel);
        if (value === null) return null; // user cancelled
        if (value !== "" && value !== defaultOf(p)) captured.set(p.name, value);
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

/** The catalog default as the form shows it. .NET prints a bool as `True` / `False`; the quick-pick says `true` / `false`. */
function defaultOf(p: ParameterEntry): string {
    const value = p.default ?? "";
    return looksBoolean(p) ? value.toLowerCase() : value;
}

function looksBoolean(p: ParameterEntry): boolean {
    const t = p.type.toLowerCase();
    return t === "boolean" || t === "bool" || t === "system.boolean";
}

/**
 * The CLI key of a `[Parameter]` member: `OutputDirectory` → `output-directory`.
 *
 * The catalog has the C# member name only, and the CLI binds nothing but
 * the kebab-case key, so this is a port of `ParameterBinder.ToKebabCase`
 * in Tamp.Core 1.21.2. Later versions write a capital after an underscore
 * differently (`my_Value`), but still accept this spelling.
 *
 * A key set with `[Parameter(Name = "…")]` is not in the catalog either,
 * so it cannot be known here.
 */
export function toKebabCase(memberName: string): string {
    const isUpper = (c: string | undefined) => c !== undefined && /\p{Lu}/u.test(c);
    const isLower = (c: string | undefined) => c !== undefined && /\p{Ll}/u.test(c);
    let key = "";
    for (let i = 0; i < memberName.length; i++) {
        const c = memberName[i];
        if (i > 0 && isUpper(c) && (isLower(memberName[i - 1]) || isLower(memberName[i + 1]))) key += "-";
        key += isUpper(c) ? c.toLowerCase() : c;
    }
    return key;
}

/**
 * Render parameter overrides as `--<key>=<value>` arguments for the Tamp
 * CLI, one per parameter. The `=` form is needed for a value that itself
 * starts with `--`: as an argument of its own the CLI takes it for the
 * next flag. The values are not quoted; the task passes them to the
 * process without a shell (see `createTargetTask`).
 */
export function paramsToArgs(values: ParameterValues): string[] {
    const args: string[] = [];
    for (const [name, value] of values) {
        args.push(`--${toKebabCase(name)}=${value}`);
    }
    return args;
}
