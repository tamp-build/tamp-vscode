import * as vscode from "vscode";
import type { TampTargetsProvider } from "./targetsProvider";
import type { RunHistory } from "./runHistory";

export type RunMode = "run" | "dry-run";

/**
 * The task that runs `dotnet tamp <Target>`. It starts `dotnet` as a
 * process, not in a shell: a shell would split, expand or execute a
 * value such as `https://host/?a=1&b=2`, `$HOME` or `1.0;whoami`, and
 * each shell (cmd, PowerShell, bash) needs its own quoting.
 *
 * VS Code still replaces its own `${…}` variables (`${workspaceFolder}`,
 * `${env:NAME}`) in the arguments of any task, and has no escape for them.
 */
export function createTargetTask(
    tampRoot: string,
    targetName: string,
    mode: RunMode,
    paramArgs: string[] = [],
): vscode.Task {
    const args = ["tamp", targetName];
    if (mode === "dry-run") args.push("--dry-run");
    args.push(...paramArgs);

    const taskLabel = mode === "dry-run"
        ? `Tamp: ${targetName} (dry-run)`
        : `Tamp: ${targetName}`;

    const task = new vscode.Task(
        { type: "tamp", target: targetName, mode },
        vscode.TaskScope.Workspace,
        taskLabel,
        "tamp",
        new vscode.ProcessExecution("dotnet", args, { cwd: tampRoot }),
    );
    task.presentationOptions = {
        echo: true,
        reveal: vscode.TaskRevealKind.Always,
        focus: false,
        panel: vscode.TaskPanelKind.Dedicated,
        showReuseMessage: false,
        clear: true,
    };
    task.problemMatchers = [];
    return task;
}

/**
 * Spawn `dotnet tamp <Target>` (optionally with `--dry-run`) via the
 * VS Code Task API. Output streams to the integrated terminal;
 * per-target run state on the tree provider transitions idle →
 * running → success/failure as the task settles.
 *
 * The plan-preview mode lives in <see cref="planView.ts" /> as a
 * webview — see TAM-148. The terminal-streaming surface here is for
 * modes that actually execute (or pretend to execute) commands.
 */
export async function invokeTarget(
    provider: TampTargetsProvider,
    targetName: string,
    mode: RunMode,
    history?: RunHistory,
    paramArgs?: string[],
): Promise<void> {
    const tampRoot = provider.tampRoot;
    if (!tampRoot) {
        await vscode.window.showWarningMessage(
            "Tamp: no Tamp build script detected in the current workspace.",
        );
        return;
    }

    const task = createTargetTask(tampRoot, targetName, mode, paramArgs);

    // Only the actual-execute path moves the tree icon. dry-run is
    // read-only and shouldn't paint the target green/red.
    if (mode === "run") provider.setRunState(targetName, "running");

    const startMs = Date.now();
    const execution = await vscode.tasks.executeTask(task);

    const endListener = vscode.tasks.onDidEndTaskProcess(e => {
        if (e.execution !== execution) return;
        if (mode === "run") {
            provider.setRunState(targetName, e.exitCode === 0 ? "success" : "failure");
        }
        if (history) {
            void history.record({
                target: targetName,
                mode,
                timestamp_ms: startMs,
                duration_ms: Date.now() - startMs,
                exit_code: e.exitCode ?? -1,
                tamp_version: null,   // populated in a follow-up once the provider exposes it
            });
        }
        endListener.dispose();
    });
}

/**
 * Resolve the target name from a polymorphic command argument. Tree-view
 * invocations pass a node with a `targetName` field; CodeLens invocations
 * pass the bare string. Command palette invocations pass nothing — in
 * that case we prompt the user with a quick-pick of the targets in the
 * tree, the default target first.
 */
export async function resolveTargetName(
    provider: TampTargetsProvider,
    arg: unknown,
    verb: string,
): Promise<string | null> {
    if (typeof arg === "string") return arg;
    if (arg && typeof arg === "object" && "targetName" in arg && typeof (arg as { targetName: unknown }).targetName === "string") {
        const name = (arg as { targetName: string }).targetName;
        const kind = "kind" in arg ? (arg as { kind: unknown }).kind : undefined;
        if (kind === "error") {
            await vscode.window.showWarningMessage(`Tamp: cannot ${verb} the catalog-error placeholder.`);
            return null;
        }
        return name;
    }

    // Bare command-palette invocation — prompt the user.
    const targets = provider.targets;
    if (targets.length === 0) {
        await vscode.window.showWarningMessage(
            `Tamp: no targets to ${verb} — the catalog is still loading or did not load. Check the Tamp output channel.`,
        );
        return null;
    }
    const picked = await vscode.window.showQuickPick(
        [...targets]
            .sort((a, b) => Number(b.is_default) - Number(a.is_default))
            .map(t => ({ label: t.name, description: t.is_default ? "default" : undefined, detail: t.description })),
        { placeHolder: `Tamp: target to ${verb}`, matchOnDetail: true },
    );
    return picked?.label ?? null;
}
