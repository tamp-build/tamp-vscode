// Stands in for the `vscode` module, which exists only inside the extension host. `npm test` bundles the
// tests with this file in its place. It has what the tested modules touch, and nothing else.

export class ProcessExecution {
    constructor(
        readonly process: string,
        readonly args: string[],
        readonly options?: { cwd?: string },
    ) {}
}

export class ShellExecution {
    constructor(
        readonly command: string,
        readonly args: string[],
        readonly options?: { cwd?: string },
    ) {}
}

export class Task {
    presentationOptions: unknown;
    problemMatchers: unknown;
    constructor(
        readonly definition: Record<string, unknown>,
        readonly scope: unknown,
        readonly name: string,
        readonly source: string,
        readonly execution: unknown,
    ) {}
}

export const TaskScope = { Global: 1, Workspace: 2 };
export const TaskRevealKind = { Always: 1, Silent: 2, Never: 3 };
export const TaskPanelKind = { Shared: 1, Dedicated: 2, New: 3 };

/** Each test sets the answers it needs; a prompt nobody expected throws. */
export const window = {
    showInputBox: unexpected("showInputBox"),
    showQuickPick: unexpected("showQuickPick"),
    showWarningMessage: unexpected("showWarningMessage"),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function unexpected(name: string): (...args: any[]) => Promise<any> {
    return () => {
        throw new Error(`unexpected call of vscode.window.${name}`);
    };
}
