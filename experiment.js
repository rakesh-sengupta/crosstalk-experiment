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

  if (kind === "titration") {
    pages.push(page("Step 3 — The lines flash",
      `<div class="pair"><div>${illus("target", { tilt_dir: -1, hint: true })}<p><b>Tilted left</b></p></div>
       <div>${illus("target", { tilt_dir: 1, hint: true })}<p><b>Tilted right</b></p></div></div>
       <p class="big">Only the circled line matters. It is always tilted, either left or right.</p>
       <p>Ignore the other lines, including the two lines right next to it. (There is no circle in the real task.)</p>
       <p>Here the tilt is large so you can see it. In the task it will get smaller and harder.</p>`));
  } else {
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

  if (kind === "titration") {
    pages.push(page("Step 5 — Answer: which way?",
      `<p class="big">Was the line at the arrow tilted left or right?</p>
       <div class="keys"><div>${key(k.left)}<p>tilted <b>left</b></p></div><div>${key(k.right)}<p>tilted <b>right</b></p></div></div>
       <p>Keep your fingers on these two keys. There is no time limit, but go with your first impression.</p>`));
  } else {
    pages.push(page("Step 5 — Answer: tilted or not?",
      `<p class="big">Was the line at the arrow tilted?</p>
       <div class="keys"><div>${key(k.yes)}<p><b>tilted</b></p></div><div>${key(k.no)}<p><b>not tilted</b></p></div></div>
       <p>Keep your fingers on these two keys. There is no time limit, but go with your first impression.</p>`));
    pages.push(page("Step 6 — How clearly did you see it?",
      `<p class="big">Then press 1, 2, 3 or 4:</p>
       <table class="pas">
         <tr><td>${key("1")}</td><td><b>No experience</b> — I did not see the line at all</td></tr>
         <tr><td>${key("2")}</td><td><b>Brief glimpse</b> — I saw something, but could not tell what</td></tr>
         <tr><td>${key("3")}</td><td><b>Almost clear</b> — I think I saw it, but I am not completely sure</td></tr>
         <tr><td>${key("4")}</td><td><b>Clear</b> — I saw the line clearly</td></tr>
       </table>
       <p>There are no right or wrong answers here. Just say how it looked to you.</p>`));
  }

  const nextStep = kind === "titration"
    ? "First you will see two <b>slow</b> examples. Then the real trials start. They will become harder as you go — that is expected."
    : "First you will see two <b>slow</b> examples. Then a few practice trials, with feedback (Correct / Incorrect).";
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

// Slow example trials: same display, but each step lasts long enough to see.
function demoTrials(kind) {
  const intro = textScreen(`<p class="big">Slow example</p>
    <p>This is what one trial looks like, slowed down. You can answer as usual.</p>
    <p>Press SPACE to watch.</p>`);
  const mk = (present, n) => ({
    ...maskedTrial(() => {
      const isB = kind === "B";
      const s = baseSpec({
        block: "demo", mode: kind === "titration" ? "direction" : "yesno",
        mask_type: isB ? "dots" : "pattern", soa_ms: isB ? null : 1000, trailing_ms: isB ? 800 : null,
        crowding: "spaced", present, tilt_deg: 20, ask_pas: kind !== "titration", feedback: true, trial_in_block: n,
      });
      s.frames.target = frames(600);
      if (!isB) { s.frames.isi = frames(300); s.frames.mask = frames(800); }
      return s;
    }),
  });
  if (kind === "titration") return [intro, mk(1, 1), mk(1, 2)];
  return [intro, mk(1, 1), mk(0, 2)];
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
  const tl = [instructions("titration"), ...demoTrials("titration"), textScreen("<p class=\"big\">Now the real trials begin.</p><p>The tilt will get smaller and harder to see. That is expected, so just make your best guess.</p><p>Press SPACE to start.</p>")];
  for (let i = 0; i < CONFIG.TITRATION_TRIALS; i++) tl.push(titrationTrial(i));
  tl.push(titrationResult, tiltNote, instructions("A"), ...demoTrials("A"),
    textScreen("<p class=\"big\">Now some practice trials at normal speed, with feedback.</p><p>Press SPACE to start.</p>"),
    ...practiceA(CONFIG.PRACTICE_A),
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
    timeline: [instructions("titration"), ...demoTrials("titration"), textScreen("<p class=\"big\">Now the real trials begin.</p><p>The tilt will get smaller and harder to see. That is expected, so just make your best guess.</p><p>Press SPACE to start.</p>"), ...Array.from({ length: CONFIG.TITRATION_TRIALS }, (_, i) => titrationTrial(i)),
      titrationResult, tiltNote],
    conditional_function: () => STATE.tilt === null,
  });
  tl.push(instructions("B"), ...demoTrials("B"),
    textScreen("<p class=\"big\">Now some practice trials at normal speed, with feedback.</p><p>Press SPACE to start.</p>"),
    ...practiceB(CONFIG.PRACTICE_B),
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
