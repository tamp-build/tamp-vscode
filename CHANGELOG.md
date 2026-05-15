# Changelog

All notable changes to **Tamp for VS Code** are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [SemVer](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added (TAM-141 skeleton)

- Extension scaffold: `package.json` manifest, TypeScript entry point, esbuild bundle, F5-able Extension Development Host launch config.
- **Tamp** activity-bar entry with a monochrome tamping-tool SVG icon that respects the active theme.
- Placeholder **Targets** view rendering a single skeleton node; real target discovery lands in TAM-143.
- Command stubs: `Tamp: Refresh Targets`, `Tamp: Run Target`, `Tamp: Dry Run Target` — each currently shows a "not yet implemented" toast and points at the follow-up ticket.
- Activation gated on `workspaceContains:build/Build.cs` or `workspaceContains:.config/dotnet-tools.json` so the extension stays dormant in unrelated workspaces.
- CI workflow: lint + type-check + build + produce `.vsix` artifact on every PR / `main` push.
