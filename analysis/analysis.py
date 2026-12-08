"""
Cross-talk and recognition errors: analysis of Session 1 (Block A)
Reads data from experiment v1 (left/right staircase) and v2 (tilt calibration on the yes/no task).
PSYC643 project, Parvathi Vijayan; supervisor Dr Rakesh Sengupta. Krea University.

Usage
    python analysis.py --data path/to/csv_folder --out results

Reads every crosstalk_P*_S1_*.csv in --data (files ending _TEST.csv are skipped) and writes
to --out:
    qc_participants.csv      one row per participant: setup, titration, timing, pauses, flags
    exclusions.csv           trials removed and why
    sdt_cells.csv            hit, FA, d', c, PAS per participant x SOA x crowding
    sdt_group.csv            group means and SEs
    stats.txt                repeated-measures ANOVAs, trial-level probit model, model comparison
    model_fits.csv           cross-talk vs Weibull fits to d'
    fig_*.png                figures
    report.html              everything in one page

Requires: pandas, numpy, scipy, statsmodels, matplotlib
"""
import argparse
import base64
import glob
import io
import os
import re

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.optimize import least_squares
from scipy.stats import norm
import statsmodels.api as sm
import statsmodels.formula.api as smf
from statsmodels.stats.anova import AnovaRM

# ------------------------------------------------------------------ settings
TIMING_TOL_MS = 8.0          # max deviation of measured target duration / SOA from nominal
RT_MAX = 10000               # lapses (ms). RT is timed from the response prompt, which appears
                             # after the mask, so fast RTs are valid (decision already made)
TILT_CEILING = 25.0          # titrated tilt at or above this = titration did not converge
MAX_SESSION_MIN = 90         # longer sessions are flagged
MAX_PAUSE_MIN = 15           # longer single pauses are flagged
LAB_DIST_CM = 57             # planned viewing distance
B_CROSSTALK = 5.0            # B in C(L) = A exp[-B (1 - Obar A)^2]
COL = {"crowded": "#c0392b", "spaced": "#1f4e79"}


# ------------------------------------------------------------------ loading
def load(data_dir):
    files = sorted(f for f in glob.glob(os.path.join(data_dir, "crosstalk_P*_S1_*.csv"))
                   if not f.endswith("_TEST.csv"))
    if not files:
        raise SystemExit(f"No Session 1 files found in {data_dir}")
    raw = []
    for f in files:
        d = pd.read_csv(f)
        d["file"] = os.path.basename(f)
        raw.append(d)
    raw = pd.concat(raw, ignore_index=True)
    t = raw[raw.trial_type == "masked-trial"].copy()
    t["pid"] = t["participant"].astype(int)
    for c in ["response", "present", "soa_nominal_ms", "rt", "pas", "tilt_deg", "tilt_dir"]:
        t[c] = pd.to_numeric(t[c], errors="coerce")
    t["correct"] = t["correct"].astype(str).str.lower().eq("true")
    t["dropped_frame"] = t["dropped_frame"].astype(str).str.lower().eq("true")
    if "critical_timing_ok" in t:
        t["critical_timing_ok"] = t["critical_timing_ok"].astype(str).str.lower().map({"true": True, "false": False})
    return raw, t, files


# ------------------------------------------------------------------ QC
def first(d, col, default=np.nan):
    if col not in d:
        return default
    v = d[col].dropna()
    return v.iloc[-1] if len(v) else default


def qc(raw, t):
    rows = []
    for pid, d in raw.groupby("participant"):
        d = d.sort_values("trial_index")
        tt = t[t.pid == pid]
        A = tt[tt.block == "A"]
        gaps = d.time_elapsed.diff() / 60000
        version = "2" if "calibration" in set(tt.block) or str(first(d, "experiment_version", "1")).startswith("2") else "1"
        r = dict(
            pid=int(pid), file=d.file.iloc[0], version=version,
            refresh_hz=first(d, "refresh_hz"), ppd=round(float(first(d, "ppd")), 1),
            screen_cm=first(d, "screen_cm"), dist_cm=first(d, "dist_cm"),
            tilt_main=round(float(first(d, "tilt_main")), 2),
            practice_acc=round(tt[tt.block == "practiceA"].correct.mean(), 2),
            session_min=round(d.time_elapsed.max() / 60000, 1),
            longest_pause_min=round(gaps.max(), 1),
            n_A=len(A),
            dropped_flag_any_phase=int(A.dropped_frame.sum()),
            critical_timing_errors=int(critical_timing_error(A).sum()),
            median_rt=A.rt.median(),
            rating_scale=first(d, "rating_scale", "pas"),
            rating_3or4_pct=round(100 * A.pas.isin([3, 4]).mean(), 1),
            setup_override=str(first(d, "setup_override", "")),
            session_aborted=str(first(d, "session_aborted", "")),
        )
        if version == "1":
            tit = tt[tt.block == "titration"]
            r["calibration"] = f"staircase; acc last 20 = {tit.tail(20).correct.mean():.2f}; {int(first(d, 'n_reversals', 0))} reversals"
        else:
            r["calibration"] = f"{first(d, 'cal_status', '?')}; FA = {float(first(d, 'cal_fa', np.nan)):.2f}; runs = {first(d, 'cal_runs', '?')}"
        flags = []
        if r["tilt_main"] >= TILT_CEILING:
            flags.append("tilt at ceiling")
        if version == "2" and "not_reached" in r["calibration"]:
            flags.append("calibration: 80% hits not reached")
        if version == "2" and "high_fa" in r["calibration"]:
            flags.append("calibration: high false alarms")
        if r["session_min"] > MAX_SESSION_MIN or r["longest_pause_min"] > MAX_PAUSE_MIN:
            flags.append("session interrupted / very long")
        if r["session_aborted"].lower() == "true":
            flags.append("session aborted after long break")
        if abs(float(r["dist_cm"]) - LAB_DIST_CM) > 3:
            flags.append(f"viewing distance {float(r['dist_cm']):.0f} cm, not {LAB_DIST_CM}")
        r["flags"] = "; ".join(flags) if flags else "none"
        rows.append(r)
    return pd.DataFrame(rows)


def critical_timing_error(A):
    """Timing errors in the part of the trial that matters: target duration and SOA."""
    if "critical_timing_ok" in A and A.critical_timing_ok.notna().all():
        return ~A.critical_timing_ok.astype(bool)
    nominal_target = A.frames_target * A.refresh_ms
    nominal_soa = (A.frames_target + A.frames_isi) * A.refresh_ms
    return ((A.target_ms_measured - nominal_target).abs() > TIMING_TOL_MS) | \
           ((A.soa_ms_measured - nominal_soa).abs() > TIMING_TOL_MS)


def exclude(t):
    A = t[t.block == "A"].copy()
    A["excl_timing"] = critical_timing_error(A)
    A["excl_rt"] = A.rt > RT_MAX
    A["excluded"] = A.excl_timing | A.excl_rt
    ex = A.groupby("pid").agg(n=("excluded", "size"), timing=("excl_timing", "sum"),
                              rt=("excl_rt", "sum"), total_excluded=("excluded", "sum")).reset_index()
    ex["pct_excluded"] = (100 * ex.total_excluded / ex.n).round(1)
    return A[~A.excluded].copy(), ex


# ------------------------------------------------------------------ SDT
def sdt_cells(A):
    rows = []
    for (pid, soa, cr), g in A.groupby(["pid", "soa_nominal_ms", "crowding"]):
        p, a = g[g.present == 1], g[g.present == 0]
        nh, nf = p.response.sum(), a.response.sum()
        H = (nh + 0.5) / (len(p) + 1)          # log-linear correction (Hautus, 1995)
        F = (nf + 0.5) / (len(a) + 1)
        rows.append(dict(
            pid=pid, soa=soa, crowding=cr, n_present=len(p), n_absent=len(a),
            hit=nh / len(p), fa=nf / len(a), miss=1 - nh / len(p),
            dprime=norm.ppf(H) - norm.ppf(F), c=-0.5 * (norm.ppf(H) + norm.ppf(F)),
            pas_hit=p[p.response == 1].pas.mean(), pas_miss=p[p.response == 0].pas.mean(),
            miss_pas1_pct=100 * (p[p.response == 0].pas == 1).mean() if (p.response == 0).any() else np.nan,
        ))
    return pd.DataFrame(rows)


def group_means(cells):
    agg = cells.groupby(["soa", "crowding"]).agg(
        hit=("hit", "mean"), fa=("fa", "mean"), dprime=("dprime", "mean"),
        dprime_se=("dprime", lambda x: x.std(ddof=1) / np.sqrt(len(x))),
        c=("c", "mean"), c_se=("c", lambda x: x.std(ddof=1) / np.sqrt(len(x))),
        n=("pid", "nunique")).reset_index()
    return agg


# ------------------------------------------------------------------ statistics
def rm_anova(cells, dv):
    d = cells[["pid", "soa", "crowding", dv]].copy()
    d["soa"] = d.soa.astype(int).astype(str)
    return AnovaRM(d, dv, "pid", within=["soa", "crowding"]).fit()


def probit_sdt(A):
    """Trial-level SDT model (DeCarlo, 1998): probit P('tilted') = -c + d' * present.
    With present coded -0.5/+0.5, every term interacting with `pc` is an effect on d';
    the other terms are effects on the criterion. Participant-specific criterion and d'.
    Standard errors are clustered by participant (unreliable with very few participants)."""
    d = A.copy()
    d["pc"] = d.present - 0.5
    d["soa_f"] = d.soa_nominal_ms.astype(int).astype(str)
    d["crowd_c"] = np.where(d.crowding == "crowded", 0.5, -0.5)
    f = "response ~ C(soa_f, Sum) * crowd_c * pc + C(pid) + C(pid):pc"
    m = smf.glm(f, d, family=sm.families.Binomial(link=sm.families.links.Probit()))
    res_naive = m.fit()
    try:
        res = m.fit(cov_type="cluster", cov_kwds={"groups": d.pid})
    except Exception:
        res = res_naive
    return res_naive, res


# ------------------------------------------------------------------ model comparison
def crosstalk_dprime(params, soa, crowded):
    D, t50, s, obar_c = params
    A = 1.0 / (1.0 + np.exp(-(soa - t50) / s))
    obar = np.where(crowded, obar_c, 1.0)
    C = A * np.exp(-B_CROSSTALK * (1 - obar * A) ** 2)
    return D * C


def weibull_dprime(params, soa, crowded):
    D, lam_s, lam_c, k = params
    lam = np.where(crowded, lam_c, lam_s)
    return D * (1 - np.exp(-(soa / lam) ** k))


def fit_models(cells):
    out = []
    targets = [(pid, g) for pid, g in cells.groupby("pid")]
    gm = cells.groupby(["soa", "crowding"]).dprime.mean().reset_index()
    targets.append(("group mean", gm))
    for pid, g in targets:
        soa = g.soa.values.astype(float)
        crowded = (g.crowding == "crowded").values
        y = g.dprime.values
        n = len(y)
        fits = {}
        specs = {
            "cross-talk": (crosstalk_dprime, [3, 120, 30, 0.9], ([0, 0, 1, 0.3], [8, 400, 200, 1.0])),
            "weibull": (weibull_dprime, [3, 120, 120, 2], ([0, 1, 1, 0.3], [8, 1000, 1000, 10])),
        }
        for name, (fn, x0, bounds) in specs.items():
            best = None
            for jitter in range(20):            # multistart
                start = np.array(x0, float) * (1 + 0.3 * np.random.default_rng(jitter).standard_normal(len(x0)))
                start = np.clip(start, bounds[0], bounds[1])
                try:
                    r = least_squares(lambda p: fn(p, soa, crowded) - y, start, bounds=bounds)
                except ValueError:
                    continue
                if best is None or r.cost < best.cost:
                    best = r
            sse = 2 * best.cost
            k = len(x0)
            aic = n * np.log(sse / n) + 2 * k
            fits[name] = (best.x, sse, aic)
            out.append(dict(pid=pid, model=name, sse=round(sse, 3), aic=round(aic, 2),
                            params=np.round(best.x, 3).tolist()))
    res = pd.DataFrame(out)
    res["delta_aic_vs_best"] = res.groupby("pid").aic.transform(lambda a: (a - a.min()).round(2))
    return res


# ------------------------------------------------------------------ figures
def savefig(fig, out, name):
    path = os.path.join(out, name)
    fig.savefig(path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return path


def fig_dprime(cells, gm, fits, out):
    pids = sorted(cells.pid.unique())
    fig, axes = plt.subplots(1, len(pids) + 1, figsize=(3.2 * (len(pids) + 1), 3.2), sharey=True)
    grid = np.linspace(40, 310, 200)
    for ax, pid in zip(axes, pids + ["group mean"]):
        g = gm if pid == "group mean" else cells[cells.pid == pid]
        for cr in ["spaced", "crowded"]:
            s = g[g.crowding == cr].sort_values("soa")
            if pid == "group mean":
                ax.errorbar(s.soa, s.dprime, yerr=s.dprime_se, marker="o", color=COL[cr], label=cr, capsize=3, lw=1.5)
            else:
                ax.plot(s.soa, s.dprime, marker="o", color=COL[cr], label=cr, lw=1.5)
            f = fits[(fits.pid == pid) & (fits.model == "cross-talk")]
            if len(f):
                ax.plot(grid, crosstalk_dprime(f.params.iloc[0], grid, cr == "crowded"),
                        color=COL[cr], ls=":", lw=1)
        ax.axhline(0, color="grey", lw=0.6)
        ax.set_title(f"P{pid}" if pid != "group mean" else "Group mean ± SE", fontsize=10)
        ax.set_xlabel("SOA (ms)")
        ax.set_xticks([50, 100, 150, 200, 300])
    axes[0].set_ylabel("d′")
    axes[0].legend(frameon=False, fontsize=8)
    fig.suptitle("Sensitivity by SOA and crowding (dotted: cross-talk model fit)", fontsize=11, y=1.06)
    return savefig(fig, out, "fig_dprime.png")


def fig_hit_fa(gm, out):
    fig, axes = plt.subplots(1, 2, figsize=(8, 3.2))
    for cr in ["spaced", "crowded"]:
        s = gm[gm.crowding == cr].sort_values("soa")
        axes[0].plot(s.soa, s.hit, marker="o", color=COL[cr], label=f"hits, {cr}")
        axes[0].plot(s.soa, s.fa, marker="s", ls="--", color=COL[cr], label=f"false alarms, {cr}")
        axes[1].errorbar(s.soa, s.c, yerr=s.c_se, marker="o", color=COL[cr], label=cr, capsize=3)
    axes[0].set_ylabel("Proportion 'tilted'")
    axes[0].set_ylim(0, 1)
    axes[0].legend(frameon=False, fontsize=7)
    axes[1].axhline(0, color="grey", lw=0.6)
    axes[1].set_ylabel("Criterion c (negative = liberal)")
    fig.subplots_adjust(wspace=0.35)
    for ax in axes:
        ax.set_xlabel("SOA (ms)")
        ax.set_xticks([50, 100, 150, 200, 300])
    fig.suptitle("Group means: hits, false alarms and criterion", fontsize=11)
    return savefig(fig, out, "fig_hit_fa_c.png")


def fig_titration(t, out):
    """v1: staircase per participant. v2: hit rate by tilt in the calibration block, with FA."""
    pids = sorted(t.pid.unique())
    fig, axes = plt.subplots(1, len(pids), figsize=(3.2 * len(pids), 2.8), sharey=False, squeeze=False)
    for ax, pid in zip(axes[0], pids):
        tt = t[t.pid == pid]
        if "calibration" in set(tt.block):
            c = tt[tt.block == "calibration"]
            last = c[c.run == c.run.max()]
            pr = last[last.present == 1].groupby("tilt_deg").response.mean()
            fa = last[last.present == 0].response.mean()
            ax.plot(pr.index, pr.values, marker="o", color="#1f4e79", label="hits")
            ax.axhline(fa, color="#c0392b", ls="--", lw=1, label=f"FA = {fa:.2f}")
            ax.axhline(0.8, color="grey", ls=":", lw=0.8)
            tm = tt.tilt_main.dropna() if "tilt_main" in tt else pd.Series(dtype=float)
            if len(tm):
                ax.axvline(tm.iloc[-1], color="#2e7d32", lw=1, label=f"chosen {tm.iloc[-1]:.1f}°")
            ax.set_ylim(0, 1.02)
            ax.set_xlabel("Tilt (deg)")
            ax.legend(frameon=False, fontsize=7)
            ax.set_title(f"P{pid} (calibration, run {int(last.run.max())})", fontsize=10)
        else:
            g = tt[tt.block == "titration"].reset_index(drop=True)
            ax.plot(g.index + 1, g.tilt_deg, color="#555", lw=1)
            ax.scatter(g.index + 1, g.tilt_deg, c=np.where(g.correct, "#2e7d32", "#c62828"), s=12, zorder=3)
            ax.axhline(30, color="grey", ls=":", lw=0.8)
            ax.set_xlabel("Titration trial")
            ax.set_ylabel("Tilt (deg)")
            ax.set_title(f"P{pid} (staircase)", fontsize=10)
    fig.suptitle("Tilt setting per participant", fontsize=11, y=1.07)
    return savefig(fig, out, "fig_titration.png")


def fig_pas(A, out):
    p = A[A.present == 1].copy()
    p["outcome"] = np.where(p.response == 1, "hit", "miss")
    fig, axes = plt.subplots(1, 2, figsize=(8, 3.2))
    for oc, ls in [("hit", "-"), ("miss", "--")]:
        for cr in ["spaced", "crowded"]:
            s = p[(p.outcome == oc) & (p.crowding == cr)].groupby("soa_nominal_ms").pas.mean()
            axes[0].plot(s.index, s.values, marker="o", ls=ls, color=COL[cr], label=f"{oc}, {cr}")
    scale = A.rating_scale.dropna().iloc[0] if "rating_scale" in A and A.rating_scale.notna().any() else "pas"
    axes[0].set_ylabel("Mean confidence (1–4)" if scale == "confidence" else "Mean PAS (1–4)")
    axes[0].set_ylim(1, 4)
    axes[0].legend(frameon=False, fontsize=7)
    dist = A.pas.value_counts(normalize=True).sort_index()
    axes[1].bar(dist.index.astype(int).astype(str), dist.values, color="#777")
    axes[1].set_xlabel("Confidence rating" if scale == "confidence" else "PAS rating")
    axes[1].set_ylabel("Proportion of Block A trials")
    axes[0].set_xlabel("SOA (ms)")
    axes[0].set_xticks([50, 100, 150, 200, 300])
    fig.suptitle("Visibility ratings (target-present trials, left)", fontsize=11)
    return savefig(fig, out, "fig_pas.png")


# ------------------------------------------------------------------ report
def img_tag(path):
    with open(path, "rb") as fh:
        b = base64.b64encode(fh.read()).decode()
    return f'<img src="data:image/png;base64,{b}" style="max-width:100%">'


def html_table(df):
    return df.to_html(index=False, border=0, classes="t", float_format=lambda x: f"{x:.2f}")


def write_report(out, qcdf, ex, gm, stats_txt, fits, figs):
    css = """body{font-family:Arial,sans-serif;max-width:1100px;margin:24px auto;color:#222;line-height:1.45}
    h1{color:#1f4e79}h2{color:#1f4e79;border-bottom:1px solid #ccc;padding-bottom:3px}
    table.t{border-collapse:collapse;font-size:12px;margin:8px 0}table.t td,table.t th{border:1px solid #ccc;padding:3px 6px}
    table.t th{background:#e8eef5}pre{background:#f6f6f6;padding:10px;font-size:11px;overflow-x:auto}"""
    gm2 = gm.copy()
    gm2["soa"] = gm2.soa.astype(int)
    html = f"""<html><head><meta charset="utf-8"><title>Cross-talk pilot analysis</title><style>{css}</style></head><body>
    <h1>Cross-talk and recognition errors: Session 1 analysis</h1>
    <p>Generated by analysis.py. Participants: {', '.join('P'+str(p) for p in qcdf.pid)}.</p>
    <h2>1. Data quality</h2><div style="overflow-x:auto">{html_table(qcdf.drop(columns=["file"]))}</div>
    <h3>Trial exclusions (Block A)</h3>{html_table(ex)}
    <p>Timing exclusions use only the target duration and SOA (tolerance {TIMING_TOL_MS:.0f} ms); RT above {RT_MAX} ms (lapses). RT is measured from the response prompt, after the mask, so it is not a speed measure.</p>
    {img_tag(figs['titration'])}
    <h2>2. Sensitivity (d′)</h2>{img_tag(figs['dprime'])}
    <h2>3. Hits, false alarms, criterion</h2>{img_tag(figs['hitfa'])}{html_table(gm2)}
    <h2>4. Visibility ratings</h2>{img_tag(figs['pas'])}
    <h2>5. Model comparison (cross-talk vs Weibull, fitted to d′)</h2>{html_table(fits)}
    <h2>6. Statistics</h2><pre>{stats_txt}</pre>
    </body></html>"""
    path = os.path.join(out, "report.html")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(html)
    return path


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", default="results")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    raw, t, files = load(a.data)
    qcdf = qc(raw, t)
    A, ex = exclude(t)
    cells = sdt_cells(A)
    gm = group_means(cells)
    fits = fit_models(cells)

    buf = io.StringIO()
    buf.write(f"Files: {[os.path.basename(f) for f in files]}\n\n")
    for dv in ["dprime", "c"]:
        buf.write(f"=== Repeated-measures ANOVA on {dv} (SOA x crowding), N = {cells.pid.nunique()} ===\n")
        try:
            buf.write(str(rm_anova(cells, dv)) + "\n")
        except Exception as e:
            buf.write(f"not run: {e}\n")
    buf.write("=== Trial-level probit SDT model ===\n")
    buf.write("Terms with 'pc' are effects on d'; the key test is C(soa_f):crowd_c:pc.\n")
    try:
        naive, clustered = probit_sdt(A)
        keep = [n for n in clustered.params.index if "pc" in n and "pid" not in n]
        tab = pd.DataFrame({"coef": clustered.params[keep], "se_cluster": clustered.bse[keep],
                            "p_cluster": clustered.pvalues[keep], "se_naive": naive.bse[keep],
                            "p_naive": naive.pvalues[keep]}).round(4)
        buf.write(tab.to_string() + "\n")
        inter = [n for n in keep if "soa_f" in n and "crowd_c" in n]
        if inter:
            R = np.zeros((len(inter), len(clustered.params)))
            for i, n in enumerate(inter):
                R[i, list(clustered.params.index).index(n)] = 1
            w = naive.wald_test(R, scalar=True)
            buf.write(f"\nWald test, SOA x crowding on d' (naive SEs): chi2({len(inter)}) = "
                      f"{float(w.statistic):.2f}, p = {float(w.pvalue):.4f}\n")
    except Exception as e:
        buf.write(f"not run: {e}\n")
    buf.write("\n=== Model comparison on d' (lower AIC = better; 4 parameters each) ===\n")
    buf.write(fits.to_string(index=False) + "\n")
    stats_txt = buf.getvalue()

    figs = dict(dprime=fig_dprime(cells, gm, fits, a.out), hitfa=fig_hit_fa(gm, a.out),
                titration=fig_titration(t, a.out), pas=fig_pas(A, a.out))
    qcdf.to_csv(os.path.join(a.out, "qc_participants.csv"), index=False)
    ex.to_csv(os.path.join(a.out, "exclusions.csv"), index=False)
    cells.round(4).to_csv(os.path.join(a.out, "sdt_cells.csv"), index=False)
    gm.round(4).to_csv(os.path.join(a.out, "sdt_group.csv"), index=False)
    fits.to_csv(os.path.join(a.out, "model_fits.csv"), index=False)
    with open(os.path.join(a.out, "stats.txt"), "w") as fh:
        fh.write(stats_txt)
    rep = write_report(a.out, qcdf, ex, gm, stats_txt, fits, figs)
    print(stats_txt)
    print("Report:", rep)


if __name__ == "__main__":
    main()
