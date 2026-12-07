/* ---------- Inventory sync: writes inventory.json and the release log to the GitHub repo ---------- */
// Only someone who has pasted a GitHub token (stored in this browser only) can write; everyone else reads.
// Every write is one commit on top of the exact version that was read; if the branch moved in between,
// GitHub refuses it and nothing is overwritten.
const SYNC_KEY = "bom-github-sync-v1";
const INV_PATH = "assets/inventory.json";
const LOG_PATH = "assets/release-log.json";

// Parts that come off On Hand when a job is released (matched on part number). Everything else is left alone.
const RELEASE_CATEGORIES = [
  ["Headers", /^(GB)?HE_/],
  ["Floors", /^(GB)?FL_/],
  ["Sides", /^(GB)?[LR]HS_/],
  ["Backs", /^(GB|W)?BA_/], // WBA_ = wall cabinet back
  ["Channels", /^(GB)?HECH_|FLCH|^HC_/],
  ["Pilasters", /^RPP_/], // RPPSH_ (shelves) doesn't match
];
const releaseCategory = partNo => (RELEASE_CATEGORIES.find(([, re]) => re.test(partNo)) || [])[0];

const GitHubSync = {
  cfg: {}, // { repo: "owner/repo", token, branch, user }

  init() {
    try { this.cfg = JSON.parse(localStorage.getItem(SYNC_KEY) || "{}"); } catch (e) { this.cfg = {}; }
  },
  connected() { return !!(this.cfg.token && this.cfg.repo && this.cfg.branch); },

  /** owner/repo guessed from a GitHub Pages address (owner.github.io/repo/). */
  guessRepo() {
    const h = location.hostname;
    if (!h.endsWith(".github.io")) return "";
    const owner = h.split(".")[0], first = location.pathname.split("/")[1];
    return `${owner}/${first || h}`;
  },

  async api(path, opts = {}, token = this.cfg.token) {
    const r = await fetch(`https://api.github.com${path}`, {
      ...opts,
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
      cache: "no-store",
    });
    if (r.status === 404 && opts.allow404) return null;
    if (!r.ok) {
      const msg = (await r.json().catch(() => ({}))).message || r.statusText;
      throw Object.assign(new Error(`GitHub: ${msg} (${r.status})`), { status: r.status });
    }
    return r.status === 204 ? null : r.json();
  },

  async connect(repo, token) {
    repo = repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "");
    const [user, info] = await Promise.all([this.api("/user", {}, token), this.api(`/repos/${repo}`, {}, token)]);
    if (!info.permissions?.push) throw new Error("This token can read the repo but not write to it. Give it Contents: Read and write.");
    this.cfg = { repo, token, branch: info.default_branch, user: user.login };
    localStorage.setItem(SYNC_KEY, JSON.stringify(this.cfg));
  },
  disconnect() {
    this.cfg = {};
    try { localStorage.removeItem(SYNC_KEY); } catch (e) {}
  },

  /** Reads a JSON file at a commit (null if it doesn't exist). */
  async readJson(path, ref) {
    const f = await this.api(`/repos/${this.cfg.repo}/contents/${path}?ref=${ref}`, { allow404: true });
    if (!f) return null;
    const bytes = Uint8Array.from(atob(f.content.replace(/\n/g, "")), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  },

  /** The branch's latest commit, with the inventory and release log as of that commit. */
  async snapshot() {
    const ref = await this.api(`/repos/${this.cfg.repo}/git/ref/heads/${this.cfg.branch}`);
    const head = ref.object.sha;
    const commit = await this.api(`/repos/${this.cfg.repo}/git/commits/${head}`);
    const [inv, log] = await Promise.all([this.readJson(INV_PATH, head), this.readJson(LOG_PATH, head)]);
    if (!inv) throw new Error(`${INV_PATH} isn't in the repo.`);
    return { head, tree: commit.tree.sha, inv, log: log || { releases: [] } };
  },

  /** One commit with files ({ path: text }) on top of snap.head. Throws status 422 if the branch moved. */
  async write(snap, files, message) {
    const R = `/repos/${this.cfg.repo}/git`;
    const tree = await this.api(`${R}/trees`, { method: "POST", body: JSON.stringify({
      base_tree: snap.tree, tree: Object.entries(files).map(([path, content]) => ({ path, mode: "100644", type: "blob", content })),
    }) });
    const commit = await this.api(`${R}/commits`, { method: "POST", body: JSON.stringify({ message, tree: tree.sha, parents: [snap.head] }) });
    await this.api(`${R}/refs/heads/${this.cfg.branch}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  },
};
GitHubSync.init();

// inventory.json keeps one part per line so GitHub's history shows exactly which parts changed.
function inventoryText(inv) {
  const { inventory, ...rest } = inv;
  const head = JSON.stringify({ ...rest, lastUpdated: new Date().toISOString() }).slice(0, -1);
  return `${head},"inventory":[\n${inventory.map(r => JSON.stringify(r)).join(",\n")}\n]}\n`;
}
const logText = log => JSON.stringify(log, null, 1) + "\n";

/** Sets On Hand and keeps TOTAL WEIGHT (On Hand x Part Weight) in step. */
function setOnHand(row, onHand) {
  row["On Hand"] = onHand;
  if ("TOTAL WEIGHT" in row) row["TOTAL WEIGHT"] = Math.round(onHand * (parseFloat(row["Part Weight (lbs)"]) || 0) * 100) / 100;
}
const findRow = (inv, partNo) => inv.inventory.find(r => String(r["Part Number"]) === partNo);
const onHandOf = row => Number(row["On Hand"]) || 0;

/** Release entries for a job that haven't been reversed. */
const openReleases = (log, job) => log.releases.filter(e => e.action === "Release" && e.job === job && !e.reversedBy);

/* ---------- confirm dialog ---------- */
// rows: [{ category, partNo, qty, before, after, problem }]; problems: messages that block the confirm.
function showPlan({ title, sub, rows, problems, okLabel, onOk }) {
  const fmt = v => (v === null || v === undefined ? "-" : v);
  $("relTitle").textContent = title;
  $("relSub").textContent = sub;
  $("relProblems").innerHTML = problems.map(p => `<li>${esc(p)}</li>`).join("");
  $("relProblems").hidden = !problems.length;
  $("relBody").innerHTML = rows.length
    ? `<div class="tablewrap"><table class="plain"><thead><tr><th>Category</th><th>Part no.</th><th>Qty</th><th>On Hand now</th><th>On Hand after</th></tr></thead><tbody>${
      rows.map(r => `<tr${r.problem ? ' class="bad"' : ""}><td>${esc(r.category)}</td><td>${esc(r.partNo)}</td><td>${r.qty}</td><td>${fmt(r.before)}</td><td>${fmt(r.after)}${r.problem ? ` (${esc(r.problem)})` : ""}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="sub">No parts to update.</p>';
  $("relOk").textContent = okLabel;
  $("relOk").disabled = !!problems.length || !rows.length;
  $("relOk").onclick = async () => {
    $("relOk").disabled = true; $("relOk").textContent = "Saving...";
    try { await onOk(); $("relDlg").close(); }
    catch (e) {
      $("relDlg").close();
      if (e.status === 422 || e.status === 409) toast("The inventory changed on GitHub since this preview. Open it again to see the latest numbers.");
      else toast(e.message);
    }
  };
  $("relDlg").showModal();
}
$("relCancel").onclick = () => $("relDlg").close();

/* ---------- release a job ---------- */
async function releaseJob() {
  const run = lastRun; // set by Generate in app.js; cleared by any edit
  if (!run) { toast("Generate BOMs first (and again after any change)."); return; }
  if (!run.job) { toast("Enter a job number to release."); return; }
  let snap;
  try { toast("Reading the latest inventory..."); snap = await GitHubSync.snapshot(); } catch (e) { toast(e.message); return; }

  const need = new Map();
  for (const p of run.tally) if (releaseCategory(p.partNo)) need.set(p.partNo, (need.get(p.partNo) || 0) + p.qty);
  const rows = [...need].map(([partNo, qty]) => {
    const row = findRow(snap.inv, partNo), before = row ? onHandOf(row) : null, after = row ? before - qty : null;
    return { category: releaseCategory(partNo), partNo, qty, before, after, problem: !row ? "not in inventory" : after < 0 ? "not enough" : "" };
  }).sort((a, b) => RELEASE_CATEGORIES.findIndex(c => c[0] === a.category) - RELEASE_CATEGORIES.findIndex(c => c[0] === b.category) || a.partNo.localeCompare(b.partNo));

  const problems = [];
  const prior = openReleases(snap.log, run.job)[0];
  if (prior) problems.push(`Job ${run.job} was already released on ${new Date(prior.date).toLocaleString()} by ${prior.user}. Reverse that release in Product Data first.`);
  const missing = rows.filter(r => r.problem === "not in inventory").length, short = rows.filter(r => r.problem === "not enough").length;
  if (missing) problems.push(`${missing} part${missing === 1 ? " isn't" : "s aren't"} in the inventory.`);
  if (short) problems.push(`${short} part${short === 1 ? " doesn't" : "s don't"} have enough On Hand.`);

  const skipped = run.tally.filter(p => !releaseCategory(p.partNo)).length;
  showPlan({
    title: `Release job ${run.job}`,
    sub: `${rows.length} part numbers come off On Hand (${RELEASE_CATEGORIES.map(c => c[0]).join(", ")}). ${skipped} other part rows are not tracked and are left alone.`,
    rows, problems, okLabel: "Release job",
    onOk: async () => {
      for (const r of rows) setOnHand(findRow(snap.inv, r.partNo), r.after);
      snap.log.releases.push({
        id: Date.now().toString(36), action: "Release", job: run.job, desc: run.desc, date: new Date().toISOString(), user: GitHubSync.cfg.user,
        parts: rows.map(({ partNo, qty, before, after }) => ({ partNo, qty, before, after })),
        // The whole consolidated list, hardware included, for the Parts Used tab.
        used: run.tally.map(({ partNo, description, qty, hardware }) => ({ partNo, description, qty, ...(hardware && { hardware: true }) })),
      });
      const total = rows.reduce((n, r) => n + r.qty, 0);
      await GitHubSync.write(snap, { [INV_PATH]: inventoryText(snap.inv), [LOG_PATH]: logText(snap.log) },
        `Release job ${run.job}: ${rows.length} part numbers, ${total} parts`);
      afterWrite(snap, `Job ${run.job} released. Everyone will see the new On Hand in about a minute.`);
    },
  });
}

/* ---------- reverse a release ---------- */
async function reverseRelease(id) {
  let snap;
  try { snap = await GitHubSync.snapshot(); } catch (e) { toast(e.message); return; }
  const entry = snap.log.releases.find(e => e.id === id);
  if (!entry || entry.reversedBy) { toast("That release was already reversed."); renderLog(snap.log); return; }
  const rows = entry.parts.map(({ partNo, qty }) => {
    const row = findRow(snap.inv, partNo), before = row ? onHandOf(row) : null;
    return { category: releaseCategory(partNo) || "", partNo, qty, before, after: row ? before + qty : null, problem: row ? "" : "not in inventory" };
  });
  const missing = rows.filter(r => r.problem).length;
  showPlan({
    title: `Reverse release of job ${entry.job}`,
    sub: `Adds the parts released on ${new Date(entry.date).toLocaleString()} back to On Hand.`,
    rows, problems: missing ? [`${missing} part${missing === 1 ? " is" : "s are"} no longer in the inventory.`] : [], okLabel: "Reverse release",
    onOk: async () => {
      for (const r of rows) setOnHand(findRow(snap.inv, r.partNo), r.after);
      const rev = { id: Date.now().toString(36), action: "Reverse", job: entry.job, of: entry.id, date: new Date().toISOString(), user: GitHubSync.cfg.user,
        parts: rows.map(({ partNo, qty, before, after }) => ({ partNo, qty, before, after })) };
      entry.reversedBy = rev.id;
      snap.log.releases.push(rev);
      await GitHubSync.write(snap, { [INV_PATH]: inventoryText(snap.inv), [LOG_PATH]: logText(snap.log) }, `Reverse release of job ${entry.job}`);
      afterWrite(snap, `Release of job ${entry.job} reversed.`);
    },
  });
}

/* ---------- save Product Data edits ---------- */
async function saveEdits() {
  const n = Inventory.editCount();
  if (!n) { toast("No edited cells to save."); return; }
  $("syncSave").disabled = true;
  try {
    const snap = await GitHubSync.snapshot();
    // Edits are keyed by part number, so they apply on top of whatever the latest file has.
    let applied = 0;
    for (const [key, e] of Object.entries(Inventory.edits)) {
      const row = findRow(snap.inv, key);
      if (row) { Object.assign(row, e); if ("On Hand" in e) setOnHand(row, onHandOf(row)); applied += Object.keys(e).length; }
    }
    await GitHubSync.write(snap, { [INV_PATH]: inventoryText(snap.inv) }, `Update inventory: ${applied} edited cell${applied === 1 ? "" : "s"}`);
    Inventory.clearEdits();
    afterWrite(snap, `Saved ${applied} edited cell${applied === 1 ? "" : "s"} to GitHub.${applied < n ? ` ${n - applied} were for parts no longer in the file.` : ""}`);
  } catch (e) {
    toast(e.status === 422 || e.status === 409 ? "The inventory changed on GitHub at the same moment. Try Save again." : e.message);
  } finally { $("syncSave").disabled = false; }
}

/** Shows what was just saved without waiting for GitHub Pages to redeploy. */
function afterWrite(snap, msg) {
  Inventory.load(snap.inv);
  renderLog(snap.log);
  toast(msg);
}

/* ---------- Product Data: connection and release log ---------- */
function renderLog(log) {
  usageLog = log;
  renderUsage();
  const list = [...(log?.releases || [])].reverse().slice(0, 50);
  $("relLog").innerHTML = list.length
    ? `<div class="tablewrap"><table class="plain"><thead><tr><th>Date</th><th>Action</th><th>Job</th><th>Parts</th><th>By</th><th></th></tr></thead><tbody>${
      list.map(e => `<tr><td>${esc(new Date(e.date).toLocaleString())}</td><td>${esc(e.action)}${e.reversedBy ? " (reversed)" : ""}</td><td>${esc(e.job)}${e.desc ? " · " + esc(e.desc) : ""}</td><td>${e.parts.reduce((n, p) => n + p.qty, 0)}</td><td>${esc(e.user || "")}</td><td>${
        GitHubSync.connected() && e.action === "Release" && !e.reversedBy ? `<button class="btn" data-reverse="${esc(e.id)}">Reverse</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="sub">No jobs released yet.</p>';
}
$("relLog").addEventListener("click", e => { const b = e.target.closest("[data-reverse]"); if (b) reverseRelease(b.dataset.reverse); });

/* ---------- Parts Used tab: totals from releases that weren't reversed ---------- */
let usageLog = null;
/** Monday 00:00 (local) of the week a date falls in. */
function weekStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
const fmtDay = d => d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const weekLabel = t => { const s = new Date(+t), e = new Date(+t); e.setDate(e.getDate() + 6); return `${fmtDay(s)} – ${fmtDay(e)}`; };

function renderUsage() {
  const releases = (usageLog?.releases || []).filter(e => e.action === "Release" && !e.reversedBy);
  const weeks = [...new Set(releases.map(e => +weekStart(e.date)))].sort((a, b) => b - a);

  // Period: past 30 days (default), all time, or one week. Keep the choice if it still exists.
  const sel = $("useWeek"), prev = sel.value || "month";
  sel.innerHTML = `<option value="month">Past month</option><option value="all">All time</option>` +
    weeks.map(t => `<option value="${t}">Week of ${esc(weekLabel(t))}</option>`).join("");
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : "month";

  const cat = $("useCat"), prevCat = cat.value;
  cat.innerHTML = `<option value="">All categories</option>` + [...RELEASE_CATEGORIES.map(c => c[0]), "Other"].map(c => `<option>${esc(c)}</option>`).join("");
  cat.value = prevCat;

  const monthAgo = Date.now() - 30 * 864e5;
  const inPeriod = sel.value === "all" ? releases
    : sel.value === "month" ? releases.filter(e => +new Date(e.date) >= monthAgo)
    : releases.filter(e => +weekStart(e.date) === +sel.value);
  const q = $("useSearch").value.trim().toLowerCase();

  // Releases made before hardware was logged only have their box parts (e.parts).
  const tally = new Map(); // partNo -> { description, hardware, qty, jobs }
  for (const e of inPeriod) for (const p of e.used || e.parts) {
    const t = tally.get(p.partNo) || { description: p.description || "", hardware: !!p.hardware, qty: 0, jobs: new Set() };
    t.qty += p.qty; t.jobs.add(e.job);
    tally.set(p.partNo, t);
  }
  const all = [...tally].map(([partNo, t]) => ({ partNo, category: releaseCategory(partNo) || "Other", ...t }))
    .filter(r => !q || r.partNo.toLowerCase().includes(q) || r.description.toLowerCase().includes(q));
  const order = c => { const i = RELEASE_CATEGORIES.findIndex(x => x[0] === c); return i < 0 ? 99 : i; };
  const box = all.filter(r => !r.hardware && (!cat.value || r.category === cat.value))
    .sort((a, b) => order(a.category) - order(b.category) || a.partNo.localeCompare(b.partNo));
  const hw = all.filter(r => r.hardware).sort((a, b) => a.partNo.localeCompare(b.partNo));

  const sum = rs => rs.reduce((n, r) => n + r.qty, 0);
  const table = (rs, first, firstOf, empty) => rs.length
    ? `<div class="tablewrap"><table class="plain"><thead><tr><th>${first}</th><th>Part Number</th><th>Qty Used</th><th>Jobs</th></tr></thead><tbody>${
      rs.map(r => `<tr><td>${esc(firstOf(r))}</td><td>${esc(r.partNo)}</td><td>${r.qty}</td><td>${r.jobs.size}</td></tr>`).join("")
    }</tbody><tfoot><tr><th colspan="2">Total</th><th>${sum(rs)}</th><th></th></tr></tfoot></table></div>`
    : `<p class="sub">${empty}</p>`;

  const period = sel.value === "all" ? "" : sel.value === "month" ? " in the past month" : " that week";
  $("useSub").textContent = releases.length
    ? `${inPeriod.length} released job${inPeriod.length === 1 ? "" : "s"}${period}. Reversed releases are left out.`
    : "No jobs released yet.";
  const none = releases.length ? "No parts match." : "Released jobs will show up here.";
  $("useBody").innerHTML = table(box, "Category", r => r.category, none);
  $("useHw").innerHTML = table(hw, "Description", r => r.description, inPeriod.length && !inPeriod.some(e => e.used) ? "These releases were made before hardware was logged." : none);

  // Totals per week, newest first.
  $("useWeeks").innerHTML = weeks.length
    ? `<div class="tablewrap"><table class="plain"><thead><tr><th>Week</th><th>Jobs</th><th>Box Parts</th><th>Hardware</th></tr></thead><tbody>${
      weeks.map(t => {
        const ps = releases.filter(e => +weekStart(e.date) === t).flatMap(e => (e.used || e.parts).map(p => ({ ...p, job: e.job })));
        const jobs = new Set(ps.map(p => p.job)).size, qty = hw => ps.filter(p => !!p.hardware === hw).reduce((n, p) => n + p.qty, 0);
        return `<tr><td><a href="#parts-used" data-week="${t}">${esc(weekLabel(t))}</a></td><td>${jobs}</td><td>${qty(false)}</td><td>${qty(true)}</td></tr>`;
      }).join("")}</tbody></table></div>`
    : '<p class="sub">No weeks yet.</p>';
}
["useWeek", "useCat"].forEach(id => $(id).addEventListener("change", renderUsage));
$("useSearch").addEventListener("input", renderUsage);
$("useWeeks").addEventListener("click", e => { const a = e.target.closest("[data-week]"); if (a) { e.preventDefault(); $("useWeek").value = a.dataset.week; renderUsage(); } });

async function loadLog() {
  try {
    if (GitHubSync.connected()) { renderLog((await GitHubSync.snapshot()).log); return; }
    const r = await fetch(`${LOG_PATH}?t=${Date.now()}`, { cache: "no-store" });
    renderLog(r.ok ? await r.json() : null);
  } catch (e) { renderLog(null); }
}

function renderSync() {
  const on = GitHubSync.connected(), c = GitHubSync.cfg;
  $("syncOff").hidden = on;
  $("syncOn").hidden = !on;
  $("releaseJob").hidden = !on;
  if (on) $("syncWho").textContent = `Connected as ${c.user} to ${c.repo} (${c.branch}). Releases and saved edits go straight to GitHub.`;
  else if (!$("syncRepo").value) $("syncRepo").value = GitHubSync.guessRepo();
  if (Inventory.data) Inventory.render(); // cells are editable only when connected
}
$("syncConnect").onclick = async () => {
  const repo = $("syncRepo").value, token = $("syncToken").value.trim();
  if (!repo.includes("/") || !token) { toast("Enter the repo as owner/repo and paste your token."); return; }
  $("syncConnect").disabled = true;
  try { await GitHubSync.connect(repo, token); $("syncToken").value = ""; renderSync(); loadInventory(); loadLog(); toast("Connected to GitHub."); }
  catch (e) { toast(e.message); }
  finally { $("syncConnect").disabled = false; }
};
$("syncRemove").onclick = () => {
  if (!confirm("Remove the GitHub token from this browser? You'll need to paste it again to release jobs or save edits.")) return;
  GitHubSync.disconnect(); renderSync(); loadLog();
};
$("syncSave").onclick = saveEdits;
$("releaseJob").onclick = releaseJob;
