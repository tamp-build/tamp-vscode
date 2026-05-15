import * as vscode from "vscode";

/**
 * Process-wide dedicated output channel for the Tamp extension
 * (TAM-145). Anything an operator might want to inspect when the tree
 * misbehaves lands here — catalog-load lifecycle, CLI stdout/stderr on
 * failure, command-dispatch trace.
 *
 * Build invocations (run / dry-run / plan) keep streaming to the
 * integrated terminal via the Task API — terminal-stream is the right
 * surface for human-readable build output. This channel is for
 * structural / extension-side diagnostics that complement that.
 */
class TampOutputChannel {
    private _channel: vscode.OutputChannel | null = null;

    private get channel(): vscode.OutputChannel {
        if (!this._channel) this._channel = vscode.window.createOutputChannel("Tamp");
        return this._channel;
    }

    info(message: string): void {
        this.write("INFO", message);
    }

    warn(message: string): void {
        this.write("WARN", message);
    }

    error(message: string, payload?: unknown): void {
        this.write("ERROR", message);
        if (payload !== undefined) this.channel.appendLine(this.stringifyPayload(payload));
    }

    /** Append a labeled multi-line block (e.g. captured stderr). */
    block(label: string, body: string): void {
        if (!body.trim()) return;
        this.channel.appendLine(`--- ${label} ---`);
        this.channel.appendLine(body.trimEnd());
        this.channel.appendLine(`--- end ${label} ---`);
    }

    show(preserveFocus = true): void {
        this.channel.show(preserveFocus);
    }

    dispose(): void {
        this._channel?.dispose();
        this._channel = null;
    }

    private write(level: string, message: string): void {
        const stamp = new Date().toISOString().slice(11, 23); // HH:MM:SS.mmm
        this.channel.appendLine(`${stamp} ${level.padEnd(5)} ${message}`);
    }

    private stringifyPayload(p: unknown): string {
        if (typeof p === "string") return p;
        try {
            return JSON.stringify(p, null, 2);
        } catch {
            return String(p);
        }
    }
}

export const log = new TampOutputChannel();
