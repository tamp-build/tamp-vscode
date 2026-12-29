import assert from "node:assert/strict";
import { test } from "node:test";
import type * as vscode from "vscode";
import { paramsToArgs } from "../src/paramForm";
import { createTargetTask, resolveTargetName } from "../src/run";
import type { TampTargetsProvider } from "../src/targetsProvider";
import { ProcessExecution, window } from "./vscodeStub";

const VALUES = [
    "two words",
    "https://nuget.example/v3/index.json?a=1&b=2",
    "1.2.3;whoami",
    "a|b",
    "a>b<c",
    "$HOME",
    "$(whoami)",
    "%OS%",
    "^!OS!",
    'say "hi"',
    "it's ready",
    "`whoami`",
    "(x)",
    "*",
    "-dash",
    "--two-dashes",
    "C:\\my dir\\",
    'back\\"slash',
    "Grüße 日本 🚀",
];

for (const value of VALUES) {
    test(`the task passes ${JSON.stringify(value)} to dotnet as it is, without a shell`, () => {
        const task = createTargetTask("/repo", "Ci", "run", paramsToArgs(new Map([["Configuration", value]])));
        assert.ok(task.execution instanceof ProcessExecution, "the task runs in a shell");
        assert.equal(task.execution.process, "dotnet");
        assert.deepEqual(task.execution.args, ["tamp", "Ci", `--configuration=${value}`]);
        assert.deepEqual(task.execution.options, { cwd: "/repo" });
    });
}

test("a target name is one argument, whatever is in it", () => {
    const task = createTargetTask("/repo", "Ci; whoami", "dry-run");
    assert.ok(task.execution instanceof ProcessExecution, "the task runs in a shell");
    assert.deepEqual(task.execution.args, ["tamp", "Ci; whoami", "--dry-run"]);
});

test("parameter values are in neither the name nor the definition of the task", () => {
    const task = createTargetTask("/repo", "Ci", "run", ["--configuration=Release"]);
    assert.equal(task.name, "Tamp: Ci");
    assert.deepEqual(task.definition, { type: "tamp", target: "Ci", mode: "run" });
});

function providerWith(...targets: { name: string; is_default: boolean }[]): TampTargetsProvider {
    return { targets } as unknown as TampTargetsProvider;
}

test("without an argument the user picks one of the targets, the default first", async () => {
    let offered: string[] = [];
    window.showQuickPick = async (items: vscode.QuickPickItem[]) => {
        offered = items.map(i => i.label);
        return items[1];
    };
    const provider = providerWith(
        { name: "Clean", is_default: false },
        { name: "Compile", is_default: true },
        { name: "Test", is_default: false },
    );
    assert.equal(await resolveTargetName(provider, undefined, "run"), "Clean");
    assert.deepEqual(offered, ["Compile", "Clean", "Test"]);
});

test("without an argument and without a catalog the user is told so", async () => {
    let warning = "";
    window.showWarningMessage = async (text: string) => void (warning = text);
    assert.equal(await resolveTargetName(providerWith(), undefined, "run"), null);
    assert.match(warning, /no targets to run/);
});
