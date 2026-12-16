// Countertop support panel: an assembly ordered as a line like a cabinet.
// SKU: CSP_[thickness]_[height][depth], e.g. CSP_1.5_3418 = 1.5" thick, 34.5" high, 18" deep.
// The SKU height is 34 for full height (34.5), 30 for ADA and 32 for Old ADA (32.5). Thickness is shown as the width.
class CountertopSupportPanel extends Item {
  static type = "countertop-support-panel";
  static label = "Countertop Support Panel";
  static noSheet = true; // no printed BOM page; parts still go in the consolidated list

  fields() {
    return {
      ...super.fields(),
      location: NONE,
      width: numberField({ min: 0.25, step: 0.25, placeholder: "thick" }), // panel thickness
      depth: numberField({ min: 1, step: 1, placeholder: "in" }),
      door: NONE,
      noHandles: NONE,
      finish: NONE,
    };
  }

  static fromSku(sku) {
    const m = sku.trim().match(/^(?:\d+-\d{3}SS-)?CSP_(\d+(?:\.\d+)?)_(\d\d)(\d+)$/i);
    if (!m) return null;
    return { width: +m[1], height: { 34: 34.5, 32: 32.5 }[m[2]] || +m[2], depth: +m[3] };
  }

  sku() {
    return this.width && this.depth && this.height ? `CSP_${this.width}_${Math.floor(this.height)}${this.depth}` : "";
  }

  defaultImage() {
    return "CSP";
  }

  parts() {
    const t = this.width, h = this.height, d = this.depth;
    return inAssembly("Countertop Support Panel", [
      part(`CSP_F_${t}x${h}x${d}`, "CSP Front"),
      part(`CSP_DB_${t}x${h}x${d}`, "CSP Back"),
      part(`CSP_FLCH_${t}x${h}x${d}`, "Floor Channel"),
      part(`CSP_TPCH_${t}x${h}x${d}`, "Top Channel"),
      part(`CSP_VCH_${t}x${h}`, "Vertical Channel"),
      part(`CSP_SCH_${t}x${h}`, "Support Channel", 2),
    ]);
  }
}
