/*
 * Cross-talk and recognition errors in visual search
 * PSYC643 project (Parvathi Vijayan; supervisor Dr Rakesh Sengupta), Krea University
 *
 * Session 1: tilt titration -> practice -> Block A (backward masking, 480 trials)
 * Session 2: practice -> Block B (common-onset four-dot masking, 256 trials)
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
  // timing (ms; converted to whole frames at the measured refresh rate)
  FIX_MS: 500, CUE_MS: 300, BLANK_MS: 400, TARGET_MS: 33.3, MASK_MS: 200, ITI_MS: 500,
  SOAS: [50, 100, 150, 200, 300],
  TRAILING_MS: [0, 83.3, 166.7, 316.7],
  // trial counts
  REPS_A: 24, RUNS_A: 8,            // 5 SOA x 2 crowding x 2 present x 24 = 480
  REPS_B: 16, RUNS_B: 4,            // 4 trailing x 2 crowding x 2 present x 16 = 256
  PRACTICE_A: 20, PRACTICE_B: 16,
  // tilt titration (2AFC left/right, weighted up-down, Kaernbach 1991)
  TITRATION_TRIALS: 60, TITRATION_TARGET: 0.85, TITRATION_SOA: 300,
  TILT_START: 12, TILT_MIN: 0.5, TILT_MAX: 30, STEP_DOWN_LOG: 0.04,
  TILT_SCALE: 1.0,                  // main-task tilt = titrated tilt x this (adjust after piloting)
  // display
  BG: "#808080", FG: "#1a1a1a",
  DEFAULT_SCREEN_CM: 53.0, DEFAULT_DIST_CM: 57,
};

const PARAMS = new URLSearchParams(window.location.search);
const TEST = PARAMS.get("test") === "1";
if (TEST) Object.assign(CONFIG, { REPS_A: 1, RUNS_A: 2, REPS_B: 1, RUNS_B: 1, PRACTICE_A: 4, PRACTICE_B: 4, TITRATION_TRIALS: 12 });

// ============================================================ STATE
const STATE = {
  pid: null, session: 1, ppd: null, frameMs: null, refreshHz: null,
  tilt: null, keys: null,
  stair: { logT: Math.log10(CONFIG.TILT_START), lastDir: 0, reversals: [], history: [] },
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
        <select name="session"><option value="1">1 — titration + Block A</option><option value="2">2 — Block B</option></select></label>
      <label>Visible screen width (cm) <input name="screen_cm" type="number" step="0.1" required value="${CONFIG.DEFAULT_SCREEN_CM}"></label>
      <label>Viewing distance (cm) <input name="dist_cm" type="number" step="0.1" required value="${CONFIG.DEFAULT_DIST_CM}"></label>
      <label>Tilt from Session 1 (deg; leave blank in Session 1) <input name="tilt" type="number" step="0.01"></label>
    </div>`,
  button_label: "Continue",
  on_finish: (d) => {
    const r = d.response;
    STATE.pid = parseInt(r.pid, 10);
    STATE.session = parseInt(r.session, 10);
    STATE.ppd = computePPD(parseFloat(r.screen_cm), parseFloat(r.dist_cm));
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
    });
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

const displayInfo = {
  type: jsPsychHtmlKeyboardResponse,
  stimulus: () => {
    const needPx = (CONFIG.ECC + CONFIG.FLANK_SP.spaced + CONFIG.LINE_LEN) * STATE.ppd;
    const fits = needPx < Math.min(window.innerWidth, window.innerHeight) / 2;
    const hz = STATE.refreshHz.toFixed(1);
    const warnHz = Math.abs(STATE.refreshHz - 60) > 2 && Math.abs(STATE.refreshHz - 120) > 3
      ? `<p class="warn">Refresh rate is not 60 or 120 Hz. Check the display settings before continuing.</p>` : "";
    const warnFit = fits ? "" : `<p class="warn">The spaced flanker (${(CONFIG.ECC + CONFIG.FLANK_SP.spaced).toFixed(1)}°) does not fit on screen. Check width and distance, or use a larger display.</p>`;
    return `<div class="msg"><h3>Display check (experimenter)</h3>
      <p>Refresh: <b>${hz} Hz</b> (1 frame = ${STATE.frameMs.toFixed(2)} ms) &nbsp;|&nbsp; ${STATE.ppd.toFixed(1)} px/deg</p>
      <p>Target = ${frames(CONFIG.TARGET_MS)} frames; SOAs = ${CONFIG.SOAS.map(frames).join(", ")} frames;
      trailing = ${CONFIG.TRAILING_MS.map(frames).join(", ")} frames</p>
      ${warnHz}${warnFit}<p>Browser zoom must be 100%. Press SPACE to continue.</p></div>`;
  },
  choices: TEST ? "NO_KEYS" : [" "],
  trial_duration: TEST ? 20 : null,
};

const fullscreenOn = { type: jsPsychFullscreen, fullscreen_mode: true };

// ============================================================ INSTRUCTIONS
function instructions(kind) {
  const k = () => STATE.keys;
  const common = `
    <p>Keep your eyes on the central dot throughout every trial.</p>
    <p>An arrow will point to one of six lines around the dot. Do not move your eyes to it;
    just pay attention to that location. The lines will flash very briefly and then be covered.</p>`;
  if (kind === "titration") {
    return {
      type: jsPsychHtmlKeyboardResponse,
      stimulus: () => `<div class="msg"><h3>Part 1</h3>${common}
        <p>The line the arrow points to will always be tilted. Report <b>which way</b> it was tilted:</p>
        <p><b>${k().left.toUpperCase()}</b> = tilted left &nbsp;&nbsp; <b>${k().right.toUpperCase()}</b> = tilted right</p>
        <p>The tilt will get harder to see. If unsure, make your best guess.</p>
        <p>Press SPACE to start.</p></div>`,
      choices: TEST ? "NO_KEYS" : [" "], trial_duration: TEST ? 20 : null,
    };
  }
  return {
    type: jsPsychHtmlKeyboardResponse,
    stimulus: () => `<div class="msg"><h3>${kind === "A" ? "Main task" : "Session 2 task"}</h3>${common}
      <p>On some trials the line the arrow points to is tilted; on others it is upright. Report whether it was tilted:</p>
      <p><b>${k().yes.toUpperCase()}</b> = tilted &nbsp;&nbsp; <b>${k().no.toUpperCase()}</b> = not tilted</p>
      <p>Then rate how clearly you saw that line, using keys 1–4:<br>
      1 = No experience &nbsp; 2 = Brief glimpse &nbsp; 3 = Almost clear experience &nbsp; 4 = Clear experience</p>
      <p>You will first do a few practice trials with feedback.</p>
      <p>Press SPACE to start.</p></div>`,
    choices: TEST ? "NO_KEYS" : [" "], trial_duration: TEST ? 20 : null,
  };
}

// ============================================================ TITRATION
function titrationTrial(i) {
  return {
    ...maskedTrial(() => baseSpec({
      block: "titration", mode: "direction", mask_type: "pattern",
      soa_ms: CONFIG.TITRATION_SOA, crowding: "spaced", present: 1,
      tilt_deg: Math.pow(10, STATE.stair.logT), ask_pas: false, trial_in_block: i + 1,
    })),
    on_finish: (d) => {
      const s = STATE.stair;
      const before = s.logT;
      const dir = d.correct ? -1 : 1;
      const up = CONFIG.STEP_DOWN_LOG * CONFIG.TITRATION_TARGET / (1 - CONFIG.TITRATION_TARGET);
      s.logT += d.correct ? -CONFIG.STEP_DOWN_LOG : up;
      s.logT = Math.min(Math.log10(CONFIG.TILT_MAX), Math.max(Math.log10(CONFIG.TILT_MIN), s.logT));
      if (s.lastDir !== 0 && dir !== s.lastDir) s.reversals.push(before);
      s.lastDir = dir;
      s.history.push(before);
    },
  };
}

const titrationResult = {
  type: jsPsychCallFunction,
  func: () => {
    const s = STATE.stair;
    let est;
    if (s.reversals.length >= 6) {
      const last = s.reversals.slice(-6);
      est = last.reduce((a, b) => a + b, 0) / last.length;
    } else {
      const last = s.history.slice(-20);
      est = last.reduce((a, b) => a + b, 0) / last.length;
    }
    const titrated = Math.pow(10, est);
    STATE.tilt = Math.min(CONFIG.TILT_MAX, titrated * CONFIG.TILT_SCALE);
    jsPsych.data.addProperties({ tilt_titrated: titrated, tilt_main: STATE.tilt, n_reversals: s.reversals.length });
    return { tilt_titrated: titrated, tilt_main: STATE.tilt, n_reversals: s.reversals.length };
  },
};

const tiltNote = {
  type: jsPsychHtmlKeyboardResponse,
  stimulus: () => `<div class="msg"><h3>Experimenter note</h3>
    <p>Tilt for this participant: <b>${STATE.tilt.toFixed(2)}°</b> (${STATE.stair.reversals.length} reversals).
    Write it down — Session 2 needs it.</p><p>Press SPACE to continue.</p></div>`,
  choices: TEST ? "NO_KEYS" : [" "], trial_duration: TEST ? 20 : null,
};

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

function runA(conds, label, run, feedback) {
  return conds.map((c, i) => maskedTrial(() => baseSpec({
    block: label, mode: "yesno", mask_type: "pattern", soa_ms: c.soa, crowding: c.crowding,
    present: c.present, feedback, run, trial_in_block: i + 1,
  })));
}
function runB(conds, label, run, feedback) {
  return conds.map((c, i) => maskedTrial(() => baseSpec({
    block: label, mode: "yesno", mask_type: "dots", trailing_ms: c.trailing, crowding: c.crowding,
    present: c.present, feedback, run, trial_in_block: i + 1,
  })));
}

function practiceA(n) {
  const conds = [];
  for (let i = 0; i < n; i++) conds.push({
    soa: [300, 200, 150][i % 3], crowding: i % 2 ? "crowded" : "spaced", present: i % 4 < 2 ? 1 : 0,
  });
  return runA(shuffle(conds), "practiceA", 0, true);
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
    type: jsPsychHtmlKeyboardResponse,
    stimulus: `<div class="msg"><p>Part ${done} of ${total} done. Take a short break.</p>
      <p>Keep your head on the chin-rest when you continue. Press SPACE when ready.</p></div>`,
    choices: TEST ? "NO_KEYS" : [" "], trial_duration: TEST ? 20 : null,
    on_start: () => saveData(false),
  };
}

function chunk(arr, n) {
  const size = Math.ceil(arr.length / n), out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ============================================================ TIMELINES
function session1() {
  const tl = [instructions("titration")];
  for (let i = 0; i < CONFIG.TITRATION_TRIALS; i++) tl.push(titrationTrial(i));
  tl.push(titrationResult, tiltNote, instructions("A"), ...practiceA(CONFIG.PRACTICE_A),
    textScreen("<p>Practice is over. From now on there is no feedback.</p><p>Press SPACE to start.</p>"));
  const runs = chunk(blockATrials(CONFIG.REPS_A), CONFIG.RUNS_A);
  runs.forEach((r, i) => {
    tl.push(...runA(r, "A", i + 1, false));
    if (i < runs.length - 1) tl.push(breakScreen(i + 1, runs.length));
  });
  return tl;
}

function session2() {
  const tl = [];
  // Session 2 without a recorded tilt: run the titration first (logged as such).
  tl.push({
    timeline: [instructions("titration"), ...Array.from({ length: CONFIG.TITRATION_TRIALS }, (_, i) => titrationTrial(i)),
      titrationResult, tiltNote],
    conditional_function: () => STATE.tilt === null,
  });
  tl.push(instructions("B"), ...practiceB(CONFIG.PRACTICE_B),
    textScreen("<p>Practice is over. From now on there is no feedback.</p><p>Press SPACE to start.</p>"));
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
