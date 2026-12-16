// Same options as Base (subtype, swing, widths), plus false drawer fronts.
class SinkBase extends Base {
  static type = "sink-base";
  static label = "Sink Base";

  fields() {
    const single = this.subtype === "Single Door";
    return {
      ...super.fields(),
      shelves: selectField(SHELF_COUNTS, { default: 0 }),
      // Sink bases never get functional drawers, only false drawer fronts (2 side by side on double doors).
      drawer: drawerField(["None", "False Quarter Drawer", "False Third Drawer", ...(single ? [] : ["2 False Quarter Drawers"])]),
    };
  }

  static skuKind = "SB"; // FHSB / AHSB; otherwise the same SKU format as Base

  // A sink base SKU with a functional drawer (e.g. -1QDR) isn't valid.
  static fromSku(sku) {
    const r = super.fromSku(sku);
    return r && (r.drawer === "None" || r.drawer.includes("False")) ? r : null;
  }

  defaultImage() {
    // Single door (9-24"): the FHB21 1 door picture for the swing, whatever the drawer.
    if (this.subtype === "Single Door") return this.swing ? `FHB21-1D-${this.swing[0]}` : "";
    // 2 door: with a false drawer, or full height with no drawer.
    if (this.falseDrawers().length) return "DEFAULT-BASE-2D-1FQDR";
    return this.drawer === "None" && this.height === 34.5 ? "2D-FHSB" : "";
  }

  // Same parts as Base, minus the pilasters and header channel.
  parts() {
    return super.parts().filter(p => !/^RPP_(28|30)_/.test(p.partNo) && !p.partNo.startsWith("HECH_"));
  }
}
