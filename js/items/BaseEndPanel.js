// Base end panel: a single part ordered as a line like a cabinet. Always full height for now.
// SKU: BEP[width]-[depth], e.g. BEP1-24. The part number (and DXF name) adds an underscore: BEP_1-24.
class BaseEndPanel extends Item {
  static type = "base-end-panel";
  static label = "Base End Panel";
  static noSheet = true; // no printed BOM page; parts still go in the consolidated list

  fields() {
    return {
      ...super.fields(),
      location: NONE,
      width: numberField({ min: 0.25, step: 0.25, placeholder: "in" }),
      depth: numberField({ min: 1, step: 1, placeholder: "in" }),
      height: selectField([34.5], { default: 34.5 }),
      door: NONE,
      noHandles: NONE,
      finish: NONE,
    };
  }

  static fromSku(sku) {
    const m = sku.trim().match(/^(?:\d+-\d{3}SS-)?BEP(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/i);
    return m ? { width: +m[1], depth: +m[2] } : null;
  }

  sku() {
    return this.width && this.depth ? `BEP${this.width}-${this.depth}` : "";
  }

  defaultImage() {
    return "BEP";
  }

  parts() {
    return this.sku() ? [part(`BEP_${this.width}-${this.depth}`, "Base End Panel")] : [];
  }
}
