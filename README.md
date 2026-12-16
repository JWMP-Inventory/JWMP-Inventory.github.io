# JW BOM Generator

A website that turns a list of cabinet SKUs into bills of materials (BOMs), a consolidated parts list and printable BOM sheets. It can also take released jobs off inventory and track parts used.

It's plain HTML, CSS and JavaScript with no build step and no server code. It's hosted on GitHub Pages: upload changed files to the repository and the live site updates in about a minute.

---

## Part 1: Using the site

The site has four tabs: **Job Builder**, **BOM Results**, **Product Data** and **Parts Used**. Print BOMs is a page you reach from BOM Results.

### Job Builder

1. **Job information**
   - **Job number**: required to generate BOMs and to release a job.
   - **Job description**: optional.
   - **Total line items**: the highest line number on the order, including non-cabinet lines. It must be at least the highest line number in the table. It's printed on each sheet as "line X of Y".
2. **Add items** in either of two ways:
   - **Add from SKUs**: paste one SKU per line and click Add. Any SKU that can't be read is listed with the reason. If a SKU leaves out an option the item needs, such as door style or finish, that cell is highlighted in the items table for you to fill in.
   - **Add item**: adds a blank row to fill in by hand.
3. **Fill in the items table.** Options that don't apply to the row's item type are greyed out. The bar above the table can set the door style, shelves or finish on every row at once.
4. **Generate BOMs.** This checks every row and opens BOM Results. If something is missing, the cell is marked and nothing is generated.

The job and items are saved in your browser automatically, so closing the tab doesn't lose work. **Clear job** starts over.

#### SKU formats

| Item | Format | Example |
|---|---|---|
| Base | `[loc]-304SS-[F\|A]HB[width]-[1D\|2D][-drawer]-[depth][-swing]` | `1100-304SS-FHB18-1D-24-L` |
| Sink Base | Same as Base with `SB` in place of `B`. False drawers only. | `1200-304SS-FHSB30-2D-1FQDR-24` |
| Drawer Bank | `[loc]-304SS-[count][A if ADA]DB[width]-[drawers]-[depth]` | `1100-304SS-4DB18-4QDR-24` |
| Base Pullout | `[loc]-304SS-[F\|A]HBPO[type][width]-[depth]` | `1100-304SS-FHBPOSTC18-24` |
| Wall Cabinet | `[loc]-304SS-W[width][height]-[1D\|2D][-swing]-[depth]` | `1100-304SS-W1830-1D-L-13` |

- `loc` is `1100` for Indoor or `1200` for Outdoor.
- `F` is full height (34.5"); `A` is ADA (30").
- Drawer codes are QDR (quarter), TDR (third), TEDR (three eighths) and HDR (half). A count goes in front, as in `2QDR-1HDR`. An `F` in front makes it a false drawer, as in `1FQDR`.
- `316SS` can replace `304SS`.
- Swing is `L` or `R`, and only single-door items have one.

### BOM Results

- **One BOM per item**, with parts grouped by assembly: box, pilasters and shelves, doors, drawers, hardware.
- **Consolidated parts list**: every part for the whole job, with quantities totalled and hardware last. **Print parts list** prints just this list.
- **Print BOMs** opens the printable sheets.
- **Release job** appears only when this browser is connected to GitHub (see Inventory sync below).

Any change in the Job Builder clears the results until you generate again, so a release always matches what's on screen.

### Print BOMs

One landscape page per unit, with the logo, job, line number, SKU, picture, parts and an estimated weight. Click **Print / Save PDF**, then choose "Save as PDF" as the printer to make a PDF.

- **STOCK column**: a ✓ means the part number is in Product Data. ULDRW drawer sides and bodies never get the ✓.
- **Picture**: the site looks for `images/[full SKU].png` first, then the item type's default pictures in order. If none exist, the space stays blank.
- **Weight**: in rough order of preference:
  - the inventory's Part Weight for each part
  - for Wall Cabinet box parts and shelves, an estimate based on their size
  - drawer boxes and Slab drawer fronts use formulas fitted to weighed parts
  - for door styles other than Slab, parts with no weight are weighed as Slab
  - hardware isn't weighed, except cabinet legs at 1 lb each

### Product Data

The inventory table, loaded from `assets/inventory.json`. You can search it and sort it by clicking a column header.

- **Without a GitHub connection**, the table is read-only. This is how everyone except the inventory editor sees it.
- **With a connection**, cells can be edited. **Save edits to GitHub** commits them. **Undo all edits** discards unsaved edits.
- **Release log**: the last 50 releases and reversals. A connected editor can **Reverse** a release, which adds its parts back to On Hand.

#### Inventory sync (editor only)

To connect, enter the repository as `owner/repo` and a GitHub **fine-grained personal access token**:
- limited to this one repository
- with **Contents: Read and write** permission

Then click **Connect**.

- The token is stored only in this browser's localStorage, under `bom-github-sync-v1`. It isn't a cookie and isn't sent anywhere except GitHub.
- **Remove token** deletes it.
- Anyone who uses this browser profile can use the token, so only connect on your own computer.

### Releasing a job

1. Generate BOMs with a job number.
2. On BOM Results, click **Release job**.
3. Check the preview. It lists each part coming off On Hand, the current count and the count after the release.
4. Confirm. Inventory and the release log are saved together in one commit.

- **Only these categories come off On Hand**: Headers (`HE_`), Floors (`FL_`), Sides (`LHS_`/`RHS_`), Backs (`BA_`/`WBA_`), Channels (`HECH_`, `FLCH`, `HC_`) and Pilasters (`RPP_`). The list is `RELEASE_CATEGORIES` in `js/sync.js`.
- **A release is blocked if**:
  - the job was already released and not reversed
  - a part isn't in the inventory
  - a part would go below zero
- **The release also saves** the job's whole consolidated parts list, hardware included, for the Parts Used tab.
- **If someone else changed the file on GitHub at the same moment**, the save is refused. Open the release again to see the latest numbers.

### Parts Used

Totals of parts used by released jobs. Reversed releases aren't counted.

- **Period**: Past month (the last 30 days, the default), All time, or a single week. Weeks run Monday to Sunday.
- **Search**: matches part numbers and descriptions.
- **Box parts**: everything except hardware, with a category filter. Parts outside the six release categories are "Other".
- **Hardware**: the hardware parts with their descriptions.
- **Jobs** column: how many different jobs used the part.
- **Weekly totals**: jobs, box parts and hardware per week. Click a week to filter by it.

Hardware and Other parts appear only for jobs released after the Parts Used update went live. Older releases saved only the six released categories.

---

## Part 2: Maintaining the site

### Files

```
index.html               page layout; script load order matters (see the bottom of the file)
css/styles.css           all styling, including print layouts
images/                  sheet pictures ([name].png) and JW-logo.png
assets/inventory.json    inventory (Product Data)
assets/release-log.json  release history (created by the first release)
tools/ExportInventory.bas Excel macro: saves the certifiedParts sheet as assets/inventory.json
js/
  config.js        shared constants: door styles, finishes, drawer sizes, depths, field and part helpers
  items/
    Item.js        base class: defaults, validation, doors, drawers, hardware, shared part rules
    Base.js        Base cabinet (also the parent of SinkBase and WallCabinet)
    SinkBase.js  DrawerBank.js  BasePullout.js  GrillCabinet.js  WallCabinet.js
    registry.js    the list of item types, plus SKU parsing
  bom.js           BOMGenerator: per-item BOMs and the consolidated tally
  app.js           UI: items table, validation, results, print sheets, weights, tab navigation
  sync.js          GitHub connection, release / reverse, saving edits, release log, Parts Used tab
  inventory.js     Product Data table, cell editing, loading inventory.json
```

`app.js` in the top folder is an old copy that the site doesn't load. It can be deleted.

### Uploading changes

Upload the changed files to the same paths in the GitHub repository. After about a minute, refresh the live site. If the browser shows the old version, use Ctrl+F5.

Don't upload `assets/inventory.json` or `assets/release-log.json` over the versions on GitHub after releases have been made. The site writes those files itself, and an upload would overwrite the newer On Hand counts and history. To replace the inventory from Excel, make sure no releases have happened since your copy, or re-enter the changes afterward.

### Running it locally

Open the folder with any static web server, such as VS Code's Live Server. Opening `index.html` directly from the folder works too, but the browser blocks loading `inventory.json` that way, so Product Data asks you to pick the file.

### How an item makes its BOM

Each item type is a class in `js/items/` that extends `Item`:

| Method | Purpose |
|---|---|
| `fields()` | Which options the row has and their choices or defaults. Each field is `NONE`, `selectField([...])`, `numberField({...})` or `toggleField()`. Options can depend on other values. |
| `static fromSku(sku)` | Reads a SKU into option values, or returns `null` if the SKU isn't this type. |
| `sku()` | Builds the SKU from the options. |
| `parts()` | The parts for **one** unit. `BOMGenerator` multiplies by the row quantity. |
| `defaultImage()` | Picture names to try, most specific first. |

Parts are built with `part(partNo, description, qty)` and grouped with `inAssembly(name, [...parts])`. Shared pieces (doors, drawers, hardware, hinge channels) live in `Item.js`, so a change there affects every type that uses them.

### Common changes

- **New picture rule**: add a name to the item's `defaultImage()` list. Put the more specific rules earlier.
- **New door style code**: add it to `STYLE_CODES` in `config.js`.
- **New powder coat**: add it to `POWDER_COATS` in `config.js`.
- **Default shelves or drawer options**: change the item's `fields()`.
- **Track more categories on release**: add a `[name, /regex/]` row to `RELEASE_CATEGORIES` in `sync.js`.
- **New item type**:
  1. Create the class in `js/items/`.
  2. Add a `<script>` tag for it in `index.html` before `registry.js`.
  3. Add it to `ItemRegistry.all` in `registry.js`.

### Data stored in the browser (localStorage)

| Key | What |
|---|---|
| `bom-generator-draft-v2` | The current job and items |
| `bom-inventory-edits-v1` | Unsaved Product Data edits |
| `bom-github-sync-v1` | GitHub repository and token (editor only) |
