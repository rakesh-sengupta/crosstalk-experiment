# Cross-talk and recognition errors — jsPsych experiment

PSYC643 project · Parvathi Vijayan · Supervisor: Dr Rakesh Sengupta · Computational Cognition Laboratory, Krea University

Implements the design in `Experiment_Design_Crosstalk_PSYC643.docx`:

| Session | Contents | Trials | Time |
|---|---|---|---|
| 1 | Tilt titration (2AFC left/right) → 20 practice trials with feedback → Block A | 60 + 20 + 480 | ≈ 50 min |
| 2 | 16 practice trials → Block B | 16 + 256 | ≈ 25 min |

- **Block A (backward masking):** SOA 50/100/150/200/300 ms × crowded/spaced × target present/absent, 24 trials per cell, 8 runs with breaks.
- **Block B (common-onset four-dot masking):** trailing-dot duration 0/83/167/317 ms × crowded/spaced × present/absent, 16 trials per cell, 4 runs.

Everything runs offline: jsPsych 8.4 and the plugins are in `lib/`.

## Running a session (lab PC)

1. Use Chrome on the lab PC. Set the monitor to 60 or 120 Hz, browser zoom to 100%, and close other programs.
2. Open `index.html` (double-click, or serve the folder with `python -m http.server` and go to `http://localhost:8000`).
3. Fill the setup form:
   - participant number (odd and even numbers get opposite response keys);
   - session (1 or 2);
   - **visible screen width in cm** (measure the lit area, not the bezel);
   - viewing distance (57 cm with the chin-rest);
   - **tilt from Session 1** — leave blank in Session 1; enter it in Session 2. If it is left blank in Session 2, the titration runs again.
4. The display check shows the measured refresh rate, pixels per degree and the frame counts. A red warning means the refresh is not 60/120 Hz, or the spaced flanker (10.5°) does not fit on screen.
5. At the end, the CSV downloads automatically as `crosstalk_P<id>_S<session>_<date>.csv`. Check it is in Downloads before closing. A backup copy is also kept in the browser's localStorage at each break.

**Note the tilt shown after the titration**; Session 2 needs it.

## What participants see

Each part starts with short instruction pages, one step per page, with pictures drawn by the same code as the trials (enlarged, with the relevant line circled). Participants move through them with **Next / Back** or the arrow keys, so the experimenter can go back over any step. Then come two **slow example trials** (target 600 ms, then mask), so participants see the sequence before it is fast, and finally practice with feedback. In the data, slow examples are marked `block = demo`; exclude them from analysis.

## What to set before data collection

All settings are in `CONFIG` at the top of `experiment.js`.

- `BG` / `FG`: background and line colours. Measure both with a photometer and report luminance in cd/m².
- `TILT_SCALE`: the main task uses titrated tilt × this value (default 1.0). The titration is a left/right judgement (targeting ≈85% correct), but the main task is tilted vs. upright, so hits will not exactly match. **Pilot 3–4 people and adjust this** until hits in the spaced, 300 ms condition are around 80–90%.
- `DEFAULT_SCREEN_CM`, `DEFAULT_DIST_CM`: prefilled values for the lab setup.

## Data columns (main ones)

| Column | Meaning |
|---|---|
| `block` | `titration`, `practiceA`, `A`, `practiceB`, `B` |
| `soa_nominal_ms`, `trailing_nominal_ms` | condition |
| `crowding`, `present`, `tilt_deg`, `tilt_dir`, `cue_pos` | condition details (`tilt_dir`: −1 left, +1 right; `cue_pos` 0–5, counterclockwise from right) |
| `response` | 1 = "tilted", 0 = "not tilted" (titration: −1/+1 = left/right) |
| `outcome` | `hit`, `miss`, `false_alarm`, `correct_rejection` — a **miss** is the operational recognition error |
| `rt`, `pas`, `pas_rt` | response time; Perceptual Awareness Scale rating 1–4 |
| `frames_*` | frames scheduled for target, ISI, mask, trailing dots |
| `target_ms_measured`, `soa_ms_measured`, `mask_ms_measured`, `trailing_ms_measured` | durations measured from frame timestamps |
| `dropped_frame`, `max_frame_interval_ms` | `TRUE` if any frame interval exceeded 1.5 frames — exclude those trials |
| `tilt_titrated`, `tilt_main`, `refresh_hz`, `ppd` | session-level values |

## Checks already done

- Both sessions run end to end in headless Chromium at 60 Hz with simulated responses (`index.html?test=1`).
- Measured target duration 33.3 ms; measured SOAs and trailing durations within 0.1 ms of nominal; no dropped frames.
- Stimulus previews: `index.html?preview=1&phase=target&crowding=crowded&mask=pattern&pos=1` (phases: `cue`, `target`, `mask`, `trailing`; `mask=dots` for Block B).

## Before the first real participant

- [ ] Photodiode check of target duration and SOA on the lab monitor (browser timing is frame-locked but not guaranteed on every machine).
- [ ] Measure luminance of `BG` and `FG`.
- [ ] Pilot 3–4 lab members; set `TILT_SCALE`; check the dropped-frame rate is near 0.
- [ ] IRB approval and OSF preregistration in place.
- [ ] Delete test files (names ending `_TEST.csv`).
