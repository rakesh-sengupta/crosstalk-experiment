/*
 * jsPsych 8 plugin: masked-trial
 * Cued, masked tilt-detection trial for the cross-talk / recognition-error study.
 *
 * Every display phase is counted in screen refreshes (requestAnimationFrame),
 * not in setTimeout milliseconds. The timestamp of each phase onset is logged
 * so that actual target duration and SOA can be checked trial by trial.
 *
 * Trial kinds (spec.block):
 *   "A" / "practiceA"  backward masking: target (fixed frames) -> blank ISI -> structure mask
 *   "B" / "practiceB"  common-onset four-dot masking: target + dots -> dots alone (trailing)
 *   "titration"        same display as Block A, but a 2AFC tilt-direction judgement
 */
var jsPsychMaskedTrial = (function (jspsych) {
  "use strict";

  const info = {
    name: "masked-trial",
    version: "1.0.0",
    parameters: {
      /** Object (or function returning an object) describing the trial. See experiment.js. */
      spec: { type: jspsych.ParameterType.OBJECT, default: undefined },
    },
    data: {},
  };

  // ---------------------------------------------------------------- drawing
  const DEG = Math.PI / 180;

  function itemXY(env, angleDeg, eccDeg) {
    return {
      x: env.cx + Math.cos(angleDeg * DEG) * eccDeg * env.ppd,
      y: env.cy - Math.sin(angleDeg * DEG) * eccDeg * env.ppd,
    };
  }

  // orientation in degrees from vertical; positive = clockwise (top tilted right)
  function line(ctx, env, x, y, oriDeg, lenDeg, wDeg) {
    const L = lenDeg * env.ppd;
    const dx = Math.sin(oriDeg * DEG) * L / 2;
    const dy = -Math.cos(oriDeg * DEG) * L / 2;
    ctx.lineWidth = Math.max(1, Math.round(wDeg * env.ppd));
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }

  function clear(ctx, env) {
    ctx.fillStyle = env.bg;
    ctx.fillRect(0, 0, env.w, env.h);
    ctx.fillStyle = env.fg;
    ctx.strokeStyle = env.fg;
  }

  function fixation(ctx, env, cfg) {
    ctx.beginPath();
    ctx.arc(env.cx, env.cy, Math.max(2, (cfg.FIX_R || 0.08) * env.ppd), 0, 2 * Math.PI);
    ctx.fill();
  }

  function cueArrow(ctx, env, angleDeg, cfg) {
    const a = angleDeg * DEG;
    const len = cfg.ARROW_LEN || 0.9;
    const r0 = 0.2 * env.ppd, r1 = len * env.ppd, head = 0.28 * len * env.ppd;
    const ux = Math.cos(a), uy = -Math.sin(a);
    const tipX = env.cx + ux * r1, tipY = env.cy + uy * r1;
    ctx.lineWidth = Math.max(2, Math.round(0.08 * env.ppd));
    ctx.beginPath();
    ctx.moveTo(env.cx + ux * r0, env.cy + uy * r0);
    ctx.lineTo(tipX, tipY);
    for (const s of [1, -1]) {
      const ha = a + Math.PI - s * 0.5;
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX + Math.cos(ha) * head, tipY - Math.sin(ha) * head);
    }
    ctx.stroke();
  }

  // locations (in deg polar) of all items and of the two flankers
  function layout(spec, cfg) {
    const items = [];
    for (let k = 0; k < cfg.N_ITEMS; k++) items.push({ angle: k * (360 / cfg.N_ITEMS), ecc: cfg.ECC });
    const cueAngle = items[spec.cue_pos].angle;
    const sp = cfg.FLANK_SP[spec.crowding];
    const flankers = [
      { angle: cueAngle, ecc: cfg.ECC - sp },
      { angle: cueAngle, ecc: cfg.ECC + sp },
    ];
    return { items, flankers, cueAngle };
  }

  function drawArray(ctx, env, spec, cfg, lay) {
    lay.items.forEach((it, k) => {
      const p = itemXY(env, it.angle, it.ecc);
      let ori = 0;
      if (k === spec.cue_pos && spec.present) ori = spec.tilt_dir * spec.tilt_deg;
      line(ctx, env, p.x, p.y, ori, cfg.LINE_LEN, cfg.LINE_W);
    });
    lay.flankers.forEach((f) => {
      const p = itemXY(env, f.angle, f.ecc);
      line(ctx, env, p.x, p.y, 0, cfg.LINE_LEN, cfg.LINE_W);
    });
  }

  function drawMask(ctx, env, cfg, lay, maskOris) {
    const locs = lay.items.concat(lay.flankers);
    locs.forEach((loc, i) => {
      const p = itemXY(env, loc.angle, loc.ecc);
      maskOris[i].forEach((o) => line(ctx, env, p.x, p.y, o, cfg.LINE_LEN, cfg.LINE_W));
    });
  }

  function drawDots(ctx, env, cfg, lay, cuePos) {
    const c = itemXY(env, lay.items[cuePos].angle, cfg.ECC);
    const h = (cfg.DOT_SQUARE / 2) * env.ppd;
    const r = Math.max(1.5, (cfg.DOT_DIAM / 2) * env.ppd);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(c.x + sx * h, c.y + sy * h, r, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  function textScreen(ctx, env, lines) {
    clear(ctx, env);
    ctx.font = `${Math.round(Math.max(18, 0.55 * env.ppd))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lh = Math.max(26, 0.85 * env.ppd);
    const y0 = env.cy - ((lines.length - 1) * lh) / 2;
    lines.forEach((t, i) => ctx.fillText(t, env.cx, y0 + i * lh));
  }

  function renderPhase(ctx, env, spec, cfg, lay, maskOris, phase) {
    clear(ctx, env);
    if (phase !== "post") fixation(ctx, env, cfg);
    if (phase === "cue") cueArrow(ctx, env, lay.cueAngle, cfg);
    if (spec.hint) {   // instruction pictures only: dashed circle around the line that matters
      const c = itemXY(env, lay.cueAngle, cfg.ECC);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.75 * cfg.LINE_LEN * env.ppd, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
    if (phase === "target") {
      drawArray(ctx, env, spec, cfg, lay);
      if (spec.mask_type === "dots") drawDots(ctx, env, cfg, lay, spec.cue_pos);
    }
    if (phase === "mask") drawMask(ctx, env, cfg, lay, maskOris);
    if (phase === "trailing") drawDots(ctx, env, cfg, lay, spec.cue_pos);
  }

  // Mask segment orientations (deg from vertical, 0-180). If excludeDeg > 0, orientations within
  // +/- excludeDeg of vertical are never used, so mask segments cannot look like a slightly tilted line.
  function randomMaskOris(nLocs, nSeg, excludeDeg) {
    const ex = Math.max(0, Math.min(80, excludeDeg || 0));
    const out = [];
    for (let i = 0; i < nLocs; i++) {
      const o = [];
      for (let j = 0; j < nSeg; j++) o.push(ex + Math.random() * (180 - 2 * ex));
      out.push(o);
    }
    return out;
  }

  // ---------------------------------------------------------------- plugin
  class MaskedTrialPlugin {
    constructor(jsPsych) {
      this.jsPsych = jsPsych;
    }

    trial(display_element, trial) {
      const spec = trial.spec;
      const cfg = spec.cfg;
      const dpr = window.devicePixelRatio || 1;
      const W = window.innerWidth, H = window.innerHeight;

      display_element.innerHTML = "";
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      canvas.style.position = "fixed";
      canvas.style.left = "0";
      canvas.style.top = "0";
      canvas.style.cursor = "none";
      display_element.appendChild(canvas);
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);

      const env = { ppd: spec.ppd, w: W, h: H, cx: W / 2, cy: H / 2, bg: cfg.BG, fg: cfg.FG };
      const lay = layout(spec, cfg);
      const maskOris = randomMaskOris(lay.items.length + lay.flankers.length, cfg.MASK_SEGMENTS, cfg.MASK_EXCLUDE_VERTICAL_DEG);

      // frame schedule
      const f = spec.frames;
      const phases = [
        { name: "fix", n: f.fix },
        { name: "cue", n: f.cue },
        { name: "blank", n: f.blank },
        { name: "target", n: f.target },
      ];
      if (spec.mask_type === "pattern") {
        phases.push({ name: "isi", n: f.isi });
        phases.push({ name: "mask", n: f.mask });
      } else {
        phases.push({ name: "trailing", n: f.trailing });
      }
      phases.push({ name: "post", n: 1 });
      const schedule = phases.filter((p) => p.n > 0);

      const onsets = {};
      const onsetFrame = {};
      const frameTimes = [];
      let idx = 0, inPhase = 0;

      const step = (ts) => {
        frameTimes.push(ts);
        const ph = schedule[idx];
        if (inPhase === 0) {
          renderPhase(ctx, env, spec, cfg, lay, maskOris, ph.name);
          onsets[ph.name] = ts;
          onsetFrame[ph.name] = frameTimes.length - 1;
        }
        inPhase++;
        if (inPhase >= ph.n) {
          idx++;
          inPhase = 0;
          if (idx >= schedule.length) {
            afterDisplay();
            return;
          }
        }
        requestAnimationFrame(step);
      };

      // ---------------- responses
      const data = {
        block: spec.block,
        run: spec.run,
        trial_in_block: spec.trial_in_block,
        task: spec.mode,
        soa_nominal_ms: spec.soa_ms,
        trailing_nominal_ms: spec.trailing_ms,
        crowding: spec.crowding,
        present: spec.present,
        tilt_deg: spec.tilt_deg,
        tilt_dir: spec.tilt_dir,
        cue_pos: spec.cue_pos,
        mask_type: spec.mask_type,
        frames_target: f.target,
        frames_isi: f.isi,
        frames_mask: f.mask,
        frames_trailing: f.trailing,
        refresh_ms: spec.frame_ms,
        ppd: spec.ppd,
        mask_exclude_vertical_deg: cfg.MASK_EXCLUDE_VERTICAL_DEG || 0,
        rating_scale: spec.rating_scale || "pas",
      };

      const afterDisplay = () => {
        // measured timing
        const tT = onsets.target;
        const nextAfterTarget = spec.mask_type === "pattern"
          ? (onsets.isi !== undefined ? onsets.isi : onsets.mask)
          : (onsets.trailing !== undefined ? onsets.trailing : onsets.post);
        data.target_ms_measured = nextAfterTarget - tT;
        if (spec.mask_type === "pattern") {
          data.soa_ms_measured = onsets.mask - tT;
          data.mask_ms_measured = onsets.post - onsets.mask;
        } else {
          data.trailing_ms_measured = onsets.trailing !== undefined ? onsets.post - onsets.trailing : 0;
        }
        // dropped-frame check: any inter-frame interval > 1.5 nominal frames
        let maxGap = 0;
        for (let i = 1; i < frameTimes.length; i++) maxGap = Math.max(maxGap, frameTimes[i] - frameTimes[i - 1]);
        data.max_frame_interval_ms = maxGap;
        data.dropped_frame = maxGap > 1.5 * spec.frame_ms;          // anywhere in the trial
        // critical window: from target onset to the end of the display
        let maxCrit = 0;
        for (let i = Math.max(1, onsetFrame.target + 1); i < frameTimes.length; i++)
          maxCrit = Math.max(maxCrit, frameTimes[i] - frameTimes[i - 1]);
        data.dropped_frame_critical = maxCrit > 1.5 * spec.frame_ms;
        const tol = 8;
        const nomTarget = f.target * spec.frame_ms;
        let ok = Math.abs(data.target_ms_measured - nomTarget) <= tol;
        if (spec.mask_type === "pattern") ok = ok && Math.abs(data.soa_ms_measured - (f.target + f.isi) * spec.frame_ms) <= tol;
        else if (f.trailing > 0) ok = ok && Math.abs(data.trailing_ms_measured - f.trailing * spec.frame_ms) <= tol;
        data.critical_timing_ok = ok;
        askMain();
      };

      const keys = spec.keys;
      const pas = spec.rating_lines || ["1   No experience (did not see it)", "2   Brief glimpse (saw something)",
        "3   Almost clear", "4   Clear"];
      const ratingQuestion = spec.rating_question || "How clearly did you see that line?";

      const askMain = () => {
        if (spec.mode === "direction") {
          textScreen(ctx, env, ["Which way was the line at the arrow tilted?", "",
            `${keys.left.toUpperCase()} = left        ${keys.right.toUpperCase()} = right`]);
        } else {
          textScreen(ctx, env, ["Was the line at the arrow tilted?", "",
            `${keys.yes.toUpperCase()} = tilted        ${keys.no.toUpperCase()} = not tilted`]);
        }
        const valid = spec.mode === "direction" ? [keys.left, keys.right] : [keys.yes, keys.no];
        if (spec.auto) {
          setTimeout(() => onMain({ key: valid[Math.random() < 0.5 ? 0 : 1], rt: 0 }), 5);
          return;
        }
        this.jsPsych.pluginAPI.getKeyboardResponse({
          callback_function: onMain,
          valid_responses: valid,
          rt_method: "performance",
          persist: false,
          allow_held_key: false,
        });
      };

      const onMain = (info) => {
        const k = info.key.toLowerCase();
        data.response_key = k;
        data.rt = info.rt;
        if (spec.mode === "direction") {
          data.response = k === keys.left ? -1 : 1;
          data.correct = data.response === spec.tilt_dir;
        } else {
          data.response = k === keys.yes ? 1 : 0; // 1 = "tilted"
          data.correct = data.response === spec.present;
          data.outcome = spec.present
            ? (data.response ? "hit" : "miss")
            : (data.response ? "false_alarm" : "correct_rejection");
        }
        if (spec.ask_pas) askPAS(); else maybeFeedback();
      };

      const askPAS = () => {
        textScreen(ctx, env, [ratingQuestion, "", ...pas]);
        if (spec.auto) {
          setTimeout(() => onPAS({ key: String(1 + Math.floor(Math.random() * 4)), rt: 0 }), 5);
          return;
        }
        this.jsPsych.pluginAPI.getKeyboardResponse({
          callback_function: onPAS,
          valid_responses: ["1", "2", "3", "4"],
          rt_method: "performance",
          persist: false,
          allow_held_key: false,
        });
      };

      const onPAS = (info) => {
        data.pas = parseInt(info.key, 10);
        data.pas_rt = info.rt;
        maybeFeedback();
      };

      const maybeFeedback = () => {
        if (spec.feedback) {
          textScreen(ctx, env, [data.correct ? "Correct" : "Incorrect"]);
          setTimeout(finish, spec.auto ? 5 : 600);
        } else {
          finish();
        }
      };

      const finish = () => {
        clear(ctx, env);
        display_element.innerHTML = "";
        this.jsPsych.finishTrial(data);
      };

      requestAnimationFrame(step);
    }
  }
  MaskedTrialPlugin.info = info;

  // Static renderer for checking stimuli (used by preview mode only).
  MaskedTrialPlugin.renderStatic = function (canvas, spec, phase) {
    const cfg = spec.cfg;
    const W = canvas.width, H = canvas.height;
    const ctx = canvas.getContext("2d");
    const env = { ppd: spec.ppd, w: W, h: H, cx: W / 2, cy: H / 2, bg: cfg.BG, fg: cfg.FG };
    const lay = layout(spec, cfg);
    const maskOris = randomMaskOris(lay.items.length + lay.flankers.length, cfg.MASK_SEGMENTS, cfg.MASK_EXCLUDE_VERTICAL_DEG);
    renderPhase(ctx, env, spec, cfg, lay, maskOris, phase);
  };

  return MaskedTrialPlugin;
})(jsPsychModule);
