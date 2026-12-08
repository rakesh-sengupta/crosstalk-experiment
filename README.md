# Cross-talk and recognition errors in visual search

PSYC643 (Neuroscience) project · Parvathi Vijayan · Supervisor: Dr Rakesh Sengupta
Computational Cognition Laboratory, Krea University

Can a target that is looked at still be missed because feedback processing was cut short, leaving it degraded by cross-talk between overlapping receptive fields? This repository holds the jsPsych experiment and the analysis code that test this, based on the cross-talk function of the hierarchical OCOS model (Sengupta, 2025, *Scientific Reports* 15:23000):

C(L) = A(L) · exp[−B (1 − Ō·A(L))²]

Processing time is manipulated with the target–mask SOA (Block A) or the trailing duration of a four-dot mask (Block B). Receptive-field overlap is manipulated with crowded vs spaced flankers.

## Repository layout

```
experiment/     jsPsych 8 experiment (runs offline; jsPsych files are in experiment/lib)
  index.html          open this to run
  experiment.js       settings (CONFIG), timeline, calibration, instructions
  plugin-masked-trial.js  frame-counted display plugin
  README.md           how to run a session, settings, data columns
analysis/       Python analysis (QC, signal detection, statistics, model comparison, report)
tests/          automated run (Playwright) and a unit test of the calibration fit
docs/           experiment design and the December 2026 pilot report
data/           put participant CSV files here (ignored by git; see data/README.md)
CHANGELOG.md    what changed between versions
```

## Quick start

**Run a session** (lab PC, Chrome): open `experiment/index.html`, fill the setup form, follow the screens. Details are in [`experiment/README.md`](experiment/README.md).

**Analyse** (Python 3.10+):

```bash
pip install -r analysis/requirements.txt
python analysis/analysis.py --data data --out results
```

This writes the QC tables, signal-detection tables, statistics, figures and `results/report.html`.

**Test** (optional, needs Node.js):

```bash
npm install playwright
node tests/run_test.js 1          # Session 1 with simulated responses, saves a _TEST.csv
node tests/run_test.js 2 confidence
node tests/unit_calibration.js    # checks the calibration fit
```

## Design in brief

| Session | Contents | Trials | Time |
|---|---|---|---|
| 1 | Instructions → examples → practice (20) → tilt calibration (80) → Block A | 480 in Block A | ≈ 55 min |
| 2 | Instructions → examples → practice (16) → Block B | 256 | ≈ 25 min |

- **Block A:** SOA 50/100/150/200/300 ms × crowded/spaced × target present/absent, 24 trials per cell.
- **Block B:** trailing four-dot duration 0/83/167/317 ms × crowded/spaced × present/absent, 16 per cell.
- **Each trial:** fixation 500 ms → central arrow cue 300 ms → blank 400 ms → target array for 33 ms → mask → "tilted?" yes/no → visibility rating 1–4.
- **Tilt:** calibrated per participant in Session 1 so that hits in the spaced, 300 ms condition are about 80%.

## Version

Current: **v2.0** (after the December 2026 pilot). See [`CHANGELOG.md`](CHANGELOG.md).

## Licence

No licence file is included yet. Add one (e.g. MIT for code, CC-BY for documents) before making the repository public. jsPsych (in `experiment/lib`) is MIT-licensed.
