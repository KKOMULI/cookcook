# Frontend verification

Use Node.js 24.18+ and Python 3.11+. Run from the repository root.

Install test-only dependencies (not required by the extension):

```powershell
npm.cmd install --prefix .test-deps --no-save --no-package-lock --ignore-scripts jsdom@31.0.0
```

Run the current flow checks:

```powershell
node scripts/verify-flow-step1-dom.mjs
node scripts/verify-flow-step3-dom.mjs
node scripts/verify-flow-step4-dom.mjs
node scripts/verify-flow-step5-session.mjs
node scripts/verify-legacy-record-deletion.mjs
node scripts/verify-overlay-position.mjs
```

DOM checks mock Chrome messaging; session checks cover timing, persistence, midnight accounting and deletion. These do not validate the live ML server, OS sharing UI or sleep/resume behavior.

Regenerate bundled assets after changing their source files:

```powershell
python scripts/build-design-assets.py
python scripts/build-typography.py
```

`extension/assets/new design` contains the original supplied artwork; `extension/assets/design` contains byte-identical copies with safe deployment names. Embedded asset/font JS avoids cross-origin resource requests from host pages. Font attribution and terms are in `extension/assets/fonts/NOTICE.txt`.

Legacy records without a complete daily ledger delete only the record and pasta/task counts. Daily time totals are deliberately preserved and the confirmation explains this. Complete modern ledgers subtract the exact per-date contribution.

Optional Windows browser regression (isolated Edge profile, copied extension and seeded test records; no backend requests):

```powershell
npm.cmd install --prefix .test-deps --no-save --no-package-lock --ignore-scripts jsdom@31.0.0 playwright-core
node scripts/verify-legacy-record-deletion-browser.cjs
node scripts/verify-overlay-drag-browser.cjs
node scripts/verify-overlay-panel-browser.cjs
node scripts/verify-overlay-position-browser.cjs
node scripts/verify-completion-start-browser.cjs
```

Set `COOKCOOK_BROWSER_PATH` if Edge is installed elsewhere. Test state and extension copies stay in `.test-deps`. The test copy exposes its Shadow DOM and a state-seeding entry point for inspection; production files do not expose these.

The folded-pet drag browser check mocks runtime messages but uses real pointer input. It covers click versus drag, pointer cancellation, boundary clamping, resize and preserving position when refolding. Clicking the folded pet opens the detail panel near it, with viewport clamping and reflow/resize adjustment. Drag position is saved through the background worker to chrome.storage.local and shared across tabs/reloads. Smaller viewports clamp the display without overwriting the saved preference. The position browser regression uses an isolated copied extension and real Chrome storage/messages, without backend requests.

The completion/start-screen browser regression checks a 600px-high viewport with sharing feedback, reopening after completion, history preservation, returning-user start flow and actual service-worker termination/restart. It uses an isolated copied extension and stub keyword API.

The position persistence browser fixture fixes Chrome idle detection to active in the test copy only, so an OS screen lock cannot invalidate unrelated reload/tab-position assertions. It does not test real OS lock/unlock behavior.

The panel browser regression checks all four corners and the center at desktop/narrow viewport sizes, refolding without moving the pet, and re-clamping after resize, navigation and content-height changes.
