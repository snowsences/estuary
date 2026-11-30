# Estuary

A personal finance application with a static browser client and Firebase synchronization.

## Architecture

- `core/bootstrap.js` initializes encrypted storage before loading the application and feature modules.
- `core/storage.js` holds the versioned local ledger and synchronization outbox in IndexedDB. Schema 3 stores recognized exact monetary amounts as integer cents and decodes them into the legacy-compatible runtime representation; pre-migration copies are preserved. The encryption key is device-held; this is not protection against malicious same-origin code or a compromised browser. Recovery snapshots are local. The optional folder-backup feature creates independent password-encrypted files and verifies them on disk while an authorized, fully synced session is open; the password and folder access are session-only.
- `core/finance.js` and `core/ledger.js` provide independently testable financial calculations. Existing persisted monetary fields remain dollar-denominated for compatibility; arithmetic is performed in cents where supported.
- `core/projection.js` contains scenario calculations; `core/projection-worker.js` runs Monte Carlo simulation off the UI thread. Projections are estimates, not guarantees.
- `features/financial-insights.js` and `features/recovery.js` implement the new screens using existing styles. The legacy app still orchestrates rendering and Firebase operations.
- `sw.js` provides release-scoped offline caching and update coordination. It must never delete caches belonging to other applications.

## Development checks

Run `node --test tests/*.test.cjs` and `node scripts/release.cjs` from the repository root. Browser tests: install the pinned Playwright version used in CI, then run `npx playwright test --config tests/playwright.config.cjs`. The browser suite uses synthetic data, not production Firebase. The history scan prints only redacted findings. The dependency audit must remain visible even if an advisory concerns a server-only dependency not present in the browser distribution.

To prepare a new release, run `node scripts/release.cjs --bump <new-integer-release>`, review the changes, and commit the entire release atomically. The command updates the HTML, service worker, bootstrap, and worker imports. CI checks version consistency.

## Independent scheduled backup

The optional Windows/local backup utility in `tools/backup.cjs` uses a read-only cloud transaction and writes independently verified encrypted files compatible with the browser. See `docs/scheduled-backup.md` for credential and scheduler setup. It is not installed or configured by the web app. Local-only unsynced edits are covered by the separate encrypted recovery export.

## Release safety

This is a staged upgrade, not a production deployment. Before merging, validate on a disposable Firebase project and representative older/newer browser clients, verify backup recovery and reconcile offline outboxes. Do not clear browser data with pending operations. Do not treat local snapshots as independent backups. Export a password-protected backup and verify recovery before upgrading. Preserve historical financial records and review detected conflicts rather than applying silent overwrites.

A browser restore changing more than 450 records remains refused. The resumable restore journal and rollback engine are implemented and covered by synthetic tests. A test-only Firestore emulator fixture demonstrates the required server-side maintenance contract; production maintenance service, rules, durable server journal, and deployment are not included. Transaction checks on smaller restores do not establish a global lock across older clients. The public history audit detected a historical financial amount; remediation requires a separately planned history rewrite and cannot retract external copies. The Firebase npm audit reports two reviewed Node gRPC advisories with transitive findings. The browser distribution audit separately verifies WebChannel and absence of Node transport imports, retains the full npm report, and fails on unreviewed high/critical findings. See docs/firebase-dependency-assessment.md.

## Remaining verification and work

Historical CPI-U observations (2016–October 2026, missing months preserved), local fixed-point migration, variable-height history windowing, incremental normalization for major collections, guarded undo, reversible display masking, portable backup round trips, and large-list regression tests are staged. Remaining work includes changing the cloud currency schema only after all clients migrate, independent backup scheduling when the application is closed, complete legacy app/state decomposition, incremental processing of every remaining listener, comprehensive undo for every setting, and production-side maintenance deployment and real-data verification. All changes must preserve the existing appearance; Gladhander is deliberately not introduced in this release.
