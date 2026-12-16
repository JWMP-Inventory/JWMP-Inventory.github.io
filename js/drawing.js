/* ---------- Cabinet drawings: SVG pictures drawn from a cabinet's size and fronts (not wired into the site yet) ----------
 * drawCabinet({ w, h, d, rows, legs, wall }) returns an SVG string. Sizes are in inches, drawn at 10 px per inch.
 *   w, h, d: box width, box height (without legs), depth
 *   rows: fronts from top to bottom, e.g. [{ h: 7.5, cols: [{ kind: "drawer" }] }, { h: 22.5, cols: [{ kind: "door", swing: "L" }] }]
 *         kind: "door" (swing "L" or "R"), "drawer", "false" (false drawer front, no handle), "open" (no front)
 *         handle: false on a column leaves its handle off (No handles / Integrated).
 *   legs: number of front legs (0 for wall cabinets). wall: handles at the bottom of the doors.
 */
function drawCabinet({ w, h, d, rows, legs = 2, wall = false, headerChannel = false }) {
  const S = 10, INK = "#3a3f45", FRONT = "#f6f7f8", SIDE = "#e6e9ec", TOP = "#f0f2f4";
  const dx = d * 4.2, dy = d * 2.4, LEG = legs ? 30 : 0, pad = 14;
  const W = w * S, H = h * S, x0 = pad, y0 = pad + dy;
  const out = [];
  const rect = (x, y, rw, rh, fill, extra = "") => `<rect x="${x}" y="${y}" width="${rw}" height="${rh}" fill="${fill}" ${extra}/>`;
  const leg = (x, y) => `<g transform="translate(${x} ${y})">${rect(0, 0, 15, LEG, FRONT)}<polygon points="15,0 20,0 20,${LEG - 2} 15,${LEG}" fill="${SIDE}"/>`
    + `<circle cx="7.5" cy="8" r="1.3" fill="${INK}" stroke="none"/><circle cx="7.5" cy="17" r="1.3" fill="${INK}" stroke="none"/></g>`;

  if (legs) out.push(`<ellipse cx="${x0 + (W + dx) / 2}" cy="${y0 + H + LEG - 2}" rx="${(W + dx) * 0.45}" ry="8" fill="#000" opacity=".12" filter="url(#soft)"/>`);
  out.push(`<g stroke="${INK}" stroke-width="1" stroke-linejoin="round">`);
  if (legs) out.push(leg(x0 + W + dx * 0.46, y0 + H - dy * 0.88)); // back leg, top hidden behind the side
  // Points on the top plane (u across the width in px, t from front 0 to back 1) and on the right side (t, z down from the top).
  const P = (u, t) => `${x0 + u + t * dx},${y0 - t * dy}`;
  const Q = (t, z) => `${x0 + W + t * dx},${y0 - t * dy + z}`;
  const poly = (pts, fill, extra = "") => `<polygon points="${pts.join(" ")}" fill="${fill}" ${extra}/>`;

  // Open top: header frame (1.5" rails) around an opening that shows the inside left wall and back panel.
  const tr = 1.5 / d, ur = 15, open = [[ur, tr], [W - ur, tr], [W - ur, 1 - tr], [ur, 1 - tr]];
  const [fl, fr, br, bl] = open.map(([u, t]) => [x0 + u + t * dx, y0 - t * dy]);
  out.push(poly([P(0, 0), P(W, 0), P(W, 1), P(0, 1)], TOP));
  out.push(poly([`${bl[0]},${fl[1]}`, bl.join(), br.join(), fr.join()], "#dde1e5", 'stroke-width=".8"')); // back panel, inside
  out.push(poly([fl.join(), bl.join(), `${bl[0]},${fl[1]}`], "#eef0f2", 'stroke-width=".8"'));       // left wall, inside
  // Header channel: a 2.5" channel from the front rail to the back rail, across the middle of the opening.
  if (headerChannel) {
    const c = W / 2, hw = 12.5;
    out.push(poly([P(c - hw, tr * 0.5), P(c + hw, tr * 0.5), P(c + hw, 1 - tr * 0.5), P(c - hw, 1 - tr * 0.5)], TOP, 'stroke-width=".9"'));
    out.push(`<line x1="${x0 + c + tr * 0.5 * dx}" y1="${y0 - tr * 0.5 * dy}" x2="${x0 + c + (1 - tr * 0.5) * dx}" y2="${y0 - (1 - tr * 0.5) * dy}" stroke-width=".8"/>`);
  }
  // Slots in the header rails.
  const slot = (u, t, len) => `<line x1="${x0 + u + t * dx}" y1="${y0 - t * dy}" x2="${x0 + u + (t + len) * dx}" y2="${y0 - (t + len) * dy}" stroke-width="2.2" stroke-linecap="round" stroke="#a3a9b0"/>`;
  for (let t = 0.2; t < 0.8; t += 0.22) out.push(slot(ur / 2, t, 0.1));
  for (let u = W * 0.2; u < W * 0.8; u += W * 0.25) out.push(`<line x1="${x0 + u + (1 - tr / 2) * dx}" y1="${y0 - (1 - tr / 2) * dy}" x2="${x0 + u + 22 + (1 - tr / 2) * dx}" y2="${y0 - (1 - tr / 2) * dy}" stroke-width="2.2" stroke-linecap="round" stroke="#a3a9b0"/>`);

  // Exposed side: hinge channel strip at the front, side panel, floor channel along the bottom.
  const fc = legs ? 20 : 0, hc = 2 / d;
  const rail = 15, rc = 1.5 / d;
  out.push(poly([Q(0, 0), Q(1, 0), Q(1, H), Q(0, H)], SIDE));
  // recessed gap behind the front hinge channel, then the channel itself
  out.push(poly([Q(hc, rail), Q(hc + 0.035, rail), Q(hc + 0.035, H - fc), Q(hc, H - fc)], "#cdd2d7", 'stroke="none"'));
  out.push(poly([Q(0, 0), Q(hc, 0), Q(hc, H - fc), Q(0, H - fc)], "#f1f3f5", 'stroke-width=".8"'));
  // rear channel and the header rail along the top of the side
  out.push(poly([Q(1 - rc, rail), Q(1, rail), Q(1, H - fc), Q(1 - rc, H - fc)], "#eef0f2", 'stroke-width=".8"'));
  out.push(poly([Q(hc, 0), Q(1, 0), Q(1, rail), Q(hc, rail)], "#eef0f2", 'stroke-width=".8"'));
  for (let t = 0.2; t < 0.85; t += 0.2) out.push(`<line x1="${x0 + W + t * dx}" y1="${y0 - t * dy + rail / 2}" x2="${x0 + W + (t + 0.1) * dx}" y2="${y0 - (t + 0.1) * dy + rail / 2}" stroke-width="2.2" stroke-linecap="round" stroke="#a3a9b0"/>`);
  if (fc) {
    out.push(poly([Q(0, H - fc), Q(1, H - fc), Q(1, H), Q(0, H)], "#eef0f2", 'stroke-width=".8"'));
    for (let t = 0.15; t < 0.9; t += 0.24) out.push(`<line x1="${x0 + W + t * dx}" y1="${y0 - t * dy + H - fc / 2}" x2="${x0 + W + (t + 0.12) * dx}" y2="${y0 - (t + 0.12) * dy + H - fc / 2}" stroke-width="2.2" stroke-linecap="round" stroke="#a3a9b0"/>`);
  }
  // A few mounting holes on the side panel, near the back.
  for (const z of [0.15, 0.45, 0.78]) out.push(`<circle cx="${x0 + W + 0.88 * dx}" cy="${y0 - 0.9 * dy + H * z}" r="1.4" fill="${INK}" stroke="none"/>`);
  out.push(rect(x0, y0, W, H, INK)); // shows through the gaps between fronts

  let y = y0;
  for (const row of rows) {
    const rh = row.h * S, cw = W / row.cols.length;
    row.cols.forEach((c, i) => {
      const x = x0 + i * cw;
      if (c.kind === "open") { out.push(rect(x + 1, y + 1, cw - 2, rh - 2, "#e2e5e8", 'stroke="none"')); return; }
      out.push(rect(x + 1, y + 1, cw - 2, rh - 2, FRONT, 'rx="1" stroke="none"'));
      if (c.handle === false || c.kind === "false") return;
      if (c.kind === "drawer") { // 6" bar, centered
        const bw = Math.min(60, cw * 0.5);
        out.push(rect(x + (cw - bw) / 2, y + Math.min(rh / 2, 22) - 2, bw, 4, INK, 'rx="2" stroke="none"'));
      } else { // door: 6" bar on the latch side, near the top (bottom on wall cabinets)
        const bx = c.swing === "L" ? x + cw - 18 : x + 14, bh = Math.min(60, rh * 0.4);
        out.push(rect(bx, wall ? y + rh - 12 - bh : y + 10, 4, bh, INK, 'rx="2" stroke="none"'));
      }
    });
    y += rh;
  }
  if (legs) { // front legs: one near each corner, plus any middle ones spread evenly
    for (let i = 0; i < legs; i++) out.push(leg(x0 + 8 + (W - 31) * (i / (legs - 1)), y0 + H));
  }
  out.push(`</g><line x1="${x0 + 1}" y1="${y0 + 0.5}" x2="${x0 + W - 1}" y2="${y0 + 0.5}" stroke="#fff"/>`);

  const vw = W + dx + pad * 2, vh = dy + H + LEG + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}">`
    + `<defs><filter id="soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6"/></filter></defs>`
    + out.join("") + `</svg>`;
}
