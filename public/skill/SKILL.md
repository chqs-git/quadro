---
name: quadro
description: Build and edit Quadro boards (.canvas JSON Canvas files) so they explain and show data visually, with readable colours, text that fits its nodes, and shapes instead of walls of text. Use whenever a task creates or changes a .canvas board.
---

# Quadro boards

A board is a JSON Canvas `.canvas` file: `nodes`, `edges`, plus Quadro's own keys (`theme`, `extboard.scripts`). Edit the file directly; the open board reloads when it changes. Scripts are documented at `/llms.txt` on the same site as this file.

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
| `color` | fill: `"0"`–`"19"` theme slot or `"#rrggbb"` |
| `textColor`, `outlineColor` | same as `color` |
| `colorOpacity`, `textColorOpacity`, `outlineColorOpacity` | 0–100 |
| `strokeWidth` | 1, 2 (default), 3 |
| `lineStyle` | `"solid"`, `"dashed"`, `"dotted"` |
| `font` | `"primary"`, `"secondary"`, `"tertiary"` (theme font roles) |
| `textAlign` | `"left"`, `"center"`, `"right"` |
| `verticalAlign` | `"start"`, `"center"`, `"bottom"` (bottom = caption under the node) |
| `shape` | see **Shapes** |
| `sides` | 3 or more: a regular polygon |

Theme slots: 0 background, 1 primary, 2 secondary (default fill), 3 accent, 4 text (default ink), 5+ more accents. Prefer slots over hex so the board follows its theme.

Edges: `id`, `fromNode`, `toNode`, optional `fromSide`/`toSide` (`top right bottom left`), `fromEnd`/`toEnd` (`arrow`, `none`), `label`, `color`.

## Shapes

Use shapes to say what a node *is* before anyone reads it: a decision is a diamond, storage is a cylinder, a person is a person. Put the label inside (`textAlign: "center"`, `verticalAlign: "center"`) or under it (`verticalAlign: "bottom"`).

Built in, as `shape: "<name>"`: `decision`, `terminal`, `data`, `document`, `database`, `star`, `user`, `note`. No `shape` is a rectangle; `sides: 3` a triangle, `sides: 6` a hexagon.

**Custom shapes and icons**: `shape` also takes SVG path data, e.g. `"M.5 0 1 1H0Z"`. The path is stretched to the node's box, filled with `color` and stroked with `outlineColor`. Use it for icons (a cloud, a gear, an arrow, a heart): draw them as nodes rather than writing the word. Only `<path d>` counts; circles, rects and transforms are ignored, so convert them to path commands. Several subpaths in one `d` are fine. For detailed icons or illustrations, save an `.svg` in the board folder and add a `file` node.

## Rules

- **Outlines on text nodes only.** Set `outlineColor`, `strokeWidth` and `lineStyle` on text nodes; leave images, links and groups with their defaults.
- **Check contrast whenever you set a fill or text colour.** Text on a coloured fill needs 4.5:1. Slots 0 and 4 are the theme's darkest and lightest pair: on a fill, set `textColor` to whichever of them contrasts, then check.
- **Text must fit its node.** Size each text node to its content: not clipped, not a big empty box.
- **Line things up.** Same widths in a column, same gaps (multiples of 20), edges that do not cross nodes.
- **Keep ids stable** when editing: change the node, do not delete and re-add it.

## Check before you finish

`check.mjs` beside this file checks every text node's contrast and fit, using the board's own theme. Run it after each edit and fix everything it lists:

```sh
curl -fsSL <this site>/skill/check.mjs -o /tmp/quadro-check.mjs
node /tmp/quadro-check.mjs board.canvas            # every text node
node /tmp/quadro-check.mjs board.canvas id1 id2    # just these
```

Each line gives the contrast ratio, how full the node is, and the width × height the text needs; it exits 1 while anything is flagged. Sizes are estimated for the default font, so leave a little room.
