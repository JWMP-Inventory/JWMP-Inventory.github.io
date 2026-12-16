// Base filler: a single part ordered as a line like a cabinet.
// SKU: BFL[width], e.g. BFL3 (3" wide, for a full height 34.5" cabinet), or BFL[width]x[height], e.g. BFL3x28.
// The SKU is also the part number.
class BaseFiller extends Item {
  static type = "base-filler";
  static label = "Base Filler";
  static noSheet = true; // no printed BOM page; parts still go in the consolidated list

  fields() {
    return {
      ...super.fields(),
      location: NONE,
      width: numberField({ min: 0.25, step: 0.25, placeholder: "in" }),
      depth: NONE,
      height: numberField({ min: 1, step: 0.5, placeholder: "in" }), // cabinet height; 34.5 is left out of the SKU
      door: NONE,
      noHandles: NONE,
      finish: NONE,
    };
  }

  constructor(data = {}) {
    super({ height: 34.5, ...data });
  }

  static fromSku(sku) {
    const m = sku.trim().match(/^(?:\d+-\d{3}SS-)?BFL(\d+(?:\.\d+)?)(?:x(\d+(?:\.\d+)?))?$/i);
    if (!m) return null;
    return { width: +m[1], height: m[2] ? +m[2] : 34.5 };
  }

  sku() {
    if (!this.width) return "";
    return `BFL${this.width}${this.height && this.height !== 34.5 ? `x${this.height}` : ""}`;
  }

  defaultImage() {
    return "BFL";
  }

  parts() {
    return this.sku() ? [part(this.sku(), "Base Filler")] : [];
  }
}
