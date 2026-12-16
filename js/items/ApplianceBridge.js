// Appliance bridge kit: not a cabinet, but ordered as a line like one.
// SKU: APK[width]_[depth]_[kind], e.g. APK24_32_2CAB. Kinds:
//   2CAB = between 2 cabinets, 2CSP = between 2 countertop support panels, 1CAB = between 1 cabinet and 1 support panel.
class ApplianceBridge extends Item {
  static type = "appliance-bridge";
  static label = "Appliance Bridge Kit";
  static noSheet = true; // no printed BOM page; parts still go in the consolidated list

  static KINDS = {
    "Between 2 Cabinets": "2CAB",
    "Between 2 Support Panels": "2CSP",
    "Between 1 Cabinet and 1 Support Panel": "1CAB",
  };

  fields() {
    return {
      ...super.fields(),
      location: NONE,
      subtype: selectField(Object.keys(ApplianceBridge.KINDS), { default: "Between 2 Cabinets" }),
      width: numberField({ min: 1, step: 1, placeholder: "in" }),
      depth: numberField({ min: 1, step: 1, placeholder: "in" }),
      height: NONE,
      door: NONE,
      noHandles: NONE,
      finish: NONE,
    };
  }

  static fromSku(sku) {
    const m = sku.trim().match(/^(?:\d+-\d{3}SS-)?APK(\d+)_(\d+)_(2CAB|2CSP|1CAB)$/i);
    if (!m) return null;
    return { subtype: keyOf(ApplianceBridge.KINDS, m[3].toUpperCase()), width: +m[1], depth: +m[2] };
  }

  kind() {
    return ApplianceBridge.KINDS[this.subtype];
  }

  sku() {
    return this.width && this.depth ? `APK${this.width}_${this.depth}_${this.kind()}` : "";
  }

  defaultImage() {
    return [`APK-${this.kind()}`, "APK"];
  }

  parts() {
    const w = this.width, d = this.depth, kind = this.kind();
    // Top bridge: TABT between 2 cabinets, TABA between 2 support panels, TABTA for 1 of each.
    const top = { "2CAB": `${d}TABT`, "2CSP": `${d}TABA`, "1CAB": `${d}TABTA` }[kind];
    const skins = { "2CAB": 2, "2CSP": 0, "1CAB": 1 }[kind]; // one side skin per cabinet side
    return inAssembly("Appliance Bridge Kit", [
      part(`${w}x${top}`, "Top Appliance Bridge"),
      part(`${w}x34RAB`, "Rear Appliance Bridge"),
      ...(skins ? [part("PDSS-5", "Partial Depth Side Skin", skins)] : []),
    ]);
  }
}
