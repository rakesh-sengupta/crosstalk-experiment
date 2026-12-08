/*
 * Cross-talk and recognition errors in visual search  (v2.0)
 * PSYC643 project (Parvathi Vijayan; supervisor Dr Rakesh Sengupta), Krea University
 *
 * Session 1: instructions -> examples -> practice -> tilt calibration -> Block A (backward masking, 480 trials)
 * Session 2: instructions -> examples -> practice -> Block B (common-onset four-dot masking, 256 trials)
 *
 * v2.0 changes after the December 2026 pilot (see CHANGELOG.md):
 *   - tilt is calibrated on the main yes/no task (fixed tilts), not with a left/right staircase
 *   - setup deviations (distance, refresh, screen size) must be confirmed by the experimenter
 *   - long breaks are logged; a break over ABORT_BREAK_MIN ends the session (data saved)
 *   - visibility scale anchored with slow vs real-speed examples; optional confidence scale
 *   - optional mask without near-vertical segments; timing checked in the target-to-mask window
 *
 * URL options:
 *   ?test=1     fast automatic run with simulated responses (for checking only)
 *   ?preview=1  static stimulus preview (no data)
 */

// ============================================================ CONFIG
const CONFIG = {
  // geometry (degrees of visual angle)
  ECC: 6, N_ITEMS: 6, LINE_LEN: 1.0, LINE_W: 0.1,
  FLANK_SP: { crowded: 1.5, spaced: 4.5 },      // centre-to-centre, radial
  DOT_SQUARE: 1.5, DOT_DIAM: 0.15, MASK_SEGMENTS: 4,
  MASK_EXCLUDE_VERTICAL_DEG: 0,     // e.g. 35: mask segments never within +/-35 deg of vertical (0 = off)
  // timing (ms; converted to whole frames at the measured refresh rate)
  FIX_MS: 500, CUE_MS: 300, BLANK_MS: 400, TARGET_MS: 33.3, MASK_MS: 200, ITI_MS: 500,
  SOAS: [50, 100, 150, 200, 300],
  TRAILING_MS: [0, 83.3, 166.7, 316.7],
  // trial counts
  REPS_A: 24, RUNS_A: 8,            // 5 SOA x 2 crowding x 2 present x 24 = 480
  REPS_B: 16, RUNS_B: 4,            // 4 trailing x 2 crowding x 2 present x 16 = 256
  PRACTICE_A: 20, PRACTICE_B: 16, PRACTICE_TILT: 16,
  // tilt calibration: fixed tilts on the main yes/no task (spaced, SOA 300 ms, no feedback)
  CAL_TILTS: [4, 8, 12, 16, 24], CAL_PRESENT_PER_TILT: 10, CAL_ABSENT: 30, CAL_SOA: 300,
  CAL_TARGET_HIT: 0.80,             // chosen tilt = where the fitted hit rate reaches this
  CAL_FA_MAX: 0.20,                 // false-alarm rate above this triggers a warning
  CAL_MAX_RUNS: 2,                  // the experimenter may repeat calibration once
  TILT_SCALE: 1.0,                  // main-task tilt = calibrated tilt x this
  // visibility / confidence rating: "pas" or "confidence"
  RATING: "pas",
  // protocol checks
  LAB_DIST_CM: 57, DIST_TOL_CM: 2, LAB_SCREEN_CM: null,   // set LAB_SCREEN_CM to the lab monitor width to check it
  MAX_BREAK_MIN: 15,                // longer breaks are logged and shown to the experimenter
  ABORT_BREAK_MIN: 60,              // a break longer than this ends the session (0 = never)
  // display
  BG: "#808080", FG: "#1a1a1a",
  DEFAULT_SCREEN_CM: 53.0, DEFAULT_DIST_CM: 57,
};

const RATINGS = {
  pas: {
    question: "How clearly did you see that line?",
    lines: ["1   No experience (did not see it)", "2   Brief glimpse (saw something)", "3   Almost clear", "4   Clear"],
    rows: [["No experience", "I did not see the line at all"],
           ["Brief glimpse", "I saw something, but could not tell what"],
           ["Almost clear", "I think I saw the line, but I am not completely sure"],
           ["Clear", "I saw the line clearly"]],
  },
  confidence: {
    question: "How sure are you of your answer?",
    lines: ["1   Guessing", "2   Slightly sure", "3   Fairly sure", "4   Certain"],
    rows: [["Guessing", "I had no idea"], ["Slightly sure", "More a feeling than a decision"],
           ["Fairly sure", "I think I am right"], ["Certain", "I am sure I am right"]],
  },
};

const PARAMS = new URLSearchParams(window.location.search);
const TEST = PARAMS.get("test") === "1";
if (TEST) Object.assign(CONFIG, { REPS_A: 1, RUNS_A: 2, REPS_B: 1, RUNS_B: 1, PRACTICE_A: 4, PRACTICE_B: 4,
  CAL_PRESENT_PER_TILT: 2, CAL_ABSENT: 4 });
if (PARAMS.get("rating")) CONFIG.RATING = PARAMS.get("rating");
if (TEST && PARAMS.get("breaktest") === "1") Object.assign(CONFIG, { MAX_BREAK_MIN: 0.0001, ABORT_BREAK_MIN: 0.0002 });
const RATING = RATINGS[CONFIG.RATING] || RATINGS.pas;

// ============================================================ STATE
const STATE = {
  pid: null, session: 1, ppd: null, frameMs: null, refreshHz: null,
  tilt: null, keys: null, distCm: null, screenCm: null,
  calRun: 0, calRepeat: false, cal: null,
  breakStart: null, lastBreakMin: 0, longBreaks: 0, aborted: false,
};

const jsPsych = initJsPsych({
  on_finish: () => saveData(true),
});

// ============================================================ HELPERS
function shuffle(a) { return jsPsych.randomization.shuffle(a); }
function frames(ms) { return Math.max(0, Math.round(ms / STATE.frameMs)); }
function randInt(n) { return Math.floor(Math.random() * n); }

function computePPD(screenCm, distCm) {
  const pxPerCm = window.screen.width / screenCm;           // CSS px (browser zoom must be 100%)
  const cmPerDeg = 2 * distCm * Math.tan((0.5 * Math.PI) / 180);
  return pxPerCm * cmPerDeg;
}

function measureRefresh(done) {
  const ts = [];
  function tick(t) {
    ts.push(t);
    if (ts.length < 121) requestAnimationFrame(tick);
    else {
      const d = [];
      for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
      d.sort((a, b) => a - b);
      const med = d[Math.floor(d.length / 2)];
      done(med);
    }
  }
  requestAnimationFrame(tick);
}

function fileName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  return `crosstalk_P${STATE.pid}_S${STATE.session}_${stamp}${TEST ? "_TEST" : ""}.csv`;
}

function saveData(final) {
  const csv = jsPsych.data.get().filter({ trial_type: "masked-trial" }).csv();
  try { localStorage.setItem(`crosstalk_backup_P${STATE.pid}_S${STATE.session}`, csv); } catch (e) { /* storage may be unavailable */ }
  if (final) jsPsych.data.get().localSave("csv", fileName());
}

function frameSet(maskType, soaMs, trailingMs) {
  const t = frames(CONFIG.TARGET_MS);
  return {
    fix: frames(CONFIG.FIX_MS), cue: frames(CONFIG.CUE_MS), blank: frames(CONFIG.BLANK_MS),
    target: t,
    isi: maskType === "pattern" ? Math.max(0, frames(soaMs) - t) : 0,
    mask: maskType === "pattern" ? frames(CONFIG.MASK_MS) : 0,
    trailing: maskType === "dots" ? frames(trailingMs) : 0,
  };
}

function baseSpec(o) {
  return Object.assign({
    cfg: CONFIG, ppd: STATE.ppd, frame_ms: STATE.frameMs,
    cue_pos: randInt(CONFIG.N_ITEMS), tilt_dir: Math.random() < 0.5 ? -1 : 1,
    tilt_deg: STATE.tilt, keys: STATE.keys, ask_pas: true, feedback: false, auto: TEST,
    rating_scale: CONFIG.RATING, rating_lines: RATING.lines, rating_question: RATING.question,
    soa_ms: null, trailing_ms: null, run: null, trial_in_block: null,
  }, o, { frames: frameSet(o.mask_type, o.soa_ms, o.trailing_ms) });
}

function maskedTrial(specFn) {
  return { type: jsPsychMaskedTrial, spec: specFn, post_trial_gap: CONFIG.ITI_MS };
}

function textScreen(html, keys = [" "]) {
  const t = { type: jsPsychHtmlKeyboardResponse, stimulus: `<div class="msg">${html}</div>`, choices: keys };
  if (TEST) { t.choices = "NO_KEYS"; t.trial_duration = 20; }
  return t;
}

// ============================================================ SETUP SCREENS
const setupForm = {
  type: jsPsychSurveyHtmlForm,
  preamble: "<h2>Session setup (experimenter)</h2>",
  html: `
    <div class="form">
      <label>Participant number <input name="pid" type="number" min="1" required value="${TEST ? 99 : ""}"></label>
      <label>Session
        <select name="session"><option value="1">1 — calibration + Block A</option><option value="2">2 — Block B</option></select></label>
      <label>Visible screen width (cm) <input name="screen_cm" type="number" step="0.1" required value="${CONFIG.DEFAULT_SCREEN_CM}"></label>
      <label>Viewing distance (cm) <input name="dist_cm" type="number" step="0.1" required value="${CONFIG.DEFAULT_DIST_CM}"></label>
      <label>Tilt from Session 1 (deg; <b>required</b> for Session 2, blank for Session 1) <input name="tilt" type="number" step="0.01" value="${TEST ? 12 : ""}"></label>
    </div>`,
  button_label: "Continue",
  on_finish: (d) => {
    const r = d.response;
    STATE.pid = parseInt(r.pid, 10);
    STATE.session = parseInt(r.session, 10);
    STATE.screenCm = parseFloat(r.screen_cm);
    STATE.distCm = parseFloat(r.dist_cm);
    STATE.ppd = computePPD(STATE.screenCm, STATE.distCm);
    if (r.tilt) STATE.tilt = parseFloat(r.tilt);
    // counterbalance response keys by participant number
    STATE.keys = STATE.pid % 2 === 0
      ? { yes: "f", no: "j", left: "f", right: "j" }
      : { yes: "j", no: "f", left: "f", right: "j" };
    jsPsych.data.addProperties({
      participant: STATE.pid, session: STATE.session,
      screen_cm: parseFloat(r.screen_cm), dist_cm: parseFloat(r.dist_cm),
      screen_px: window.screen.width, dpr: window.devicePixelRatio || 1,
      key_tilted: STATE.keys.yes, key_not_tilted: STATE.keys.no,
      rating_scale: CONFIG.RATING, experiment_version: "2.0",
    });
    if (STATE.tilt !== null) jsPsych.data.addProperties({ tilt_main: STATE.tilt, tilt_source: "entered_from_session1" });
  },
};

const refreshCheck = {
  type: jsPsychCallFunction,
  async: true,
  func: (done) => measureRefresh((ms) => {
    STATE.frameMs = ms;
    STATE.refreshHz = 1000 / ms;
    jsPsych.data.addProperties({ refresh_hz: Math.round(STATE.refreshHz * 10) / 10, ppd: STATE.ppd });
    done({ refresh_hz: STATE.refreshHz });
  }),
};

function setupWarnings() {
  const w = [];
  const needPx = (CONFIG.ECC + CONFIG.FLANK_SP.spaced + CONFIG.LINE_LEN) * STATE.ppd;
  if (needPx >= Math.min(window.innerWidth, window.innerHeight) / 2)
    w.push(`The spaced flanker (${(CONFIG.ECC + CONFIG.FLANK_SP.spaced).toFixed(1)}°) does not fit on screen.`);
  if (Math.abs(STATE.refreshHz - 60) > 2 && Math.abs(STATE.refreshHz - 120) > 3)
    w.push(`Refresh rate is ${STATE.refreshHz.toFixed(1)} Hz, not 60 or 120 Hz.`);
  if (Math.abs(STATE.distCm - CONFIG.LAB_DIST_CM) > CONFIG.DIST_TOL_CM)
    w.push(`Viewing distance is ${STATE.distCm} cm. The protocol is ${CONFIG.LAB_DIST_CM} cm on the chin-rest.`);
  if (CONFIG.LAB_SCREEN_CM && Math.abs(STATE.screenCm - CONFIG.LAB_SCREEN_CM) > 0.5)
    w.push(`Screen width is ${STATE.screenCm} cm. The lab monitor is ${CONFIG.LAB_SCREEN_CM} cm. Is this the lab computer?`);
  if (STATE.session === 2 && STATE.tilt === null)
    w.push("Session 2 needs the tilt from Session 1. Reload the page and enter it.");
  return w;
}

const displayInfo = {
  type: jsPsychHtmlKeyboardResponse,
  stimulus: () => {
    const w = setupWarnings();
    const hz = STATE.refreshHz.toFixed(1);
    const blocking = STATE.session === 2 && STATE.tilt === null;
    const warn = w.length
      ? `<div class="warnbox"><p class="warn">Protocol check — please read:</p><ul>${w.map((x) => `<li>${x}</li>`).join("")}</ul>
         ${blocking ? "<p class=\"warn\">The session cannot start without the tilt. Close this window and start again.</p>"
                    : "<p>Fix the setup and reload, or press <b>C</b> to continue anyway (this is recorded in the data).</p>"}</div>`
      : "<p>All setup checks passed. Press SPACE to continue.</p>";
    return `<div class="msg"><h3>Display check (experimenter)</h3>
      <p>Refresh: <b>${hz} Hz</b> (1 frame = ${STATE.frameMs.toFixed(2)} ms) &nbsp;|&nbsp; ${STATE.ppd.toFixed(1)} px/deg
      &nbsp;|&nbsp; distance ${STATE.distCm} cm</p>
      <p>Target = ${frames(CONFIG.TARGET_MS)} frames; SOAs = ${CONFIG.SOAS.map(frames).join(", ")} frames;
      trailing = ${CONFIG.TRAILING_MS.map(frames).join(", ")} frames</p>
      <p>Browser zoom must be 100%.</p>${warn}</div>`;
  },
  choices: () => {
    if (TEST) return "NO_KEYS";
    if (STATE.session === 2 && STATE.tilt === null) return "NO_KEYS";
    return setupWarnings().length ? ["c"] : [" "];
  },
  trial_duration: TEST ? 20 : null,
  on_finish: (d) => {
    const w = setupWarnings();
    jsPsych.data.addProperties({ setup_override: w.length > 0, setup_warnings: w.join(" | ") });
  },
};

const fullscreenOn = { type: jsPsychFullscreen, fullscreen_mode: true };

// ============================================================ INSTRUCTIONS
// Short pages, one idea each, with pictures drawn by the same code as the real trials.

function illus(phase, o = {}) {
  const c = document.createElement("canvas");
  c.width = 640; c.height = 480;
  // drawn larger than real size (longer, thicker lines) so the parts are easy to see
  const big = Object.assign({}, CONFIG, { LINE_LEN: 1.7, LINE_W: 0.2, DOT_DIAM: 0.3, DOT_SQUARE: 2.0, ARROW_LEN: 2.4, FIX_R: 0.14,
    FLANK_SP: { crowded: 2.3, spaced: 2.3 } });
  jsPsychMaskedTrial.renderStatic(c, Object.assign({
    cfg: big, ppd: 28, cue_pos: 1, crowding: "crowded", present: 1, tilt_dir: 1, tilt_deg: 20,
    mask_type: "pattern",
  }, o), phase);
  return `<img class="illus" src="${c.toDataURL()}" alt="">`;
}

function key(k) { return `<span class="key">${k.toUpperCase()}</span>`; }

function page(title, body) { return `<div class="page"><h2>${title}</h2>${body}</div>`; }

function instructionPages(kind) {
  const k = STATE.keys;
  const isB = kind === "B";
  const maskOpt = isB ? { mask_type: "dots" } : {};
  const pages = [];

  pages.push(page("What you will do",
    `<p class="big">Lines will flash around a dot in the middle of the screen.</p>
     <p class="big">You only need to look at <b>one</b> line: the one an arrow points to.</p>`));

  pages.push(page("Step 1 — Look at the dot",
    `${illus("fix")}
     <p class="big">Keep your eyes on the dot <b>the whole time</b>.</p>
     <p>Do not move your eyes during a trial, even when things appear around the dot.</p>`));

  pages.push(page("Step 2 — An arrow points to one place",
    `${illus("cue", { hint: true })}
     <p class="big">The arrow points to where the important line will appear (circled here).</p>
     <p>Keep your eyes on the dot. Just pay attention to that place.</p>`));

  {
    pages.push(page("Step 3 — The lines flash",
      `<div class="pair"><div>${illus("target", Object.assign({ hint: true }, maskOpt))}<p><b>Tilted</b></p></div>
       <div>${illus("target", Object.assign({ present: 0, hint: true }, maskOpt))}<p><b>Not tilted</b> (straight)</p></div></div>
       <p class="big">Only the circled line matters. Sometimes it is tilted, sometimes straight.</p>
       <p>Ignore the other lines, including the two right next to it. (There is no circle in the real task.)</p>
       <p>The lines flash for a very short time. Here the tilt is large; in the task it is smaller.</p>`));
  }

  if (isB) {
    pages.push(page("Step 4 — Four dots stay behind",
      `${illus("trailing", maskOpt)}
       <p class="big">After the lines disappear, four small dots may stay on the screen for a moment.</p>
       <p>This is meant to make the task hard. If you are not sure, make your best guess.</p>`));
  } else {
    pages.push(page("Step 4 — A pattern covers the lines",
      `${illus("mask")}
       <p class="big">Right after the flash, a pattern of crossed lines covers everything.</p>
       <p>This is meant to make the task hard. If you are not sure, make your best guess.</p>`));
  }

  {
    pages.push(page("Step 5 — Answer: tilted or not?",
      `<p class="big">Was the line at the arrow tilted?</p>
       <div class="keys"><div>${key(k.yes)}<p><b>tilted</b></p></div><div>${key(k.no)}<p><b>not tilted</b></p></div></div>
       <p>Keep your fingers on these two keys. There is no time limit, but go with your first impression.</p>`));
    pages.push(page(CONFIG.RATING === "confidence" ? "Step 6 — How sure are you?" : "Step 6 — How clearly did you see it?",
      `<p class="big">${RATING.question} Press 1, 2, 3 or 4:</p>
       <table class="pas">
         ${RATING.rows.map((r, i) => `<tr><td>${key(String(i + 1))}</td><td><b>${r[0]}</b> — ${r[1]}</td></tr>`).join("")}
       </table>
       <p class="big">Please use <b>all four</b> numbers. The next examples show what they mean.</p>
       <p>There are no right or wrong answers here. Just say how it was for you.</p>`));
  }

  const nextStep = "First you will see a few examples, including two <b>slow</b> ones. Then some practice trials, with feedback (Correct / Incorrect).";
  pages.push(page("Ready?",
    `<p class="big">Remember: eyes on the dot, attention on the arrow's line.</p>
     <p class="big">${nextStep}</p>
     <p>If anything is unclear, ask the experimenter now.</p>`));
  return pages;
}

function instructions(kind) {
  if (TEST) return textScreen("instructions");
  return {
    type: jsPsychInstructions,
    pages: () => instructionPages(kind),
    show_clickable_nav: true,
    key_forward: "ArrowRight",
    key_backward: "ArrowLeft",
    button_label_next: "Next",
    button_label_previous: "Back",
  };
}

// Examples: slow trials first (what a clear view looks like), then one real-speed trial at the
// shortest SOA (what a brief glimpse looks like), each followed by a note on how to rate it.
function exampleTrial(kind, opts) {
  return maskedTrial(() => {
    const isB = kind === "B";
    const s = baseSpec(Object.assign({
      block: "demo", mode: "yesno", mask_type: isB ? "dots" : "pattern",
      soa_ms: isB ? null : opts.soa, trailing_ms: isB ? opts.trailing : null,
      crowding: "spaced", tilt_deg: 20, feedback: true,
    }, opts));
    if (opts.slow) {
      s.frames.target = frames(600);
      if (!isB) { s.frames.isi = frames(300); s.frames.mask = frames(800); }
      else s.frames.trailing = frames(800);
    }
    return s;
  });
}

function exampleTrials(kind) {
  const isPAS = CONFIG.RATING !== "confidence";
  const afterSlow = isPAS
    ? `<p class="big">In that slow example you probably saw the line clearly.</p>
       <p class="big">That is what <span class="key">4</span> <b>Clear</b> means. Use 4 only when the line looked as clear as that.</p>`
    : `<p class="big">In that slow example you were probably sure of your answer.</p>
       <p class="big">That is what <span class="key">4</span> <b>Certain</b> means.</p>`;
  const afterFast = isPAS
    ? `<p class="big">That was a real-speed trial with the shortest gap. It is meant to be very hard.</p>
       <table class="pas"><tr><td><span class="key">1</span></td><td>you saw <b>nothing</b> at the arrow</td></tr>
       <tr><td><span class="key">2</span></td><td>you saw <b>something</b>, but could not tell what</td></tr>
       <tr><td><span class="key">3</span></td><td>you think you saw the line, but are not completely sure</td></tr>
       <tr><td><span class="key">4</span></td><td>it looked as clear as in the slow example</td></tr></table>
       <p>Most real trials will be somewhere in between. Please use all four numbers.</p>`
    : `<p class="big">That was a real-speed trial with the shortest gap. It is meant to be very hard.</p>
       <p>If you were guessing, press <span class="key">1</span>. Keep <span class="key">4</span> for trials where you are as sure as in the slow example.
       Please use all four numbers.</p>`;
  return [
    textScreen(`<p class="big">Slow example</p><p>This is what one trial looks like, slowed down. Answer as usual.</p><p>Press SPACE to watch.</p>`),
    exampleTrial(kind, { slow: true, present: 1, soa: 1000, trailing: 800, trial_in_block: 1 }),
    textScreen(`${afterSlow}<p>Press SPACE for another slow example.</p>`),
    exampleTrial(kind, { slow: true, present: 0, soa: 1000, trailing: 800, trial_in_block: 2 }),
    textScreen(`<p class="big">Now one example at the <b>real speed</b>.</p><p>Press SPACE to watch.</p>`),
    exampleTrial(kind, { slow: false, present: 1, soa: CONFIG.SOAS[0], trailing: CONFIG.TRAILING_MS[CONFIG.TRAILING_MS.length - 1], trial_in_block: 3 }),
    textScreen(`${afterFast}<p>Press SPACE to continue.</p>`),
  ];
}

// ============================================================ TILT CALIBRATION
// Fixed tilts on the main yes/no task (spaced flankers, SOA 300 ms, no feedback, no rating).
// The chosen tilt is where a logistic fit of hit rate on log(tilt) reaches CAL_TARGET_HIT.
function calibrationTrials() {
  const list = [];
  for (const tilt of CONFIG.CAL_TILTS) for (let r = 0; r < CONFIG.CAL_PRESENT_PER_TILT; r++) list.push({ present: 1, tilt });
  for (let r = 0; r < CONFIG.CAL_ABSENT; r++) list.push({ present: 0, tilt: null });
  return shuffle(list).map((c, i) => maskedTrial(() => baseSpec({
    block: "calibration", run: STATE.calRun, mode: "yesno", mask_type: "pattern", soa_ms: CONFIG.CAL_SOA,
    crowding: "spaced", present: c.present, tilt_deg: c.tilt, ask_pas: false, trial_in_block: i + 1,
  })));
}

function fitLogistic(x, k, n) {
  // Maximum-likelihood logistic regression of k/n on x (Newton-Raphson with step halving).
  // x is centred for stability; returns {a, b} on the original x scale, or null if it fails.
  const N = n.reduce((s, v) => s + v, 0), K = k.reduce((s, v) => s + v, 0);
  if (N === 0 || K === 0 || K === N) return null;
  const xm = x.reduce((s, v, i) => s + v * n[i], 0) / N;
  const xc = x.map((v) => v - xm);
  const ll = (a, b) => xc.reduce((s, v, i) => {
    const eta = a + b * v;
    return s + k[i] * eta - n[i] * (eta > 0 ? eta + Math.log1p(Math.exp(-eta)) : Math.log1p(Math.exp(eta)));
  }, 0);
  let a = Math.log(K / (N - K)), b = 0, cur = ll(a, b);
  for (let it = 0; it < 200; it++) {
    let g0 = 0, g1 = 0, h00 = 1e-9, h01 = 0, h11 = 1e-9;
    for (let i = 0; i < xc.length; i++) {
      const p = 1 / (1 + Math.exp(-(a + b * xc[i])));
      const w = n[i] * p * (1 - p);
      g0 += k[i] - n[i] * p; g1 += (k[i] - n[i] * p) * xc[i];
      h00 += w; h01 += w * xc[i]; h11 += w * xc[i] * xc[i];
    }
    const det = h00 * h11 - h01 * h01;
    if (!isFinite(det) || det <= 0) return null;
    let da = (h11 * g0 - h01 * g1) / det, db = (h00 * g1 - h01 * g0) / det;
    let step = 1, next = ll(a + da, b + db);
    while (!(next >= cur) && step > 1e-6) { step /= 2; next = ll(a + step * da, b + step * db); }
    a += step * da; b += step * db;
    const done = Math.abs(next - cur) < 1e-10;
    cur = next;
    if (!isFinite(a) || !isFinite(b) || Math.abs(b) > 100) return null;
    if (done) break;
  }
  return { a: a - b * xm, b };
}

function computeCalibration() {
  const d = jsPsych.data.get().filter({ trial_type: "masked-trial", block: "calibration" }).values()
    .filter((t) => t.run === STATE.calRun);
  const tilts = CONFIG.CAL_TILTS;
  const k = tilts.map((tl) => d.filter((t) => t.present === 1 && Math.abs(t.tilt_deg - tl) < 1e-6 && t.response === 1).length);
  const n = tilts.map((tl) => d.filter((t) => t.present === 1 && Math.abs(t.tilt_deg - tl) < 1e-6).length);
  const hits = k.map((v, i) => (n[i] ? v / n[i] : NaN));
  const abs = d.filter((t) => t.present === 0);
  const fa = abs.length ? abs.filter((t) => t.response === 1).length / abs.length : NaN;
  const target = CONFIG.CAL_TARGET_HIT;
  let tilt, status;
  if (hits[0] >= target) { tilt = tilts[0]; status = "at_min"; }
  else if (hits[hits.length - 1] < target && Math.max(...hits) < target) { tilt = tilts[tilts.length - 1]; status = "not_reached"; }
  else {
    const fit = fitLogistic(tilts.map(Math.log), k, n);
    const logit = Math.log(target / (1 - target));
    if (fit && fit.b > 0) {
      tilt = Math.exp((logit - fit.a) / fit.b);
      status = "fit";
    } else {
      // fallback: first tested tilt with hit rate >= target
      const i = hits.findIndex((h) => h >= target);
      tilt = tilts[i]; status = "interpolated";
    }
    tilt = Math.min(tilts[tilts.length - 1], Math.max(tilts[0], tilt));
  }
  const highFA = fa > CONFIG.CAL_FA_MAX;
  const cal = { run: STATE.calRun, tilts, hits, n, fa, tilt, status, highFA };
  STATE.cal = cal;
  STATE.tilt = Math.min(CONFIG.CAL_TILTS[CONFIG.CAL_TILTS.length - 1], tilt * CONFIG.TILT_SCALE);
  jsPsych.data.addProperties({
    tilt_calibrated: tilt, tilt_main: STATE.tilt, cal_status: status + (highFA ? "+high_fa" : ""),
    cal_fa: fa, cal_hits: hits.map((h) => h.toFixed(2)).join(";"), cal_runs: STATE.calRun,
  });
  return cal;
}

const calibrationResult = { type: jsPsychCallFunction, func: () => computeCalibration() };

const calibrationCheck = {
  type: jsPsychHtmlKeyboardResponse,
  stimulus: () => {
    const c = STATE.cal;
    const rows = c.tilts.map((t, i) => `<tr><td>${t}°</td><td>${(100 * c.hits[i]).toFixed(0)}%</td><td>${c.n[i]}</td></tr>`).join("");
    const problems = [];
    if (c.status === "not_reached") problems.push(`No tested tilt reached ${(100 * CONFIG.CAL_TARGET_HIT).toFixed(0)}% hits; the largest tilt (${c.tilt}°) will be used.`);
    if (c.status === "at_min") problems.push(`Hits were already ${(100 * c.hits[0]).toFixed(0)}% at the smallest tilt; ${c.tilt}° will be used (the task may be easy).`);
    if (c.highFA) problems.push(`False-alarm rate is ${(100 * c.fa).toFixed(0)}% (limit ${(100 * CONFIG.CAL_FA_MAX).toFixed(0)}%). The participant may be answering "tilted" too readily.`);
    const canRepeat = STATE.calRun < CONFIG.CAL_MAX_RUNS;
    const advice = problems.length
      ? `<div class="warnbox"><ul>${problems.map((p) => `<li>${p}</li>`).join("")}</ul>
         ${canRepeat ? "<p>Re-explain the task, then press <b>R</b> to repeat the calibration, or SPACE to continue.</p>"
                     : "<p>Calibration has already been repeated. Press SPACE to continue; this is recorded in the data.</p>"}</div>`
      : "<p>Calibration looks fine. Press SPACE to continue.</p>";
    return `<div class="msg"><h3>Calibration result (experimenter)</h3>
      <table class="cal"><tr><th>Tilt</th><th>Hits</th><th>n</th></tr>${rows}</table>
      <p>False alarms: <b>${(100 * c.fa).toFixed(0)}%</b> &nbsp;|&nbsp; chosen tilt: <b>${STATE.tilt.toFixed(2)}°</b> (${c.status})</p>
      <p>Write the tilt down — Session 2 needs it.</p>${advice}</div>`;
  },
  choices: () => (TEST ? "NO_KEYS" : (STATE.calRun < CONFIG.CAL_MAX_RUNS ? [" ", "r"] : [" "])),
  trial_duration: TEST ? 20 : null,
  on_finish: (d) => { STATE.calRepeat = d.response === "r"; },
};

// build the loop with fresh trial lists on every repeat
function calibrationBlock() {
  return {
    timeline: [
      { type: jsPsychCallFunction, func: () => { STATE.calRun += 1; } },
      textScreen(`<p class="big">Next part: the same task, a bit more of it.</p>
        <p>There is no feedback and no rating in this part — just answer <b>tilted</b> or <b>not tilted</b>.</p>
        <p>It takes about 6 minutes. Press SPACE to start.</p>`),
      ...calibrationTrials(),
      calibrationResult,
      calibrationCheck,
    ],
    loop_function: () => STATE.calRepeat && STATE.calRun < CONFIG.CAL_MAX_RUNS,
  };
}

// ============================================================ TRIAL LISTS
function blockATrials(reps) {
  const list = [];
  for (const soa of CONFIG.SOAS) for (const crowding of ["crowded", "spaced"]) for (const present of [1, 0])
    for (let r = 0; r < reps; r++) list.push({ soa, crowding, present });
  return shuffle(list);
}
function blockBTrials(reps) {
  const list = [];
  for (const tr of CONFIG.TRAILING_MS) for (const crowding of ["crowded", "spaced"]) for (const present of [1, 0])
    for (let r = 0; r < reps; r++) list.push({ trailing: tr, crowding, present });
  return shuffle(list);
}

function runA(conds, label, run, feedback, tilt) {
  return conds.map((c, i) => maskedTrial(() => baseSpec({
    block: label, mode: "yesno", mask_type: "pattern", soa_ms: c.soa, crowding: c.crowding,
    present: c.present, feedback, run, trial_in_block: i + 1, tilt_deg: tilt === undefined ? STATE.tilt : tilt,
  })));
}
function runB(conds, label, run, feedback, tilt) {
  return conds.map((c, i) => maskedTrial(() => baseSpec({
    block: label, mode: "yesno", mask_type: "dots", trailing_ms: c.trailing, crowding: c.crowding,
    present: c.present, feedback, run, trial_in_block: i + 1, tilt_deg: tilt === undefined ? STATE.tilt : tilt,
  })));
}

function practiceA(n) {
  const conds = [];
  for (let i = 0; i < n; i++) conds.push({
    soa: [300, 200, 150][i % 3], crowding: i % 2 ? "crowded" : "spaced", present: i % 4 < 2 ? 1 : 0,
  });
  return runA(shuffle(conds), "practiceA", 0, true, CONFIG.PRACTICE_TILT);
}
function practiceB(n) {
  const conds = [];
  for (let i = 0; i < n; i++) conds.push({
    trailing: [0, 316.7][i % 2], crowding: (i >> 1) % 2 ? "crowded" : "spaced", present: i % 4 < 2 ? 1 : 0,
  });
  return runB(shuffle(conds), "practiceB", 0, true);
}

function breakScreen(done, total) {
  return {
    timeline: [
      {
        type: jsPsychHtmlKeyboardResponse,
        stimulus: `<div class="msg"><p>Part ${done} of ${total} done. Take a short break (a few minutes at most).</p>
          <p>Keep your head on the chin-rest when you continue. Press SPACE when ready.</p></div>`,
        choices: TEST ? "NO_KEYS" : [" "], trial_duration: TEST ? 20 : null,
        on_start: () => { saveData(false); STATE.breakStart = performance.now(); },
        on_finish: (d) => {
          STATE.lastBreakMin = (performance.now() - STATE.breakStart) / 60000;
          d.break_min = STATE.lastBreakMin;
          d.block = "break";
          if (STATE.lastBreakMin > CONFIG.MAX_BREAK_MIN) {
            STATE.longBreaks += 1;
            jsPsych.data.addProperties({ long_breaks: STATE.longBreaks });
          }
          if (CONFIG.ABORT_BREAK_MIN > 0 && STATE.lastBreakMin > CONFIG.ABORT_BREAK_MIN) STATE.aborted = true;
        },
      },
      {
        timeline: [{
          type: jsPsychHtmlKeyboardResponse,
          stimulus: () => STATE.aborted
            ? `<div class="msg"><h3>Session stopped (experimenter)</h3>
               <p>This break lasted ${STATE.lastBreakMin.toFixed(0)} minutes. The protocol is one sitting, so the session ends here.</p>
               <p>The data collected so far will download now and are marked as an interrupted session.</p></div>`
            : `<div class="msg"><h3>Long break (experimenter)</h3>
               <p>This break lasted ${STATE.lastBreakMin.toFixed(0)} minutes (protocol: under ${CONFIG.MAX_BREAK_MIN}).
               This is recorded in the data. Please keep breaks short.</p><p>Press SPACE to continue.</p></div>`,
          choices: () => (STATE.aborted ? "NO_KEYS" : [" "]),
          on_start: () => { if (STATE.aborted) jsPsych.data.addProperties({ session_aborted: true }); },
          on_load: () => {
            // abortExperiment ends this trial itself; the data are then saved by on_finish of initJsPsych
            if (STATE.aborted) setTimeout(() => jsPsych.abortExperiment(
              "<div class='msg'><p>Session stopped after a long break. The data file has been downloaded.</p></div>"), 4000);
          },
        }],
        conditional_function: () => STATE.lastBreakMin > CONFIG.MAX_BREAK_MIN,
      },
    ],
  };
}

function chunk(arr, n) {
  const size = Math.ceil(arr.length / n), out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ============================================================ TIMELINES
const practiceIntro = () => textScreen(`<p class="big">Now some practice trials at normal speed, with feedback.</p><p>Press SPACE to start.</p>`);
const mainIntro = () => textScreen(`<p class="big">The main part starts now.</p>
  <p>There is no feedback from here on. Answer, then rate, as in the practice.</p>
  <p>There will be short breaks. Press SPACE to start.</p>`);

function session1() {
  const tl = [instructions("A"), ...exampleTrials("A"), practiceIntro(), ...practiceA(CONFIG.PRACTICE_A),
    calibrationBlock(), mainIntro()];
  const runs = chunk(blockATrials(CONFIG.REPS_A), CONFIG.RUNS_A);
  runs.forEach((r, i) => {
    tl.push(...runA(r, "A", i + 1, false));
    if (i < runs.length - 1) tl.push(breakScreen(i + 1, runs.length));
  });
  return tl;
}

function session2() {
  const tl = [instructions("B"), ...exampleTrials("B"), practiceIntro(), ...practiceB(CONFIG.PRACTICE_B), mainIntro()];
  const runs = chunk(blockBTrials(CONFIG.REPS_B), CONFIG.RUNS_B);
  runs.forEach((r, i) => {
    tl.push(...runB(r, "B", i + 1, false));
    if (i < runs.length - 1) tl.push(breakScreen(i + 1, runs.length));
  });
  return tl;
}

const endScreen = {
  type: jsPsychHtmlKeyboardResponse,
  stimulus: () => `<div class="msg"><h3>Thank you — this session is complete.</h3>
    <p>The data file (${fileName()}) is downloading now.</p>
    <p>Experimenter: confirm the file is in the Downloads folder before closing this window.</p></div>`,
  choices: "NO_KEYS",
  trial_duration: TEST ? 20 : 4000,
};

// ============================================================ RUN
function startExperiment() {
  const timeline = [setupForm, refreshCheck];
  if (!TEST) timeline.push(fullscreenOn);
  timeline.push(displayInfo);
  timeline.push({ timeline: session1(), conditional_function: () => STATE.session === 1 });
  timeline.push({ timeline: session2(), conditional_function: () => STATE.session === 2 });
  timeline.push(endScreen);
  jsPsych.run(timeline);
}

// ============================================================ PREVIEW MODE
function preview() {
  document.body.style.background = CONFIG.BG;
  const ppd = computePPD(CONFIG.DEFAULT_SCREEN_CM, CONFIG.DEFAULT_DIST_CM);
  const phase = PARAMS.get("phase") || "target";
  const spec = {
    cfg: CONFIG, ppd, cue_pos: parseInt(PARAMS.get("pos") || "0", 10),
    crowding: PARAMS.get("crowding") || "crowded", present: 1, tilt_dir: 1,
    tilt_deg: parseFloat(PARAMS.get("tilt") || "12"), mask_type: PARAMS.get("mask") || "pattern",
  };
  const c = document.createElement("canvas");
  c.width = window.innerWidth; c.height = window.innerHeight;
  document.body.appendChild(c);
  jsPsychMaskedTrial.renderStatic(c, spec, phase);
}

if (PARAMS.get("preview") === "1") preview(); else startExperiment();
