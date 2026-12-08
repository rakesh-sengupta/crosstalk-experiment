# Changelog

## v2.0 — December 2026 (after the pilot)

Changes follow the recommendations in `docs/crosstalk_pilot_report.pdf` (four pilot participants).

**Tilt calibration replaces the left/right staircase**
- Pilot: three of four participants were near chance at left/right even at 20–30°, so the staircase rose to the 30° cap and the main task ran far above threshold.
- Now: after practice, an 80-trial calibration block on the *main* yes/no task. It uses fixed tilts of 4, 8, 12, 16 and 24° (10 target-present trials each) plus 30 target-absent trials, spaced flankers, SOA 300 ms, no feedback and no rating.
- The tilt is where a logistic fit of hit rate on log(tilt) reaches 80%:
  - fitted by maximum likelihood, with step-halving Newton;
  - checked against scipy in `tests/unit_calibration.js`;
  - if hits are already ≥ 80% at 4°, 4° is used; if 80% is never reached, 24° is used; if the fit fails, the first tilt with hits ≥ 80% is used.
- The experimenter sees hit rate by tilt, the false-alarm rate and the chosen tilt. If 80% is not reached or false alarms exceed 20%, they can re-explain the task and repeat the calibration once (`R`).
- Practice now uses a fixed 16° tilt.

**Setup and session protocol**
- The display check lists deviations from the protocol: viewing distance not 57 ± 2 cm, refresh not 60/120 Hz, spaced flanker off screen, and the screen width if `LAB_SCREEN_CM` is set. With any deviation the experimenter must press `C` to continue (not SPACE), and the deviations are saved (`setup_override`, `setup_warnings`).
- Session 2 cannot start without the tilt from Session 1.
- Break length is recorded (`break_min`). Breaks over 15 min are shown to the experimenter and counted (`long_breaks`). A break over 60 min ends the session, saves the data and marks it `session_aborted`. Both limits are in `CONFIG`.

**Visibility rating**
- The rating scale is anchored. After a slow example, participants are told it shows what "4 = Clear" looks like. After a real-speed example at the shortest SOA, each rating 1–4 is explained. Participants are asked to use all four numbers.
- Optional confidence scale instead of PAS: `CONFIG.RATING = "confidence"`, or `?rating=confidence` in the URL. The column `rating_scale` records which was used; the rating itself stays in the `pas` column.

**Mask**
- Optional exclusion of near-vertical mask segments: `CONFIG.MASK_EXCLUDE_VERTICAL_DEG` (default 0 = off; e.g. 35). This is for the case where false alarms stay high at short SOAs. The value is saved on every trial.

**Timing checks**
- New per-trial columns:
  - `critical_timing_ok`: target duration and SOA (or trailing duration) within 8 ms of nominal;
  - `dropped_frame_critical`: a dropped frame between target onset and the end of the display.
- The old `dropped_frame` (anywhere in the trial) is kept.

**Analysis**
- Reads v1 and v2 data. Uses `critical_timing_ok` when present. QC now shows the calibration result, setup overrides, aborted sessions and long breaks. The tilt figure shows hits by tilt for v2 files and the staircase for v1 files.
- Fast RTs are not excluded. RT is timed from the response prompt, after the mask; only lapses over 10 s are removed.

## v1.0 — November 2026

First version, used for the pilot. Left/right staircase titration (weighted up-down), illustrated instructions, slow example trials, Blocks A and B.
