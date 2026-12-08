# Running the experiment (v2.0)

Everything runs offline in the browser. jsPsych 8 and its plugins are in `lib/`.

## Before each session

- Lab PC, Chrome, browser zoom 100%, monitor at 60 or 120 Hz, other programs closed.
- Chin-rest at **57 cm**. The whole session is done in **one sitting**: breaks of a few minutes only, and never leave the page open between days.
- Measure the visible screen width once (the lit area, not the bezel). Put it in `CONFIG.LAB_SCREEN_CM` in `experiment.js` so the display check can confirm the right computer is being used.

## Running

1. Open `index.html` (double-click, or serve the folder with `python -m http.server` and go to `http://localhost:8000`).
2. Fill in the setup form:
   - participant number (odd and even numbers get opposite response keys);
   - session (1 or 2);
   - screen width and viewing distance;
   - **for Session 2, the tilt from Session 1** (the session will not start without it).
3. **Display check.** If everything matches the protocol, press SPACE. If not, the screen lists the problems. Fix them and reload, or press `C` to continue anyway; deviations are saved in the data.
4. **Session 1:**
   - illustrated instructions (Next/Back or arrow keys);
   - examples: two slow trials and one at real speed, each followed by how to use the rating scale;
   - 20 practice trials with feedback (tilt 16°);
   - the **calibration** block: 80 trials, about 6 minutes;
   - then Block A in 8 parts with breaks.
5. **After calibration** the experimenter screen shows hit rate per tilt, the false-alarm rate and the chosen tilt. **Write the tilt down for Session 2.** If it says 80% hits was not reached, or false alarms are above 20%, re-explain the task and press `R` to repeat the calibration (once). Otherwise press SPACE.
6. **Session 2:** instructions, examples, 16 practice trials, then Block B in 4 parts.
7. At the end, the CSV downloads as `crosstalk_P<id>_S<session>_<date>.csv`. Move it to the `data/` folder. A backup copy is kept in the browser's localStorage at every break.

**Breaks:** a break over 15 minutes shows a warning and is recorded. A break over 60 minutes ends the session; the data collected so far download and are marked `session_aborted`.

## Settings (`CONFIG` in `experiment.js`)

| Setting | Default | Meaning |
|---|---|---|
| `CAL_TILTS`, `CAL_PRESENT_PER_TILT`, `CAL_ABSENT` | 4–24°, 10, 30 | calibration trials |
| `CAL_TARGET_HIT`, `CAL_FA_MAX`, `CAL_MAX_RUNS` | 0.80, 0.20, 2 | calibration criterion, false-alarm warning, maximum runs |
| `TILT_SCALE` | 1.0 | main tilt = calibrated tilt × this |
| `PRACTICE_TILT` | 16 | tilt during practice |
| `RATING` | `"pas"` | `"confidence"` for a confidence scale (or `?rating=confidence`) |
| `MASK_EXCLUDE_VERTICAL_DEG` | 0 | e.g. 35: mask segments never within ±35° of vertical |
| `LAB_DIST_CM`, `DIST_TOL_CM`, `LAB_SCREEN_CM` | 57, 2, null | protocol checks |
| `MAX_BREAK_MIN`, `ABORT_BREAK_MIN` | 15, 60 | break warning and session stop (0 = never stop) |
| `BG`, `FG` | `#808080`, `#1a1a1a` | colours; measure their luminance with a photometer |

URL options: `?test=1` (automatic run, simulated responses), `?preview=1&phase=target&crowding=crowded&mask=pattern` (static stimulus picture; phases `cue`, `target`, `mask`, `trailing`; `mask=dots` for Block B).

## Data columns

| Column | Meaning |
|---|---|
| `block` | `demo`, `practiceA`/`practiceB`, `calibration`, `A`, `B` (break rows: `break`) |
| `run` | part number (calibration: run 1 or 2) |
| `soa_nominal_ms`, `trailing_nominal_ms`, `crowding`, `present` | condition |
| `tilt_deg`, `tilt_dir`, `cue_pos` | tilt magnitude, direction (−1 left, +1 right), cued position 0–5 (counterclockwise from right) |
| `response`, `correct`, `outcome` | 1 = "tilted"; `hit`, `miss`, `false_alarm`, `correct_rejection`. A **miss** is the operational recognition error |
| `pas`, `pas_rt`, `rating_scale` | rating 1–4 and which scale (`pas` or `confidence`) |
| `rt` | time from the response prompt (after the mask), not a speed measure |
| `target_ms_measured`, `soa_ms_measured`, `trailing_ms_measured` | measured from frame timestamps |
| `critical_timing_ok`, `dropped_frame_critical` | timing in the target-to-mask window: use these for exclusion |
| `dropped_frame` | a dropped frame anywhere in the trial (including fixation and cue) |
| `tilt_calibrated`, `tilt_main`, `cal_status`, `cal_fa`, `cal_hits`, `cal_runs` | calibration result |
| `setup_override`, `setup_warnings`, `break_min`, `long_breaks`, `session_aborted` | protocol records |
| `refresh_hz`, `ppd`, `screen_cm`, `dist_cm`, `experiment_version` | setup |

## Before the first real participant

- [ ] Photodiode check of target duration and SOA on the lab monitor.
- [ ] Measure luminance of `BG` and `FG`; set `LAB_SCREEN_CM`.
- [ ] Re-pilot 3–4 people with v2. Check that calibration reaches 80% hits with false alarms under 20%, that ratings use more than one value, and that `critical_timing_ok` is true on nearly all trials.
- [ ] Ethics approval and preregistration in place.
