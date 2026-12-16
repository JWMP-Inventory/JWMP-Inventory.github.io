/* ---------- Copy DXFs: copies each consolidated part's DXF into a folder named for the job ----------
 * Uses the browser's File System Access API (Chrome / Edge only). The two chosen folders are remembered in
 * this browser (IndexedDB); the browser asks again for permission to use them once per visit.
 * Each part's DXF is found anywhere under the DXF folder by file name (part number + .dxf, any case) and
 * copied as QTY[qty]-[part number].dxf into [destination]/[job number]/.
 */
const DxfCopy = {
  src: null, // DXF folder handle
  dst: null, // folder the job folders go in

  db(mode, fn) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("bom-files", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("handles");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction("handles", mode), req = fn(tx.objectStore("handles"));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
      };
    });
  },

  async loadSaved() {
    try {
      this.src = this.src || await this.db("readonly", s => s.get("dxfSrc")) || null;
      this.dst = this.dst || await this.db("readonly", s => s.get("dxfDst")) || null;
      this.pdfSrc = this.pdfSrc || await this.db("readonly", s => s.get("pdfSrc")) || null;
    } catch (e) { /* nothing saved */ }
  },

  /** which: "src" (DXF folder), "pdfSrc" (label PDF folder) or "dst" (where job folders go). */
  async pick(which) {
    const key = { src: "dxfSrc", dst: "dxfDst", pdfSrc: "pdfSrc" }[which];
    try {
      const h = await showDirectoryPicker({ id: { src: "dxf-src", dst: "dxf-dst", pdfSrc: "pdf-src" }[which], mode: which === "dst" ? "readwrite" : "read" });
      this[which] = h;
      await this.db("readwrite", s => s.put(h, key));
      this.showFolders();
    } catch (e) { if (e.name !== "AbortError") toast(e.message); }
  },

  /** Steps ticked: DXF copy and/or label combine. */
  doDxf() { return $("dxfDoDxf").checked; },
  doPdf() { return $("dxfDoPdf").checked; },
  /** Ready when at least one step is ticked and every ticked step (and the save folder) has its folder. */
  ready() {
    return !!this.dst && (this.doDxf() || this.doPdf()) && (!this.doDxf() || !!this.src) && (!this.doPdf() || !!this.pdfSrc);
  },

  showFolders() {
    $("dxfSrcName").textContent = this.src ? this.src.name : "Not chosen";
    $("pdfSrcName").textContent = this.pdfSrc ? this.pdfSrc.name : "Not chosen";
    $("dxfDstName").textContent = this.dst ? this.dst.name : "Not chosen";
    $("dxfGo").disabled = !this.ready();
    if (this.run) this.count();
  },

  async allowed(h, mode) {
    return (await h.queryPermission({ mode })) === "granted" || (await h.requestPermission({ mode })) === "granted";
  },

  /** Every file with this extension (/\.dxf$/i or /\.pdf$/i) under the folder, by lower-case name without the extension. The first one found wins. */
  async scan(dir, ext, map = new Map(), progress = () => {}) {
    for await (const [name, h] of dir.entries()) {
      if (h.kind === "directory") await this.scan(h, ext, map, progress);
      else if (ext.test(name)) {
        const key = name.slice(0, -4).toLowerCase();
        if (!map.has(key)) map.set(key, h);
        progress(map.size);
      }
    }
    return map;
  },

  /** run: { job, tally, label } — the folder name, the parts ({ partNo, qty, description, hardware }), and what the list is. */
  async open(run = lastRun) {
    if (!run) { toast("Generate BOMs first (and again after any change)."); return; }
    if (!window.showDirectoryPicker) { toast("Copying files needs Chrome or Edge."); return; }
    await this.loadSaved();
    // Hardware (rivnuts, screws, hinges...) has no DXFs or labels, so it's left out.
    this.run = { ...run, tally: run.tally.filter(p => !p.hardware) };
    const { job, tally } = this.run;
    $("dxfSub").textContent = `${run.label || `Job ${job}: ${tally.length} part numbers on the consolidated list (hardware left out).`} `
      + `Into a folder named ${job}: each DXF is copied as QTY[qty]-[part number].dxf, and each part's label PDF (part number.pdf) is added once per part made to ${job} LABELS.pdf. Files there with the same name are replaced.`;
    $("dxfBody").innerHTML = "";
    $("dxfGo").hidden = false;
    // Which steps to run is remembered in this browser.
    const steps = JSON.parse(localStorage.getItem("bom-copy-steps") || '{"dxf":true,"pdf":true}');
    $("dxfDoDxf").checked = steps.dxf; $("dxfDoPdf").checked = steps.pdf;
    document.querySelectorAll(".dxf-folders").forEach(d => (d.hidden = false));
    // Manual part list: every part ticked to start.
    $("dxfManual").checked = false;
    $("dxfManual").parentElement.hidden = false;
    $("dxfPick").hidden = true;
    $("dxfFilter").value = "";
    $("dxfList").innerHTML = tally.map((p, i) =>
      `<tr data-part="${esc(p.partNo.toLowerCase())}"><td><input type="checkbox" data-i="${i}" checked aria-label="Copy ${esc(p.partNo)}"></td><td><input type="checkbox" class="dxf-list" data-l="${i}" aria-label="Put ${esc(p.partNo)} on the not copied list"></td><td><input type="checkbox" data-s="${i}" aria-label="${esc(p.partNo)} is stock: skip it"></td><td>${esc(p.partNo)}</td><td>${p.qty}</td><td>${esc(p.description || "")}</td></tr>`).join("");
    this.count();
    this.showFolders();
    $("dxfDlg").showModal();
  },

  /** Ticked rows, or every part when manual choosing is off. */
  chosen() {
    const { tally } = this.run;
    if (!$("dxfManual").checked) return tally;
    return [...$("dxfList").querySelectorAll("input[data-i]:checked")].map(c => tally[+c.dataset.i]);
  },

  /** Parts ticked to go on NOT COPIED.txt instead of being copied (manual mode only). */
  listed() {
    if (!$("dxfManual").checked) return [];
    return [...$("dxfList").querySelectorAll("input[data-l]:checked")].map(c => this.run.tally[+c.dataset.l]);
  },

  count() {
    const n = $("dxfList").querySelectorAll("input[data-i]:checked").length + $("dxfList").querySelectorAll("input[data-l]:checked").length;
    const stock = $("dxfList").querySelectorAll("input[data-s]:checked").length;
    $("dxfCount").textContent = `${n} of ${this.run.tally.length} selected${stock ? `, ${stock} stock` : ""}`;
    if (!$("dxfManual").checked) return;
    $("dxfGo").disabled = !this.ready() || !n;
  },

  /** pdf-lib (for combining PDFs) is loaded the first time it's needed. */
  loadPdfLib() {
    if (window.PDFLib) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("Couldn't load the PDF tool (pdf-lib). Check the internet connection."));
      document.head.append(s);
    });
  },

  /** Writes the lines right-aligned in the top right corner of the page as it's viewed (allowing for rotated pages). */
  stamp(page, font, lines) {
    const box = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360;
    const side = rot === 90 || rot === 270, vw = side ? box.height : box.width, vh = side ? box.width : box.height;
    const size = Math.max(6, Math.min(10, Math.min(vw, vh) / 18)), margin = size * 0.8;
    lines.forEach((text, i) => {
      const vx = vw - margin - font.widthOfTextAtSize(text, size), vy = vh - margin - size * (i + 1) - size * 0.2 * i;
      const [x, y] = rot === 90 ? [box.width - vy, vx] : rot === 180 ? [box.width - vx, box.height - vy]
        : rot === 270 ? [vy, box.height - vx] : [vx, vy];
      page.drawText(text, { x: box.x + x, y: box.y + y, size, font, color: PDFLib.rgb(0, 0, 0), rotate: PDFLib.degrees(rot) });
    });
  },

  async copy() {
    const pdfStep = this.doPdf();
    localStorage.setItem("bom-copy-steps", JSON.stringify({ dxf: this.doDxf(), pdf: pdfStep }));
    $("dxfGo").disabled = true;
    try {
      const need = [...(this.doDxf() ? [this.src] : []), ...(pdfStep ? [this.pdfSrc] : [])];
      for (const h of need) if (!(await this.allowed(h, "read"))) { toast("The browser needs permission to use the folders."); return; }
      if (!(await this.allowed(this.dst, "readwrite"))) { toast("The browser needs permission to use the folders."); return; }
      $("dxfBody").innerHTML = '<p class="sub" id="dxfProgress"></p>';
      const folder = await this.dst.getDirectoryHandle(this.run.job.replace(/[\\/:*?"<>|]/g, "-").trim(), { create: true });
      const html = [];
      if (this.doDxf()) html.push(await this.step(false, folder));
      if (pdfStep) html.push(await this.step(true, folder));
      $("dxfBody").innerHTML = `<p>Saved in ${esc(this.dst.name)}/${esc(folder.name)}.</p>` + html.join("");
      $("dxfGo").hidden = true;
      $("dxfPick").hidden = true;
      $("dxfManual").parentElement.hidden = true;
      document.querySelectorAll(".dxf-folders").forEach(d => (d.hidden = true));
    } catch (e) {
      $("dxfBody").innerHTML = `<p class="err">${esc(e.message)}</p>`;
    } finally { $("dxfGo").disabled = !this.ready(); }
  },

  /** One step: copy DXFs (pdf false) or combine label PDFs (pdf true) into the job folder. Returns the results HTML. */
  async step(pdf, folder) {
    const tally = this.chosen(), kind = pdf ? "label PDF" : "DXF";
    $("dxfProgress").textContent = `Searching the ${kind} folder...`;
    if (pdf) await this.loadPdfLib();
    const files = await this.scan(pdf ? this.pdfSrc : this.src, pdf ? /\.pdf$/i : /\.dxf$/i, new Map(),
      n => { $("dxfProgress").textContent = `Searching the ${kind} folder... ${n} found`; });

    {
      const rows = this.listed().map(p => ({ ...p, file: "", problem: "listed manually" }));
      // Labels: one combined PDF, each part's pages repeated once per part made.
      const combined = pdf && await PDFLib.PDFDocument.create(), outName = `${folder.name} LABELS.pdf`;
      const font = pdf && await combined.embedFont(PDFLib.StandardFonts.HelveticaBold);
      for (const p of tally) {
        // Parts not found by their own name are tried once more under another name:
        // finished drawer fronts ULBDRW_..._DF as ULBFD_... without a trailing _0IC (drawer rears _DB are never retried:
        // false and no-handle drawer rears are different parts); drawer box parts ULDRW... with _6IC added;
        // door backs (ULBLD/ULBRD ..._DB_0IC) as _6IC.
        const alt = /^ULBDRW_.*_DB(_|$)/i.test(p.partNo) ? ""
          : /^ULBDRW_/i.test(p.partNo) ? p.partNo.replace(/^ULBDRW_/i, "ULBFD_").replace(/_0IC$/i, "")
          : /^ULDRW/i.test(p.partNo) ? `${p.partNo}_6IC`
          : /^ULB[LR]D.*_DB_0IC$/i.test(p.partNo) ? p.partNo.replace(/_0IC$/i, "_6IC") : "";
        let h = files.get(p.partNo.toLowerCase()), via = "";
        if (!h && alt && (h = files.get(alt.toLowerCase()))) via = ` (from ${alt})`;
        if (!h) { rows.push({ ...p, file: "", problem: `no ${kind}${alt ? ` (also tried ${alt})` : ""}` }); continue; }
        if (pdf) {
          $("dxfProgress").textContent = `Adding ${p.partNo} x${p.qty}...`;
          try {
            const src = await PDFLib.PDFDocument.load(await (await h.getFile()).arrayBuffer(), { ignoreEncryption: true });
            for (let k = 0; k < p.qty; k++) (await combined.copyPages(src, src.getPageIndices())).forEach(pg => {
              combined.addPage(pg);
              this.stamp(pg, font, [`JOB: ${folder.name}`, `QTY: ${k + 1} of ${p.qty}`]);
            });
            rows.push({ ...p, file: `${outName} (x${p.qty})${via}`, problem: "" });
          } catch (e) { rows.push({ ...p, file: "", problem: `bad PDF: ${e.message}` }); }
          continue;
        }
        const name = `QTY${p.qty}-${p.partNo}.dxf`;
        $("dxfProgress").textContent = `Copying ${name}...`;
        try {
          const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
          await out.write(await h.getFile());
          await out.close();
          rows.push({ ...p, file: name + via, problem: "" });
        } catch (e) { rows.push({ ...p, file: name, problem: e.message }); }
      }

      const copied = rows.filter(r => !r.problem).length;
      if (pdf && copied) {
        $("dxfProgress").textContent = `Saving ${outName}...`;
        const out = await (await folder.getFileHandle(outName, { create: true })).createWritable();
        await out.write(await combined.save());
        await out.close();
      }
      rows.sort((a, b) => !!b.problem - !!a.problem); // missing first
      const missed = rows.filter(r => r.problem), listFile = pdf ? "LABELS NOT INCLUDED.txt" : "NOT COPIED.txt";
      if (missed.length) {
        const text = [`Job ${folder.name}: ${missed.length} part(s) ${pdf ? "with no label in the combined PDF" : "with no DXF copied"}`, "",
          ...missed.map(r => `QTY${r.qty}\t${r.partNo}\t${r.description || ""}\t(${r.problem})`)].join("\r\n");
        const out = await (await folder.getFileHandle(listFile, { create: true })).createWritable();
        await out.write(text + "\r\n");
        await out.close();
      }
      return `<h3>${pdf ? "Labels" : "DXFs"}: ${pdf ? (copied ? `${copied} of ${rows.length} parts combined into ${esc(outName)}` : "none found, so no PDF was made") : `${copied} of ${rows.length} copied`}</h3>
        <p class="sub">${missed.length ? `${missed.length} left out (listed in ${listFile}).` : "Nothing left out."}</p>
        <div class="tablewrap"><table class="plain"><thead><tr><th>Part no.</th><th>Qty</th><th>${pdf ? "Result" : "Copied as"}</th></tr></thead><tbody>${
        rows.map(r => `<tr${r.problem ? ' class="bad"' : ""}><td>${esc(r.partNo)}</td><td>${r.qty}</td><td>${esc(r.problem || r.file)}</td></tr>`).join("")}</tbody></table></div>`;
    }
  },
};

$("copyDxf").onclick = () => DxfCopy.open();
$("ftCopyDxf").onclick = () => DxfCopy.open(ftRun());
// Pasted list: "PART QTY", "QTY PART", "QTYn-PART.dxf", tab/comma separated, or just "PART" (qty 1).
const parsePartList = text => {
  const parts = new Map(), bad = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    let qty = null;
    const m = line.match(/^QTY\s*(\d+)\s*[-_ ]\s*(.+)$/i);
    if (m) { qty = +m[1]; line = m[2]; }
    // Tabs/commas separate columns when present; otherwise spaces do (part numbers like "CSP_F_1.5 x 34.5 x 18" keep their spaces).
    const sep = /[\t,;]/.test(line) ? /\s*[\t,;]+\s*/ : /\s+/;
    const toks = line.split(sep).filter(Boolean);
    if (qty === null && toks.length > 1) {
      const num = t => /^x?\d+x?$/i.test(t) ? +t.replace(/x/gi, "") : null;
      if (num(toks[0]) !== null) qty = num(toks.shift());
      else if (num(toks[toks.length - 1]) !== null && !/^x$/i.test(toks[toks.length - 2])) qty = num(toks.pop());
    }
    const partNo = toks.join(" ").replace(/\.(dxf|pdf)$/i, "");
    if (!partNo) { bad.push(raw.trim()); continue; }
    const key = partNo.toLowerCase(), p = parts.get(key);
    if (p) p.qty += qty || 1; else parts.set(key, { partNo, qty: qty || 1, description: "" });
  }
  return { tally: [...parts.values()].filter(p => p.qty > 0), bad };
};
$("pasteList").onclick = () => {
  $("pasteJob").value = $("pasteJob").value || $("jobNo").value.trim();
  $("pasteErr").textContent = "";
  $("pasteDlg").showModal();
};
$("pasteClose").onclick = () => $("pasteDlg").close();
$("pasteGo").onclick = () => {
  const job = $("pasteJob").value.trim(), { tally, bad } = parsePartList($("pasteText").value);
  if (!job) { $("pasteErr").textContent = "Enter a folder name."; return; }
  if (bad.length) { $("pasteErr").textContent = `Couldn't read: ${bad.slice(0, 5).join(" | ")}${bad.length > 5 ? ` (+${bad.length - 5} more)` : ""}`; return; }
  if (!tally.length) { $("pasteErr").textContent = "Paste at least one part."; return; }
  $("pasteDlg").close();
  DxfCopy.open({ job, tally, label: `Pasted list: ${tally.length} part numbers.` });
};
$("dxfDoDxf").onchange =$("dxfDoPdf").onchange = () => DxfCopy.showFolders();
$("dxfSrcPick").onclick = () => DxfCopy.pick("src");
$("pdfSrcPick").onclick = () => DxfCopy.pick("pdfSrc");
$("dxfDstPick").onclick = () => DxfCopy.pick("dst");
$("dxfGo").onclick = () => DxfCopy.copy();
$("dxfClose").onclick = () => $("dxfDlg").close();
$("dxfManual").onchange = () => { $("dxfPick").hidden = !$("dxfManual").checked; DxfCopy.showFolders(); };
// A part is copied, listed or stock: only one box per row.
$("dxfList").onchange = e => {
  const t = e.target;
  if (t.checked) t.closest("tr").querySelectorAll("input").forEach(c => { if (c !== t) c.checked = false; });
  DxfCopy.count();
};
// Select all / none act on the rows the filter shows (the Copy boxes).
const dxfVisible = () => [...$("dxfList").querySelectorAll("tr[data-part]")].filter(r => !r.hidden).map(r => r.querySelector("input"));
$("dxfAll").onclick = () => { dxfVisible().forEach(c => { c.closest("tr").querySelectorAll("input").forEach(o => (o.checked = o === c)); }); DxfCopy.count(); };
$("dxfNone").onclick = () => { dxfVisible().forEach(c => (c.checked = false)); DxfCopy.count(); };
$("dxfFilter").oninput = () => {
  const q = $("dxfFilter").value.trim().toLowerCase();
  $("dxfList").querySelectorAll("tr[data-part]").forEach(r => (r.hidden = !!q && !r.dataset.part.includes(q)));
};
