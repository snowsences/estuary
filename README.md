# Estuary

A personal finance application with a static browser client and Firebase synchronization.

## Architecture

- `core/bootstrap.js` initializes encrypted storage before loading the application and feature modules.
- `core/storage.js` holds the versioned local ledger and synchronization outbox in IndexedDB. The encryption key is device-held; this is not protection against malicious same-origin code or a compromised browser. Recovery snapshots are local, not independent off-device backups.
- `core/finance.js` and `core/ledger.js` provide independently testable financial calculations. Existing persisted monetary fields remain dollar-denominated for compatibility; arithmetic is performed in cents where supported.
- `core/projection.js` contains scenario calculations; `core/projection-worker.js` runs Monte Carlo simulation off the UI thread. Projections are estimates, not guarantees.
- `features/financial-insights.js` and `features/recovery.js` implement the new screens using existing styles. The legacy app still orchestrates rendering and Firebase operations.
- `sw.js` provides release-scoped offline caching and update coordination. It must never delete caches belonging to other applications.

## Development checks

Run `node --test tests/*.test.cjs` and `node scripts/release.cjs` from the repository root. Browser tests: install the pinned Playwright version used in CI, then run `npx playwright test --config tests/playwright.config.cjs`. The browser suite uses synthetic data, not production Firebase. The history scan prints only redacted findings. The dependency audit must remain visible even if an advisory concerns a server-only dependency not present in the browser distribution.

To prepare a new release, run `node scripts/release.cjs --bump <new-integer-release>`, review the changes, and commit the entire release atomically. The command updates the HTML, service worker, bootstrap, and worker imports. CI checks version consistency.

## Release safety

This is a staged upgrade, not a production deployment. Before merging, validate on a disposable Firebase project and representative older/newer browser clients, verify backup recovery and reconcile offline outboxes. Do not clear browser data with pending operations. Do not treat local snapshots as independent backups. Export a password-protected backup and verify recovery before upgrading. Preserve historical financial records and review detected conflicts rather than applying silent overwrites.

A restore changing more than 450 records remains refused: a verified recoverable multi-batch protocol and server-side coordination are not implemented. Transaction checks on smaller restores do not establish a global lock across older clients. The public history audit detected a historical financial amount; remediation requires a separately planned history rewrite and cannot retract external copies. The Firebase npm audit currently reports high-severity gRPC findings; the vendored browser files do not contain the identified Node gRPC imports, but this is not proof of universal non-applicability.

## Remaining verification and work

Full historical CPI integration, complete fixed-point schema migration, full list virtualization and incremental collection updates, complete app/state decomposition, comprehensive undo, non-destructive display-mode rendering, production-rule/emulator verification, full backup round-trip and performance regression coverage remain incomplete. All changes must preserve the existing appearance; Gladhander is deliberately not introduced in this release.
