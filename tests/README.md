# Tests

- `run_test.js <session> [rating]`: runs a full session in headless Chromium with simulated responses (`index.html?test=1`, reduced trial numbers) and saves the CSV here. Needs `npm install playwright`.
- `unit_calibration.js`: checks the calibration fit on synthetic hit rates. The expected tilts (12.73°, 7.23°, 25.76° → capped at 24°, 19.82°) match an independent fit in scipy.
- Break-abort check: open `experiment/index.html?test=1&breaktest=1`; the session should stop at the first break and download the data with `session_aborted = true`.
