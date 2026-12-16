/* ---------- FT BOMs tab: box-part BOMs for 4 fixed Base cabinet sizes ---------- */
const FT_TYPES = [
  { width: 18, depth: 24 }, { width: 18, depth: 28 },
  { width: 36, depth: 24 }, { width: 36, depth: 28 },
];
// Only these parts are kept: Floor, Header, Back, Sides, Floor Channels, Header Channel.
// Base.parts() already leaves out the header channel below 24" wide, so only the 36" cabinets get one.
const FT_PARTS = /^(FL_|HE_|BA_|[LR]HS_|HECH_)|FLCH/;

function ftItem({ width, depth }) {
  return ItemRegistry.create({
    type: "base", location: "Indoor", height: 34.5, width, depth,
    subtype: width === 36 ? "Double Door" : "Single Door", swing: width === 36 ? "" : "Left",
  });
}

let ftSel = 0;
function renderFt() {
  const t = FT_TYPES[ftSel];
  $("ftType").innerHTML = FT_TYPES.map((x, i) =>
    `<button class="btn${i === ftSel ? " primary" : ""}" data-ft="${i}" aria-pressed="${i === ftSel}">${x.width}" x ${x.depth}"</button>`).join(" ");
  const item = ftItem(t);
  // FT picture by width (images/FT-18W.png / FT-36W.png), then the usual Base pictures.
  const baseImages = [item.defaultImage()].flat();
  item.defaultImage = () => [`FT-${t.width}W`, ...baseImages];
  const parts = item.parts().filter(p => FT_PARTS.test(p.partNo));
  // Same sheet as Print BOMs, with the FT size in place of the job tag and line text.
  $("ftBody").innerHTML = sheetHTML({ item, line: 1, parts }, "", 1, 1, 1, parts, "BILL OF MATERIAL",
    { tag: `FT ${t.width}x${t.depth}`, info: `<b>FT BOM</b><br>${t.width}" x ${t.depth}" Base, box parts only` });
  fitSheets();
}
/** The selected FT BOM for Copy DXFs: quantities times the Qty box, into a folder named by the job number (or FT-18x24 etc.). */
function ftRun() {
  const t = FT_TYPES[ftSel], qty = Math.max(1, Math.floor(+$("ftQty").value) || 1);
  const size = `${t.width}x${t.depth}`, job = $("ftJob").value.trim() || `FT-${size}`;
  const tally = ftItem(t).parts().filter(p => FT_PARTS.test(p.partNo)).map(p => ({ ...p, qty: p.qty * qty }));
  return { job, tally, label: `FT ${size} x ${qty}: ${tally.length} part numbers.` };
}
$("ftType").addEventListener("click", e => { const b = e.target.closest("[data-ft]"); if (b) { ftSel = +b.dataset.ft; renderFt(); } });
$("ftPrint").onclick = () => { document.body.classList.add("print-ft"); fitSheets(); print(); };
addEventListener("afterprint", () => document.body.classList.remove("print-ft"));
addEventListener("hashchange", () => { if (location.hash === "#ft-boms") renderFt(); }); // re-render for the weight once the inventory has loaded
renderFt();
