/* BBBI front end: reads data/*.json written by `python -m bbbi export` and renders it.
   All text from the data files is inserted with textContent, never as HTML. */
"use strict";

const PAGE = 100;
const MAIN = document.getElementById("main");
const cache = { index: null, months: new Map(), days: new Map() };
let renderToken = 0;

/* ---------- small helpers ---------- */

function h(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k === "href") node.setAttribute("href", safeHref(v));
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

// ---- LaTeX in titles and abstracts -------------------------------------------------------------
// arXiv metadata keeps authors' LaTeX ($\mathcal{EL}$, $O(n^2)$, \"o ...). This turns the common cases
// into Unicode, <sup> and <sub> nodes. It never builds HTML from strings, so nothing in a title can
// inject markup; anything it does not know is shown as plain text.
const TEX_SYMBOLS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
  vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ", rho: "ρ",
  varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ", phi: "ϕ", varphi: "φ", chi: "χ", psi: "ψ",
  omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ",
  Phi: "Φ", Psi: "Ψ", Omega: "Ω", infty: "∞", times: "×", cdot: "·", cdots: "⋯", ldots: "…", dots: "…",
  pm: "±", mp: "∓", div: "÷", ast: "∗", star: "⋆", circ: "∘", bullet: "•", oplus: "⊕", otimes: "⊗",
  leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", sim: "∼", simeq: "≃", equiv: "≡",
  propto: "∝", ll: "≪", gg: "≫", to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐",
  leftrightarrow: "↔", Leftrightarrow: "⇔", mapsto: "↦", in: "∈", notin: "∉", ni: "∋", subset: "⊂",
  subseteq: "⊆", supset: "⊃", supseteq: "⊇", cup: "∪", cap: "∩", setminus: "∖", emptyset: "∅", varnothing: "∅",
  forall: "∀", exists: "∃", neg: "¬", lnot: "¬", land: "∧", wedge: "∧", lor: "∨", vee: "∨", top: "⊤", bot: "⊥",
  vdash: "⊢", models: "⊨", sum: "∑", prod: "∏", int: "∫", oint: "∮", partial: "∂", nabla: "∇", sqrt: "√",
  ell: "ℓ", hbar: "ℏ", Re: "ℜ", Im: "ℑ", aleph: "ℵ", prime: "′", angle: "∠", perp: "⊥", parallel: "∥",
  mid: "|", vert: "|", Vert: "‖", langle: "⟨", rangle: "⟩", lceil: "⌈", rceil: "⌉", lfloor: "⌊", rfloor: "⌋",
  log: "log", ln: "ln", exp: "exp", max: "max", min: "min", arg: "arg", sin: "sin", cos: "cos", tan: "tan",
  lim: "lim", sup: "sup", inf: "inf", det: "det", Pr: "Pr", deg: "deg", dim: "dim", ker: "ker",
  "{": "{", "}": "}", "#": "#", "%": "%", "&": "&", "_": "_", "$": "$", "|": "‖", ",": "\u2009", ";": "\u2009",
  ":": "\u2009", "!": "", " ": " ", quad: "\u2003", qquad: "\u2003\u2003", textbackslash: "\\", backslash: "\\",
  copyright: "©", dag: "†", ddag: "‡", S: "§", P: "¶", textendash: "–", textemdash: "—", LaTeX: "LaTeX", TeX: "TeX",
};
const TEX_RELATIONS = new Set(["≤", "≥", "≠", "≈", "∼", "≃", "≡", "∝", "→", "←", "⇒", "⇐", "↔", "⇔", "↦", "∈", "∉",
  "⊂", "⊆", "⊃", "⊇", "=", "<", ">", "⊢", "⊨"]);
const TEX_ACCENTS = { "'": "\u0301", "`": "\u0300", '"': "\u0308", "^": "\u0302", "~": "\u0303", "=": "\u0304",
  ".": "\u0307", u: "\u0306", v: "\u030C", H: "\u030B", c: "\u0327", k: "\u0328", r: "\u030A" };
const TEX_SKIP = new Set(["left", "right", "big", "Big", "bigg", "Bigg", "bigl", "bigr", "Bigl", "Bigr",
  "displaystyle", "textstyle", "scriptstyle", "limits", "nolimits", "noindent", "relax", "protect"]);
const TEX_PLAIN = new Set(["mathrm", "text", "textrm", "textnormal", "mathsf", "textsf", "mathtt", "texttt",
  "operatorname", "textsc", "textup", "mbox", "hbox", "mathnormal", "textmd", "url"]);
const TEX_ITALIC = new Set(["mathit", "textit", "emph", "textsl", "it", "em"]);
const TEX_BOLD = new Set(["mathbf", "textbf", "boldsymbol", "bm", "bf", "pmb"]);

function texStyled(text, base, holes) {  // Unicode mathematical alphabets (script, double-struck)
  return [...text].map((ch) => {
    if (holes[ch]) return holes[ch];
    const up = ch.charCodeAt(0) - 65, low = ch.charCodeAt(0) - 97;
    if (up >= 0 && up < 26) return String.fromCodePoint(base + up);
    if (low >= 0 && low < 26) return String.fromCodePoint(base + 26 + low);
    return ch;
  }).join("");
}
const SCRIPT = (t) => texStyled(t, 0x1D49C, { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" });
const FRAKTUR = (t) => texStyled(t, 0x1D504, { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" });
const BLACKBOARD = (t) => texStyled(t, 0x1D538, { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" });

function texText(nodes) {  // the plain text of a node list
  return nodes.map((n) => (typeof n === "string" ? n : n.textContent)).join("");
}

function texParse(src, math) {
  let i = 0;
  const readGroup = () => {  // {...} -> nodes; a single token otherwise
    while (math && src[i] === " ") i++;
    if (src[i] === "{") {
      let depth = 0, j = i;
      for (; j < src.length; j++) {
        if (src[j] === "\\") { j++; continue; }
        if (src[j] === "{") depth++;
        else if (src[j] === "}" && --depth === 0) break;
      }
      const inner = src.slice(i + 1, j);
      i = Math.min(j + 1, src.length);
      return texParse(inner, math);
    }
    if (src[i] === "\\") { const out = []; command(out); return out; }
    return i < src.length ? [src[i++]] : [];
  };
  const command = (out) => {
    i++;  // the backslash
    let name = "";
    if (/[A-Za-z]/.test(src[i] || "")) { while (/[A-Za-z]/.test(src[i] || "")) name += src[i++]; }
    else name = src[i++] || "";
    if (/^(m?kern|mskip|hskip)$/.test(name)) {  // \mkern-2mu, \kern 1pt ...
      const m = /^\s*-?\d*\.?\d+\s*(mu|pt|em|ex|cm|mm|in)?/.exec(src.slice(i));
      if (m) i += m[0].length;
      return;
    }
    if (name === "hspace" || name === "vspace" || name === "label" || name === "cite") { readGroup(); return; }
    if (TEX_SKIP.has(name)) return;
    if (TEX_ACCENTS[name] !== undefined && (name.length === 1 || /[^A-Za-z]/.test(name) || src[i] === "{" || /\s/.test(src[i] || ""))) {
      const base = texText(readGroup()).replace(/^\\?i$/, "ı");
      out.push((base.slice(0, 1) + TEX_ACCENTS[name] + base.slice(1)).normalize("NFC"));
      return;
    }
    if (name === "mathcal" || name === "mathscr") { out.push(SCRIPT(texText(readGroup()))); return; }
    if (name === "mathbb") { out.push(BLACKBOARD(texText(readGroup()))); return; }
    if (name === "mathfrak") { out.push(FRAKTUR(texText(readGroup()))); return; }
    if (TEX_PLAIN.has(name)) { out.push(...texParse(texText(readGroup()), false)); return; }
    if (TEX_ITALIC.has(name)) { out.push(h("i", {}, readGroup())); return; }
    if (TEX_BOLD.has(name)) { out.push(h("b", {}, readGroup())); return; }
    if (name === "frac" || name === "dfrac" || name === "tfrac") {
      const a = readGroup(), b = readGroup();
      out.push(...a, "/", ...b, "\u2009");
      return;
    }
    if (name === "sqrt") { out.push("√", ...readGroup()); return; }
    if (name === "hat" || name === "bar" || name === "tilde" || name === "vec" || name === "dot" || name === "overline") {
      const mark = { hat: "\u0302", bar: "\u0304", tilde: "\u0303", vec: "\u20D7", dot: "\u0307", overline: "\u0305" }[name];
      const base = texText(readGroup());
      out.push(base + mark);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(TEX_SYMBOLS, name)) {
      const sym = TEX_SYMBOLS[name];
      out.push(math && TEX_RELATIONS.has(sym) ? ` ${sym} ` : math && /^[a-z]{2,}$/i.test(sym) ? `${sym}\u2009` : sym);
      return;
    }
    out.push(name);  // unknown command: show its name rather than nothing
  };
  const out = [];
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") { command(out); continue; }
    if (math && (ch === "^" || ch === "_")) {
      i++;
      out.push(h(ch === "^" ? "sup" : "sub", {}, readGroup()));
      continue;
    }
    if (ch === "{" || ch === "}") {
      if (ch === "{") out.push(...readGroup()); else i++;
      continue;
    }
    if (math && ch === " ") { i++; continue; }
    if (math && "=<>".includes(ch)) { out.push(` ${ch} `); i++; continue; }
    if (!math && ch === "~") { out.push("\u00A0"); i++; continue; }
    out.push(ch);
    i++;
  }
  return out;
}

function tex(s) {
  // Nodes for a title or abstract. Text without a backslash or a $ is returned unchanged.
  s = String(s ?? "");
  if (!/[\\$]/.test(s)) return [s];
  const out = [];
  let i = 0, buf = "";
  const flushText = () => { if (buf) out.push(...texParse(buf, false)); buf = ""; };
  while (i < s.length) {
    if (s[i] === "\\" && s[i + 1] === "$") { buf += "\\$"; i += 2; continue; }
    const open = s.startsWith("$$", i) ? "$$" : s[i] === "$" ? "$" : s.startsWith("\\(", i) ? "\\(" : null;
    if (open) {
      const close = open === "\\(" ? "\\)" : open;
      let j = i + open.length;
      while (j < s.length && !(s.startsWith(close, j) && s[j - 1] !== "\\")) j++;
      if (j < s.length) {
        flushText();
        out.push(h("span", { class: "math" }, texParse(s.slice(i + open.length, j).trim(), true)));
        i = j + close.length;
        continue;
      }
    }
    buf += s[i++];
  }
  flushText();
  return out;
}

function safeHref(v) {
  const s = String(v);
  return /^#\//.test(s) || /^https:\/\/(arxiv\.org|doi\.org)\//.test(s) ? s : "#/";
}

const RE_MONTH = /^\d{4}-\d{2}$/;
const RE_DAY = /^\d{4}-\d{2}-\d{2}$/;
// New-style ids (2612.10981) and old-style ones (cs/0101001, math.AG/0101001).
const RE_ID = /^[A-Za-z0-9.\-]+(\/[0-9]+)?$/;

async function getJSON(path) {
  const resp = await fetch(path, { cache: "no-cache" });
  if (!resp.ok) throw new Error(`${path}: HTTP ${resp.status}`);
  return resp.json();
}
async function loadIndex() {
  if (!cache.index) cache.index = await getJSON("data/index.json");
  return cache.index;
}
async function loadMonth(m) {
  if (!cache.months.has(m)) cache.months.set(m, await getJSON(`data/months/${m}.json`));
  return cache.months.get(m);
}
async function loadDay(d) {
  if (!cache.days.has(d)) cache.days.set(d, await getJSON(`data/days/${d}.json`));
  return cache.days.get(d);
}

const fmtInt = new Intl.NumberFormat("en-US");
function monthName(m) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
}
function dayName(d, style = "long") {
  const [y, mo, da] = d.split("-").map(Number);
  const opts = style === "long" ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
    : style === "year" ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" };
  return new Date(Date.UTC(y, mo - 1, da)).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
}
function authorLine(authors, total) {
  if (!authors || !authors.length) return "Authors not listed";
  const shown = authors.slice(0, 3).join(", ");
  return total > 3 ? `${shown} et al. (${total})` : shown;
}
function ordinal(n) {
  const t = n % 100;
  const suffix = t >= 11 && t <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  return `${n}${suffix}`;
}
function judgeByKey(index) {
  return Object.fromEntries(index.judges.map((j) => [j.key, j]));
}
function arxivUrl(id, kind = "abs") {
  return `https://arxiv.org/${kind}/${id.split("/").map(encodeURIComponent).join("/")}`;
}
function paperHref(day, id) {
  return `#/paper/${day}/${encodeURIComponent(id)}`;
}
const CLOSED_TEXT = { refused: "declined to score this paper", gave_up: "could not produce a valid verdict" };

/* ---------- shared pieces ---------- */

function pills(index, scores, pct, closed) {
  return h("div", { class: "pills" },
    index.judges.map((j) => {
      const s = scores ? scores[j.key] : undefined;
      if (s === undefined || s === null) {
        const why = closed && closed[j.key];
        if (why) return h("span", { class: `pill ${j.key} missing`, title: `${j.label}: ${CLOSED_TEXT[why] || why}` }, j.label, h("b", { text: "×" }));
        return h("span", { class: `pill ${j.key} missing`, title: `${j.label}: not reviewed yet` }, j.label, h("b", { text: "–" }));
      }
      const p = pct && pct[j.key] !== undefined ? `, ${ordinal(Math.round(pct[j.key]))} percentile this month` : "";
      return h("span", { class: `pill ${j.key}`, title: `${j.label}: ${s}/10${p}` }, j.label, h("b", { text: s }));
    }));
}

function finished(index, p) {
  // true when no referee will ever add a verdict: every one has either scored or closed the file
  const scored = p.scores || p.judges || {};
  const closed = p.closed || {};
  return index.judges.every((j) => scored[j.key] !== undefined || closed[j.key]);
}

function compositeBox(composite, noVerdict) {
  if (composite === null || composite === undefined) {
    return h("div", { class: "composite" }, noVerdict ? "No verdict" : "Awaiting review");
  }
  const bar = h("span", { class: "bar" }, h("i"));
  bar.firstChild.style.width = `${Math.max(0, Math.min(100, composite))}%`;
  return h("div", { class: "composite", title: "Composite: mean of the judges' percentiles within the month" },
    "Composite", bar, h("span", { class: "num", text: Math.round(composite) }));
}

function legend(index) {
  return h("div", { class: "legend" },
    index.judges.map((j) => h("span", {}, h("span", { class: `pill ${j.key}` }, j.label), `${j.model}${j.effort ? ` · ${j.effort}` : ""}`)));
}

function setNav(which) {
  for (const a of document.querySelectorAll(".nav a")) {
    if (a.dataset.nav === which) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

function show(...nodes) {
  MAIN.replaceChildren(...nodes);
}

function errorView(err) {
  return h("div", {},
    h("p", { class: "eyebrow", text: "Filing error" }),
    h("h1", { text: "The bureau could not open this file." }),
    h("p", { class: "lede error", text: String(err && err.message ? err.message : err) }),
    h("p", {}, h("a", { href: "#/", text: "Back to the monthly docket" })));
}

/* ---------- views ---------- */

async function viewBoard(month) {
  setNav("board");
  const index = await loadIndex();
  if (!index.months.length) {
    return [h("h1", { text: "No papers on file yet." }), h("p", { class: "lede", text: "The first intake has not run." })];
  }
  const info = month ? index.months.find((m) => m.month === month) : index.months[0];
  if (!info) throw new Error(`No docket for ${month}.`);
  const data = await loadMonth(info.month);
  const ranked = data.papers.filter((p) => p.rank !== null).sort((a, b) => a.rank - b.rank);
  const waiting = data.papers.filter((p) => p.rank === null && !finished(index, p)).length;
  const seats = ranked.filter((p) => p.shortlist).length;

  const head = h("div", { class: "docket-head" },
    h("div", {}, h("p", { class: "eyebrow", text: `Monthly docket · arXiv ${index.category}` }), h("h1", { text: monthName(info.month) })),
    h("span", { class: "stamp", text: index.stage === "final" ? "Final ballot" : "Screening · provisional" }));

  const facts = h("div", { class: "facts" },
    fact(fmtInt.format(info.papers), "papers received"),
    fact(fmtInt.format(info.scored_all), `read by all ${index.judges.length} bots`),
    fact(fmtInt.format(waiting), "awaiting review"),
    fact(fmtInt.format(seats), `shortlist seats (top ${Math.round(index.shortlist_fraction * 100)}%)`));

  const search = h("input", { type: "search", placeholder: "Filter by title, author or arXiv id", "aria-label": "Filter papers" });
  const primaryOnly = h("input", { type: "checkbox" });
  const controls = h("div", { class: "controls" }, search,
    h("label", {}, primaryOnly, `Primary ${index.category} only`));
  if (index.months.length > 1) {
    const sel = h("select", { "aria-label": "Month" },
      index.months.map((m) => h("option", { value: m.month, selected: m.month === info.month }, monthName(m.month))));
    sel.addEventListener("change", () => { location.hash = `#/month/${sel.value}`; });
    controls.prepend(sel);
  }

  const list = h("ol", { class: "ledger" });
  const moreBtn = h("button", { class: "more", type: "button" });
  const empty = h("p", { class: "aside-note" });
  let limit = PAGE;

  function matches(p, q) {
    if (primaryOnly.checked && p.cross) return false;
    if (!q) return true;
    return p.title.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.authors.some((a) => a.toLowerCase().includes(q));
  }
  function draw() {
    const q = search.value.trim().toLowerCase();
    const rows = ranked.filter((p) => matches(p, q));
    const items = [];
    let cutDrawn = false;
    for (const p of rows.slice(0, limit)) {
      if (!p.shortlist && !cutDrawn && seats > 0 && rows.some((r) => r.shortlist)) {
        items.push(h("li", { class: "cutline", "aria-label": "Shortlist line" }, "Shortlist line · top papers above advance to the final ballot"));
        cutDrawn = true;
      }
      items.push(boardRow(index, p));
    }
    list.replaceChildren(...items);
    moreBtn.hidden = rows.length <= limit;
    moreBtn.textContent = `Show ${Math.min(PAGE, rows.length - limit)} more of ${fmtInt.format(rows.length)}`;
    empty.textContent = ranked.length === 0
      ? (waiting > 0 ? "No paper has been reviewed yet this month. The list fills in as the bots finish their reading."
        : "No referee produced a verdict for any paper this month.")
      : rows.length === 0 ? "No reviewed paper matches this filter." : "";
  }
  search.addEventListener("input", () => { limit = PAGE; draw(); });
  primaryOnly.addEventListener("change", () => { limit = PAGE; draw(); });
  moreBtn.addEventListener("click", () => { limit += PAGE; draw(); });
  draw();

  const waitingNote = waiting > 0 && info.days.length
    ? h("p", { class: "aside-note" }, `${fmtInt.format(waiting)} papers are on file but not yet reviewed. `,
        h("a", { href: `#/day/${info.days[0].day}`, text: "See the daily intake" }), ".")
    : null;
  return [head, h("p", { class: "lede", text: "Every new paper filed under arXiv cs.AI goes to three machine referees who read its abstract and main text. Their scores are turned into percentiles within the month and averaged into one composite." }),
    facts, controls, legend(index), list, empty, moreBtn, waitingNote];
}

function fact(big, small) {
  return h("div", { class: "fact" }, h("b", { text: big }), h("span", { text: small }));
}

function boardRow(index, p) {
  return h("li", { class: `row${p.shortlist ? " shortlist" : ""}` },
    h("div", { class: "rank", text: p.rank }),
    h("div", { class: "body" },
      h("a", { class: "title", href: paperHref(p.day, p.id) }, tex(p.title)),
      h("div", { class: "meta" }, authorLine(p.authors, p.n_authors), " · ", h("span", { class: "id", text: p.id }),
        " · ", dayName(p.day, "short"), " · ", p.cross ? h("span", { class: "tag", title: "Cross-listed into cs.AI", text: `${p.primary} → cs.AI` }) : h("span", { class: "tag", text: p.primary }))),
    h("div", { class: "scores" }, pills(index, p.scores, p.pct, p.closed), compositeBox(p.composite)));
}

async function viewDay(day) {
  setNav("day");
  const index = await loadIndex();
  const days = index.months.flatMap((m) => m.days.map((d) => d.day)).sort().reverse();
  if (!days.length) return [h("h1", { text: "No intake on file yet." })];
  const d = day || days[0];
  const at = days.indexOf(d);
  if (at < 0) throw new Error(`No intake on file for ${d}.`);
  const data = await loadDay(d);
  const judges = judgeByKey(index);
  const papers = [...data.papers].sort((a, b) =>
    (a.rank === null) - (b.rank === null) || (a.rank ?? 0) - (b.rank ?? 0) || a.id.localeCompare(b.id));
  const scored = papers.filter((p) => Object.keys(p.judges).length).length;

  const newer = at > 0 ? days[at - 1] : null;
  const older = at < days.length - 1 ? days[at + 1] : null;
  const picker = h("select", { "aria-label": "Day" }, days.map((x) => h("option", { value: x, selected: x === d }, dayName(x, "year"))));
  picker.addEventListener("change", () => { location.hash = `#/day/${picker.value}`; });
  const nav = h("div", { class: "daynav" },
    older ? h("a", { href: `#/day/${older}`, text: "‹ Earlier" }) : h("span", { class: "disabled", text: "‹ Earlier" }),
    picker,
    newer ? h("a", { href: `#/day/${newer}`, text: "Later ›" }) : h("span", { class: "disabled", text: "Later ›" }));

  const head = h("div", { class: "docket-head" },
    h("div", {}, h("p", { class: "eyebrow", text: "Daily intake · submissions (UTC)" }), h("h1", { text: dayName(d) })),
    h("span", { class: "stamp", text: `${fmtInt.format(papers.length)} filed` }));

  const cards = papers.map((p) => h("article", { class: "card" },
    h("a", { class: "title", href: paperHref(d, p.id) }, h("h3", { style: "margin:0" }, tex(p.title))),
    h("div", { class: "meta" }, authorLine(p.authors, p.authors.length), " · ", h("span", { class: "id", text: p.id }),
      " · ", p.cross ? `${p.primary} → cs.AI` : p.primary, p.rank ? ` · month rank ${p.rank}` : ""),
    h("div", { class: "scores", style: "align-items:flex-start;margin-top:8px" },
      pills(index, Object.fromEntries(Object.entries(p.judges).map(([k, v]) => [k, v.overall])), p.pct, p.closed),
      compositeBox(p.composite, finished(index, p))),
    h("details", {}, h("summary", { text: "Abstract" }), h("p", { class: "abstract" }, tex(p.abstract))),
    Object.keys(p.judges).length ? h("details", {}, h("summary", { text: "Verdicts" }), verdictTable(index, judges, p)) : null));

  return [head, nav, h("p", { class: "lede", text: `${fmtInt.format(scored)} of ${fmtInt.format(papers.length)} papers reviewed so far. Reviewed papers come first, in month-rank order.` }),
    legend(index), h("div", {}, cards)];
}

function verdictTable(index, judges, p) {
  const rows = index.judges.filter((j) => p.judges[j.key]).map((j) => {
    const v = p.judges[j.key];
    return h("tr", {},
      h("th", { scope: "row", class: "judge-name" }, h("span", { class: `pill ${j.key}` }, j.label), h("small", { text: `${v.model}${v.effort ? ` · ${v.effort}` : ""}` })),
      h("td", { class: "num" }, h("b", { text: v.overall })),
      h("td", { class: "num", text: v.insight }), h("td", { class: "num", text: v.novelty }),
      h("td", { class: "num", text: v.inspiration }), h("td", { class: "num", text: v.rigor }),
      h("td", { class: "why" }, h("p", { class: "gist", text: v.summary }), h("p", { text: v.rationale })));
  });
  return h("div", { class: "table-scroll" }, h("table", { class: "verdicts" },
    h("thead", {}, h("tr", {}, ["Referee", "Overall", "Insight", "Novelty", "Inspir.", "Rigor", "Reading"].map((t) => h("th", { scope: "col", text: t })))),
    h("tbody", {}, rows)));
}

async function viewPaper(day, id) {
  setNav("day");
  const index = await loadIndex();
  const data = await loadDay(day);
  const p = data.papers.find((x) => x.id === id);
  if (!p) throw new Error(`Paper ${id} is not in the ${day} intake.`);
  const judges = judgeByKey(index);
  const links = [h("a", { href: arxivUrl(id), target: "_blank", rel: "noopener noreferrer", text: "arXiv page" }),
    h("a", { href: arxivUrl(id, "pdf"), target: "_blank", rel: "noopener noreferrer", text: "PDF" })];
  if (p.doi) links.push(h("a", { href: `https://doi.org/${String(p.doi).split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noopener noreferrer", text: "DOI" }));
  const kv = h("dl", { class: "kv" },
    h("dt", { text: "Submitted" }), h("dd", { text: `${dayName(day)} (v${p.version} on file)` }),
    h("dt", { text: "Categories" }), h("dd", { text: p.categories.join(", ") + (p.cross ? " (cross-listed into cs.AI)" : "") }),
    p.comment ? [h("dt", { text: "Comment" }), h("dd", { text: p.comment })] : null,
    p.journal_ref ? [h("dt", { text: "Journal ref" }), h("dd", { text: p.journal_ref })] : null,
    h("dt", { text: "Standing" }), h("dd", { text: p.rank ? `#${p.rank} this month${p.shortlist ? " · on the shortlist" : ""}` : finished(index, p) ? "No verdict" : "Awaiting review" }));
  return [
    h("p", { class: "eyebrow" }, h("a", { href: `#/day/${day}`, text: `‹ Intake of ${dayName(day, "year")}` })),
    h("div", { class: "paper-head" }, h("h1", {}, tex(p.title))),
    h("p", { class: "meta", style: "font-size:15px" }, p.authors.join(", ")),
    h("div", { class: "paper-links" }, links),
    p.shortlist ? h("p", {}, h("span", { class: "stamp", text: "Shortlisted" })) : null,
    kv,
    h("h2", { text: "Abstract" }), h("p", { class: "abstract" }, tex(p.abstract)),
    h("h2", { text: "Verdicts" }),
    Object.keys(p.judges).length
      ? [h("div", { class: "scores", style: "align-items:flex-start" }, compositeBox(p.composite)), verdictTable(index, judges, p)]
      : h("p", { class: "notice", text: finished(index, p) ? "No referee produced a verdict for this paper." : "No referee has read this paper yet." }),
  ];
}

async function viewAbout() {
  setNav("about");
  const index = await loadIndex();
  const pct = Math.round(index.shortlist_fraction * 100);
  return [
    h("div", { class: "docket-head" }, h("div", {}, h("p", { class: "eyebrow", text: "Standing orders" }), h("h1", { text: "Procedure of the Bureau" }))),
    h("p", { class: "lede", text: "BBBI is a joke with a working pipeline: an official-sounding bureau whose entire staff is three language models. It reads every new arXiv cs.AI paper and keeps a monthly ranking." }),
    h("ol", { class: "procedure" },
      h("li", {}, h("b", { text: "Intake." }), `Each day the bureau files every paper newly submitted with ${index.category} as its primary category.`),
      h("li", {}, h("b", { text: "Blind screening." }), "Three referees each read the title, category list, abstract and main text. Appendices, supplementary material and the reference list are removed, and so are author names, affiliations and acknowledgements. Each returns 1–10 marks for insight, novelty, inspiration (how much the work could spark peers' future work) and rigor, an overall mark, a one-line summary and a short rationale. The overall mark rests about four-fifths on insight, novelty and inspiration and one-fifth on rigor; prose style is not judged."),
      h("li", {}, h("b", { text: "Normalisation." }), "Referees use the scale differently, so each referee's overall marks are converted to percentiles within the month. A paper's composite is the mean of its referees' percentiles."),
      h("li", {}, h("b", { text: "Shortlist." }), `The top ${pct}% of each month by composite advance to the final ballot.`),
      h("li", {}, h("b", { text: "Final ballot." }), "At the start of the next month each referee reads the main text of every shortlisted paper at its highest diligence setting, writes a short review of each, and then ranks the whole shortlist from its reviews. A referee's final mark for a paper is one over its rank (first place 1, second 1/2, third 1/3, ...); the month's order of merit is the sum of the three referees' marks. Appendices, supplementary material and reference lists are never read. (Not yet in session.)")),
    h("h2", { text: "Current referees" }),
    h("div", { class: "table-scroll" }, h("table", { class: "verdicts" },
      h("thead", {}, h("tr", {}, ["Referee", "Model", "Screening effort"].map((t) => h("th", { scope: "col", text: t })))),
      h("tbody", {}, index.judges.map((j) => h("tr", {}, h("th", { scope: "row" }, h("span", { class: `pill ${j.key}` }, j.label)), h("td", { text: j.model }), h("td", { text: j.effort || "default" })))))),
    h("h2", { text: "Caveats" }),
    h("div", { class: "prose" },
      h("p", { text: "A model reading a paper once is not a panel of experts. Scores are noisy, the referees share blind spots, and a percentile only says how a paper compares with this month's other papers. Treat the docket as a reading list to argue with." }),
      h("p", { text: `Rubric version ${index.rubric_version}.` })),
  ];
}

/* ---------- router ---------- */

async function render() {
  const token = ++renderToken;
  let nodes;
  try {
    nodes = await route(location.hash);
  } catch (err) {
    nodes = [errorView(err)];
  }
  if (token !== renderToken) return; // a newer navigation won
  show(...[nodes].flat(Infinity).filter(Boolean));
  window.scrollTo(0, 0);
  MAIN.focus({ preventScroll: true });
  if (cache.index) {
    document.getElementById("generated").textContent =
      `Data generated ${cache.index.generated_at.replace("T", " ").replace("+00:00", " UTC")}.`;
  }
}

function route(hash) {
  // Split first, then decode each segment, so an encoded "/" inside an old-style arXiv id stays in its segment.
  let parts;
  try {
    parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  } catch (e) {
    return Promise.reject(new Error("This address is malformed."));
  }
  const n = parts.length;
  if (n === 0) return viewBoard(null);
  if (parts[0] === "month" && n === 2 && RE_MONTH.test(parts[1])) return viewBoard(parts[1]);
  if (parts[0] === "days" && n === 1) return viewDay(null);
  if (parts[0] === "day" && n === 2 && RE_DAY.test(parts[1])) return viewDay(parts[1]);
  if (parts[0] === "paper" && n === 3 && RE_DAY.test(parts[1]) && RE_ID.test(parts[2])) return viewPaper(parts[1], parts[2]);
  if (parts[0] === "about" && n === 1) return viewAbout();
  return Promise.reject(new Error("There is no such page."));
}

document.querySelector("a.skip").addEventListener("click", (e) => {
  e.preventDefault(); // keep the current route; just move focus to the content
  MAIN.focus();
});
window.addEventListener("hashchange", render);
render();
