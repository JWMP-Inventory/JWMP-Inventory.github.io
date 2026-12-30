// Same door subtype, swing, widths and door logic as Base; its own box parts and a custom height.
class WallCabinet extends Base {
  static type = "wall-cabinet";
  static label = "Wall Cabinet";

  fields() {
    return {
      ...super.fields(),
      drawer: NONE,
      floorBracket: NONE,
      depth: selectField(WALL_DEPTHS, { default: 13 }),
      height: numberField({ min: 1, step: 0.5, placeholder: "in" }), // custom height
    };
  }

  // SKU: [location]-304SS-W[width][height]-[1D|2D]-[depth][-swing, single door only], e.g. 1100-304SS-W1830-1D-24-L
  // The older order with the swing before the depth (W1830-1D-L-24) is also read.
  static fromSku(sku) {
    const m = sku.match(/^(\d+)-304SS-W(\d{2})(\d{2,}(?:\.\d+)?)-([12])D(?:-([LR])-(\d+)|-(\d+)(?:-([LR]))?)$/);
    if (!m) return null;
    // The swing may come after or before the depth; 2 doors have none.
    const [, loc, width, height, doors, swingFirst, depthLast, depthFirst, swingLast] = m;
    const swing = swingFirst || swingLast, depth = depthLast || depthFirst;
    return {
      location: keyOf(LOCATION_CODES, loc),
      subtype: doors === "1" ? "Single Door" : "Double Door",
      swing: { L: "Left", R: "Right" }[swing] || "",
      width: +width, height: +height, depth: +depth,
    };
  }

  // Most specific first; BASE-WALL is the catch-all. Add width/height pictures to the list ahead of it.
  defaultImage() {
    const s = this.swing[0], single = this.subtype === "Single Door" && s;
    // Short and wide (15" high or less, 18-24" wide): WALL-WIDE-1D-L / -R.
    const wide = single && this.height !== "" && this.height <= 15 && this.width >= 18 && this.width <= 24 ? [`WALL-WIDE-1D-${s}`] : [];
    // 2 door, 21" high or less, 27" wide or more: WALL-SHORT-WIDE.
    const shortWide = this.subtype === "Double Door" && this.height !== "" && this.height <= 21 && this.width >= 27 ? ["WALL-SHORT-WIDE"] : [];
    return [...wide, ...shortWide, ...(single ? [`WALL-1D-${s}`] : []), "BASE-WALL"];
  }

  sku() {
    const single = this.subtype === "Single Door";
    return [
      LOCATION_CODES[this.location], this.steel,
      `W${String(this.width).padStart(2, "0")}${String(this.height).padStart(2, "0")}`,
      single ? "1D" : "2D", this.depth, single && this.swing[0],
    ].filter(Boolean).join("-");
  }

  parts() {
    const { depth: d, height: h } = this, w = pad2(this.width);
    return [
      ...inAssembly("Box Assembly", [
        part(`WBA_${w}_${h}`, "Back"),
        part(`LHS_${d}_${h}`, "Left Side"),
        part(`RHS_${d}_${h}`, "Right Side"),
        part(`FL_${w}_${d}`, "Floor"),
        part(`HE_${w}_${d}`, "Header"),
        part(`LRCV_${w}_${d}`, "Lower Cover"),
        ...(+d === 24 ? [part(`PTOP_${w}_${d}`, "PTOP")] : []), // 24" deep only
        ...this.hingeChannelParts(h),
      ]),
      // Shelves only; wall cabinets have no pilasters or shelf brackets.
      ...(this.shelves > 0 ? inAssembly("Shelves", [part(`USH_${w}_${d}`, "Wall Shelf", this.shelves, "505")]) : []),
      ...this.allDoorParts(),
      ...this.hardwareParts(), // no floor channels, so no legs
    ];
  }

  /**
   * Estimated weight (lbs) of a box part with no inventory weight, scaled from the Base box parts' inventory weights:
   * backs ~0.0131 lb/sq in, sides ~0.0128, floors 0.9 + 0.0147/sq in, headers 0.84 + 0.084/in of width (+0.04/in of depth over 24),
   * hinge channels 0.0696/in of height, shelves 0.2 + 0.0115/sq in. The lower cover is weighed like a floor (rough guess).
   */
  estimateWeight(partNo) {
    const { width: w, depth: d, height: h } = this;
    const rules = [
      [/^W?BA_/, () => 0.0131 * w * h],
      [/^[LR]HS_/, () => 0.0128 * d * h],
      [/^(FL|LRCV|PTOP)_/, () => 0.9 + 0.0147 * w * d],
      [/^HE_/, () => 0.84 + 0.084 * w + 0.04 * (d - 24)],
      [/^HC_/, () => 0.0696 * h],
      [/^USH_/, () => 0.2 + 0.0115 * w * d], // from the Base shelves (RPPSH), within ~5% at 24" deep
    ];
    const rule = rules.find(([re]) => re.test(partNo));
    return rule ? rule[1]() : null;
  }

  /** Wall cabinets have no pilasters, so mag plates go with the shelves. */
  shelfAssembly() {
    return "Shelves";
  }

  /** Wall hinge channels: HC_30L_WALL / HC_30R_WALL (no FTR_DR). */
  hingeChannelParts(h = this.height) {
    return [part(`HC_${h}L_WALL`, "Left Hinge Channel"), part(`HC_${h}R_WALL`, "Right Hinge Channel")];
  }

  /** Wall cabinet doors are the full cabinet height. */
  floorChannelCount() {
    return 0;
  }

  doorHeight() {
    return this.height;
  }
}
