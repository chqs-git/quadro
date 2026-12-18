A script can build the board as well as change it. You choose every `id`, so each open client running the same script makes the same node, not one each.

### Adding and removing

| | |
|---|---|
| `add_node(node, { ms })` | a JSON Canvas node; it fades in over `ms` |
| `add_edge(edge, { ms })` | a JSON Canvas edge; it draws itself from its source over `ms` |
| `remove_node(id)` | takes the node's edges with it |
| `remove_edge(id)` | just the edge |

`ms` is 300 by default and `0` shows it at once; both take `easing` and `delay` too, and both return something to `.then()` on, like a tween (see **Animation**).

Adding an `id` that exists replaces it, and removing one that is gone does nothing. So a script can put the board back the way it wants it whatever state it finds it in, which is how a scene restarts.

### Nodes

Every node has `id`, `x`, `y`, `width` and `height`, plus its type's field:

| | |
|---|---|
| `type: "text"` | `text`: markdown, with `{{vars}}` filled in; a ` ```chart ` (CSV) or ` ```mermaid ` fence draws as a chart or diagram |
| `type: "file"` | `file`: a path in the board folder; a picture draws as an image, anything else as a link |
| `type: "link"` | `url`; `/s/<board>` opens another board |
| `type: "group"` | `label`, optional; the nodes inside its rectangle are its children |

Any node also takes `color` (`"1"`–`"6"` or `"#rrggbb"`; a role like `"primary"` only works in `set_color`) and `sides` (3 or more draws a polygon). Other keys, like `textAlign: "center"`, are kept as they are.

### Edges

| | |
|---|---|
| `id`, `fromNode`, `toNode` | needed; both nodes must exist |
| `fromSide`, `toSide` | `"top"`, `"right"`, `"bottom"` or `"left"`; left out, the board picks |
| `fromOffset`, `toOffset` | 0–1 along that side from its top or left end; left out, the midpoint |
| `fromEnd`, `toEnd` | `"arrow"` or `"none"` |
| `label`, `color`, `style` | optional; `style` names a theme style, drawn in its outline colour, width and dash |

### Example

```js
add_node({ id: "n1", type: "text", text: "New", x: 0, y: 0, width: 120, height: 60 })
  .then(() => add_edge({ id: "e1", fromNode: "a1b2c3d4e5f60718", fromSide: "right", toNode: "n1", toSide: "left" }));
```
