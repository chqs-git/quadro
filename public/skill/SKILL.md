---
name: quadro
description: Build and edit Quadro boards (.canvas JSON Canvas files) so they explain and show data visually, with readable colours, text that fits its nodes, and shapes instead of walls of text. Use whenever a task creates or changes a .canvas board.
---

# Quadro boards

A board is a JSON Canvas `.canvas` file: `nodes`, `edges`, plus Quadro's own keys (`theme`, `extboard.scripts`, and `extboard.group`: the group the board is listed under on the start screen). Edit the file directly; the open board reloads when it changes. Scripts are documented at `/llms.txt` on the same site as this file.

## What a good board looks like

A board teaches or shows something at a glance. Prefer, in order:

1. **A diagram**: shapes joined by labelled edges (a flow, a cycle, a hierarchy, a timeline). For a sequence, gantt, class, state or ER diagram, a `mermaid` fence: see **Charts and mermaid**.
2. **A picture of the numbers**: a `chart` fence (see **Charts and mermaid**), or for one or two values a progress row or a grid of nodes.
3. **Short labels**: a heading and at most a few lines per node.
4. Paragraphs only where nothing above works, and then one idea per node.

If a node holds more than ~5 lines, split it into several nodes and connect them, or turn the list into shapes.

## Nodes

Every node has `id` (16 hex chars, unique), `type`, `x`, `y`, `width`, `height`.

| type | field |
|---|---|
| `text` | `text`: markdown |
| `file` | `file`: path in the board folder; `.png .jpg .gif .webp .svg .avif` draw as images. An image's `text` is a caption under it unless `verticalAlign` puts it over the picture |
| `link` | `url`; `/s/<board>` opens another board |
| `group` | `label`; nodes inside its rectangle belong to it: see **Groups** |

Style keys (leave a key out for its default):

| key | values |
|---|---|
| `style` | the name of a style in the theme: see **Styles** |
| `strokeWidth` | 1, 2 (default), 3 |
| `lineStyle` | `"solid"`, `"dashed"`, `"dotted"` |
| `font` | `"primary"`, `"secondary"`, `"tertiary"` (theme font roles) |
| `textAlign` | `"left"`, `"center"`, `"right"` |
| `verticalAlign` | `"start"`, `"center"`, `"bottom"` (bottom = caption under the node) |
| `shape` | see **Shapes** |
| `sides` | 3 or more: a regular polygon |

## Groups

A group is a labelled frame, drawn faintly behind the nodes. Nothing lists its members: a node belongs to the smallest group whose rectangle holds it whole, so groups nest. To move a group, move it and everything inside by the same amount; to take a node out, move it fully outside. Use groups for areas of a board (a service's parts, a phase, a team), not around a single node.

To read one group, check and draw only what it holds: `node quadro/check.mjs board.canvas --group <id> --render group.png` prints the ids inside it, checks those, and crops the picture to the group.

## Styles

A node's colours come from a **style** in the theme, not from the node. Give the node `"style": "<name>"`; to change how nodes look, including transparency, edit the style in `theme.styles`, so every node wearing it changes with it. Do not put colour keys on nodes.

```json
"theme": {
  "name": "tokyo-night-dark",
  "styles": [
    { "name": "default" },
    { "name": "accent", "color": "3", "colorTint": 20, "outlineColor": "3" },
    { "name": "ghost", "colorOpacity": 0, "outlineColorOpacity": 0 }
  ]
}
```

| style key | values |
|---|---|
| `color` | fill: `"0"`–`"19"` theme slot, or `"#rrggbb"` |
| `outlineColor`, `textColor` | same as `color` |
| `colorOpacity`, `outlineColorOpacity`, `textColorOpacity` | 0–100; 0 draws nothing |
| `colorTint` | 0–99: the fill is this percent of `color` over the background, so it follows the theme |

Without `styles` the theme offers `default`, `solid`, `muted`, `transparent`, and `accent`, `accent 2`, … (one per accent slot: outlined in the accent over a `colorTint` of it). Writing `styles` replaces that list, so copy the ones you keep. A node with no style is filled with slot 2, outlined with slot 1, inked with slot 4.

Theme slots: 0 background, 1 primary, 2 secondary, 3 accent, 4 text, 5+ more accents.

## Charts and mermaid

A text node with a fenced block draws it: a chart fills the node's width, a mermaid diagram keeps its own size and only shrinks to fit. A `### heading` above the fence titles it.

````md
```chart
month, signups:bar, target:line:accent 2, signups:text
Jan, 30, 40, 30
Feb, 45, 40, 45
```
````

- **`chart`** is CSV. The first column is the x axis; numbers there, with no `bar` column, make it a scale (a scatter). Each other header is `name:mark:style`: `mark` is `bar` (default), `line`, `dot` or `text`, and `style` an optional theme style. Drawn columns without a style take the node's graph colours in order (see below). A `text` cell sits above its value when it is a number, along the top otherwise, so repeating a bar column as `text` labels the bars. No commas inside cells. It draws 480 × 280: size the node about 500 × 300.
- **`mermaid`** is any [Mermaid](https://mermaid.js.org) diagram, in the theme's colours and the node's font. Prefer nodes and edges for flows people will rearrange or animate; mermaid for the kinds they cannot draw. A syntax error shows in place of the drawing; check the diagram first with `npx mermaid@13 render file.mmd --format ascii`, which prints it or the error.
- **Chart colours**: every chart and diagram in a node draws from the node's `chart` key: `"chart": { "colors": ["3", "5", "6"], "text": "4", "lines": "1" }`, all theme slots and all optional. `colors` is used in order, and a graph using fewer takes the first ones; left out, the theme's accents. `text` paints labels (default: the node's text), `lines` gridlines and edges (default: the theme's). Set it to colour a chart or diagram rather than adding styles.
- `{{vars}}` work inside both, so a script can drive a chart.
- Give the node the `transparent` style so the drawing sits on the board. The checker skips fit for these nodes, and `--render` draws both (mermaid only with `diagram.js` beside the checker).

## Edges

`id`, `fromNode`, `toNode`, and optionally:

| key | values |
|---|---|
| `fromSide`, `toSide` | `top right bottom left`; left out, the side facing the other node |
| `fromOffset`, `toOffset` | 0–1 along the side, from its top or left end (default 0.5, the midpoint); give edges that share a side different offsets |
| `fromEnd`, `toEnd` | `arrow`, `none` |
| `label` | short text drawn on the line |
| `style` | a theme style: the line takes its `outlineColor` (else `color`), `strokeWidth` and `lineStyle`; put those two keys in the style so every flow of a kind looks the same |
| `route` | `"square"` draws right angles with slightly rounded corners; use it when the ends face the same way (top to top) or a side faces away from the other node; the checker flags both |

Prefer a style over `color` on an edge, as for nodes: `{ "name": "flow", "outlineColor": "5", "lineStyle": "dashed" }`.

## Geometry

Enough to place things without guessing:

- **Anchors** sit on the side at its offset. A curve leaves each end straight out of its side, its control point half the gap to the other end away (at least ~6√gap px when the other end is behind it), so it needs room in front of each side.
- **A square route** steps 20 px out of each side, then turns at the middle.
- **An edge label** is centred on the curve's midpoint (the corner or middle of a square route): 12 px UI sans, 2 px × 8 px padding, about 7 px per character plus 16, and 19 px tall, on a rounded, opaque fill half way between slot 2 and the background.
- **A group label** sits above the group's top-left corner, 20 px sans, about 28 px tall and 12 px per character. Keep anything else out of that strip: leave 40 px above a group, not just the gap you leave between nodes.
- **A caption** (`verticalAlign: "bottom"`) hangs under its node, about 40 px per line, so leave that room below it and do not end an edge on its bottom side.

## Shapes

Use shapes to say what a node *is* before anyone reads it: a decision is a diamond, storage is a cylinder, a person is a person. Put the label inside (`textAlign: "center"`, `verticalAlign: "center"`) or under it (`verticalAlign: "bottom"`).

Built in, as `shape: "<name>"`: `decision`, `terminal`, `data`, `document`, `database`, `star`, `user`, `note`, and for architecture `queue` (a cylinder lying down), `topic` (a log of segments, for Kafka and other streams), `cloud`, `gateway` (a chevron, only for the single entry point that routes traffic on to several services: an API gateway, load balancer or ingress; one service and its API are a plain rectangle), `lock`, `gear`. No `shape` is a rectangle; `sides: 3` a triangle, `sides: 6` a hexagon.

**Custom shapes and icons**: `shape` also takes SVG path data, e.g. `"M.5 0 1 1H0Z"`. The path is stretched to the node's box, filled and stroked with its style's `color` and `outlineColor`. Use it for icons (a cloud, a gear, an arrow, a heart): draw them as nodes rather than writing the word. Only `<path d>` counts; circles, rects and transforms are ignored, so convert them to path commands. Several subpaths in one `d` are fine. For detailed icons or illustrations, save an `.svg` in the board folder and add a `file` node.

## Rules

- **Outlines on text nodes only.** Give styles, `strokeWidth` and `lineStyle` to text nodes; leave images, links and groups with their defaults.
- **Check contrast whenever you pick or edit a style.** Text on a coloured fill needs 4.5:1. Slots 0 and 4 are the theme's darkest and lightest pair: in a style with a fill, set `textColor` to whichever of them contrasts, then check.
- **Text must fit its node.** Size each text node to its content: not clipped, not a big empty box.
- **Line things up.** Same widths in a column, same gaps (multiples of 20), edges that do not cross nodes.
- **Keep ids stable** when editing: change the node, do not delete and re-add it.

## Check before you finish

`check.mjs` beside this file checks (its browser-safe half is `board.mjs`, which draws text with `markdown.mjs`), using the board's own theme:

- every text node's contrast and fit;
- nodes that overlap, sit across a group's border, or cover a group's label;
- edges whose curve has no room to bend, that run through a node, whose label sits on a node or another label, that end on a caption, or that share an anchor point with another edge.

Run it after each edit and fix everything it lists. With `--render`, it also draws the board to a PNG with the Chrome, Chromium or Edge already on the machine (or the one `CHROME_PATH` names): look at that image after every build, since the checker can't judge how the board reads.

```sh
mkdir -p quadro && curl -fsSL <this site>/skill/check.mjs -o quadro/check.mjs && curl -fsSL <this site>/skill/board.mjs -o quadro/board.mjs && curl -fsSL <this site>/skill/markdown.mjs -o quadro/markdown.mjs
curl -fsSL <this site>/skill/diagram.js -o quadro/diagram.js   # optional, 2.6 MB: draws mermaid in --render
node quadro/check.mjs board.canvas                       # every node and edge
node quadro/check.mjs board.canvas id1 id2               # just these, and the edges touching them
node quadro/check.mjs board.canvas --group <id>          # one group and everything inside it
node quadro/check.mjs board.canvas --render board.png    # and draw it
```

Each node line gives the contrast ratio, how full the node is, and the width × height the text needs; each flagged node or edge says what to change. It exits 1 while anything is flagged. Sizes are estimated for the default font, so leave a little room.
