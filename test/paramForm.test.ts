import assert from "node:assert/strict";
import { test } from "node:test";
import type * as vscode from "vscode";
import { paramsToArgs, promptForParameters, toKebabCase } from "../src/paramForm";
import type { ParameterEntry } from "../src/tampCli";
import { window } from "./vscodeStub";

// The first seven are the cases of ParameterBinderTests.ToKebabCase_Converts_PascalCase in Tamp.Core 1.21.2. Each of
// the others was accepted by dotnet-tamp 1.21.2 as `--<key>=x`, which refuses a key that no [Parameter] has.
const KEYS: [member: string, key: string][] = [
    ["Configuration", "configuration"],
    ["MyValue", "my-value"],
    ["HTTPSEndpoint", "https-endpoint"],
    ["URLPath", "url-path"],
    ["simple", "simple"],
    ["X", "x"],
    ["", ""],
    ["OutputDirectory", "output-directory"],
    ["NuGetApiUrl", "nu-get-api-url"],
    ["Net10Version", "net10-version"],
    ["V2", "v2"],
    ["SHA256Hash", "sha256-hash"],
    ["TargetOS", "target-os"],
    ["camelCase", "camel-case"],
    ["my_Value", "my_-value"],
    ["ÉcoleÜber", "école-über"],
];

for (const [member, key] of KEYS) {
    test(`the CLI key of '${member}' is '${key}'`, () => assert.equal(toKebabCase(member), key));
}

test("a parameter is one --key=value argument, and its value is not changed", () => {
    const values = new Map([
        ["Configuration", "Release"],
        ["OutputDirectory", "C:\\my out\\"],
        ["NuGetApiUrl", "--looks-like-a-flag"],
    ]);
    assert.deepEqual(paramsToArgs(values), [
        "--configuration=Release",
        "--output-directory=C:\\my out\\",
        "--nu-get-api-url=--looks-like-a-flag",
    ]);
});

// As `dotnet tamp --list --format=json` of 1.21.2 prints them.
const PARAMETERS: ParameterEntry[] = [
    { name: "Configuration", type: "String", default: "Debug", env_var: "CONFIGURATION", required: false },
    { name: "Fast", type: "Boolean", default: "False", env_var: "FAST", required: false },
    { name: "Items", type: "String[]", default: "System.String[]", env_var: "ITEMS", required: false },
    { name: "Label", type: "String", env_var: "LABEL", required: false },
];

/** Runs the form for target `Ci`. `answers` has what the user types or picks; anything else is left as pre-filled. */
async function submit(answers: Record<string, string>, state = new Map<string, unknown>()) {
    window.showInputBox = async (o: vscode.InputBoxOptions) => answers[o.prompt!.split(" ")[0]] ?? o.value;
    window.showQuickPick = async (items: vscode.QuickPickItem[], o: vscode.QuickPickOptions) => {
        const answer = answers[o.placeHolder!.split(":")[0]];
        return items.find(i => (answer ? i.label === answer : i.description === "(current)"));
    };
    const workspaceState = {
        get: (key: string, fallback: unknown) => state.get(key) ?? fallback,
        update: async (key: string, value: unknown) => void state.set(key, value),
    };
    const values = await promptForParameters({ workspaceState } as unknown as vscode.ExtensionContext, "Ci", PARAMETERS);
    assert.ok(values, "the form was cancelled");
    return paramsToArgs(values);
}

test("accepting every default sends no flags", async () => assert.deepEqual(await submit({}), []));

test("only what the user changed is sent", async () => {
    assert.deepEqual(await submit({ Configuration: "Release", Fast: "true" }), ["--configuration=Release", "--fast=true"]);
});

test("an emptied field and '(use default)' send nothing", async () => {
    assert.deepEqual(await submit({ Configuration: "", Fast: "(use default)" }), []);
});

test("a changed value is pre-filled and sent again the next time; an untouched default is not remembered", async () => {
    const state = new Map<string, unknown>();
    await submit({ Configuration: "Release" }, state);
    assert.deepEqual(await submit({}, state), ["--configuration=Release"]);
    assert.deepEqual([...state.values()], [{ Ci: { Configuration: "Release" } }]);
});

test("what 0.1.0 remembered, defaults included, is not sent", async () => {
    const state = new Map<string, unknown>([["tamp.paramForm.lastValues", { Ci: { Label: "1.0.0-old-default" } }]]);
    assert.deepEqual(await submit({}, state), []);
});
