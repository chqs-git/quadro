---
name: quadro
description: Build and edit Quadro boards (.canvas JSON Canvas files) so they explain and show data visually, with readable colours, text that fits its nodes, and shapes instead of walls of text. Use whenever a task creates or changes a .canvas board.
---

# Quadro boards

A board is a JSON Canvas `.canvas` file: `nodes`, `edges`, plus Quadro's own keys (`theme`, `extboard.scripts`, and `extboard.group`: the group the board is listed under on the start screen). Edit the file directly; the open board reloads when it changes. Scripts are documented at `/llms.txt` on the same site as this file.

## What a good board looks like

A board teaches or shows something at a glance. Prefer, in order:

1. **A diagram**: shapes joined by labelled edges (a flow, a cycle, a hierarchy, a timeline).
2. **A picture of the numbers**: bars as rectangles sized by value, a progress row, a grid.
3. **Short labels**: a heading and at most a few lines per node.
4. Paragraphs only where nothing above works, and then one idea per node.

If a node holds more than ~5 lines, split it into several nodes and connect them, or turn the list into shapes.

## Nodes

Every node has `id` (16 hex chars, unique), `type`, `x`, `y`, `width`, `height`.

| type | field |
|---|---|
| `text` | `text`: markdown |
| `file` | `file`: path in the board folder; `.png .jpg .gif .webp .svg .avif` draw as images |
| `link` | `url`; `/s/<board>` opens another board |
| `group` | `label`; nodes inside its rectangle belong to it |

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

Edges: `id`, `fromNode`, `toNode`, optional `fromSide`/`toSide` (`top right bottom left`), `fromEnd`/`toEnd` (`arrow`, `none`), `label`, `color`, `route` (`"square"` draws right angles with slightly rounded corners; use it when the ends face the same way, e.g. top to top, or when a side faces away from the other node; the checker flags both).

## Shapes

Use shapes to say what a node *is* before anyone reads it: a decision is a diamond, storage is a cylinder, a person is a person. Put the label inside (`textAlign: "center"`, `verticalAlign: "center"`) or under it (`verticalAlign: "bottom"`).

Built in, as `shape: "<name>"`: `decision`, `terminal`, `data`, `document`, `database`, `star`, `user`, `note`. No `shape` is a rectangle; `sides: 3` a triangle, `sides: 6` a hexagon.

**Custom shapes and icons**: `shape` also takes SVG path data, e.g. `"M.5 0 1 1H0Z"`. The path is stretched to the node's box, filled and stroked with its style's `color` and `outlineColor`. Use it for icons (a cloud, a gear, an arrow, a heart): draw them as nodes rather than writing the word. Only `<path d>` counts; circles, rects and transforms are ignored, so convert them to path commands. Several subpaths in one `d` are fine. For detailed icons or illustrations, save an `.svg` in the board folder and add a `file` node.

## Rules

- **Outlines on text nodes only.** Give styles, `strokeWidth` and `lineStyle` to text nodes; leave images, links and groups with their defaults.
- **Check contrast whenever you pick or edit a style.** Text on a coloured fill needs 4.5:1. Slots 0 and 4 are the theme's darkest and lightest pair: in a style with a fill, set `textColor` to whichever of them contrasts, then check.
- **Text must fit its node.** Size each text node to its content: not clipped, not a big empty box.
- **Line things up.** Same widths in a column, same gaps (multiples of 20), edges that do not cross nodes.
- **Keep ids stable** when editing: change the node, do not delete and re-add it.

## Check before you finish

`check.mjs` beside this file checks every text node's contrast and fit, using the board's own theme, and every edge whose curve has no room to bend (it says when to set `"route": "square"`). Run it after each edit and fix everything it lists:

```sh
curl -fsSL <this site>/skill/check.mjs -o /tmp/quadro-check.mjs
node /tmp/quadro-check.mjs board.canvas            # every text node and edge
node /tmp/quadro-check.mjs board.canvas id1 id2    # just these nodes and edges, and the edges touching them
```

Each node line gives the contrast ratio, how full the node is, and the width × height the text needs; each flagged edge says what to change. It exits 1 while anything is flagged. Sizes are estimated for the default font, so leave a little room.
