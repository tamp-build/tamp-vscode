import * as vscode from "vscode";
import type { TampTargetsProvider } from "./targetsProvider";

/**
 * Spawn `dotnet tamp <Target>` (or `<Target> --dry-run`) via the VS Code
 * Task API so output streams to the integrated terminal and the user's
 * existing terminal-clear / scroll / search habits keep working.
 *
 * Updates the targets provider's per-target run state as the task starts
 * and ends, so the tree icon transitions: idle → running → success/failure.
 */
export async function runTarget(
    provider: TampTargetsProvider,
    targetName: string,
    options: { dryRun: boolean },
): Promise<void> {
    const tampRoot = provider.tampRoot;
    if (!tampRoot) {
        await vscode.window.showWarningMessage(
            "Tamp: no Tamp build script detected in the current workspace.",
        );
        return;
    }

    const args = ["tamp", targetName];
    if (options.dryRun) args.push("--dry-run");

    const taskName = options.dryRun ? `Tamp: ${targetName} (dry-run)` : `Tamp: ${targetName}`;

    const task = new vscode.Task(
        { type: "tamp", target: targetName, dryRun: options.dryRun },
        vscode.TaskScope.Workspace,
        taskName,
        "tamp",
        new vscode.ShellExecution("dotnet", args, { cwd: tampRoot }),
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

    provider.setRunState(targetName, "running");

    // Wire one-shot listeners so the in-memory state lands when the task
    // settles. We dispose them once the matching task completes so a long-
    // running session doesn't leak handlers.
    const execution = await vscode.tasks.executeTask(task);

    const endListener = vscode.tasks.onDidEndTaskProcess(e => {
        if (e.execution !== execution) return;
        provider.setRunState(targetName, e.exitCode === 0 ? "success" : "failure");
        endListener.dispose();
    });
}
