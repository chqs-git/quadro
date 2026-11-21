A script is JavaScript that runs on this board. It reaches the board and nothing else: no network, no files, no timers of its own. Right-click a node and pick **copy node id** to get the id a script asks for.

### Events

| | |
|---|---|
| `on_click(id, () => …)` | runs when that node is clicked |
| `every(secs, () => …)` | runs on the wall clock, so every open client fires together; 1 s at least |

### Reading

| | |
|---|---|
| `now(format)` | the instant this run is for: `"%a %H:%M"` is `"Wed 14:32"` |
| `theme_color(slot)` | the board's palette as `"#rrggbb"`; 0 is the background |
| `read_json(file)` | a file the board's data block names, as an object |
| `get_var(name)` | a board var's value, or `undefined` |

### Writing

| | |
|---|---|
| `set_text(id, markdown)` | the node's text, if it is a text node |
| `set_color(id, color)` | `"1"`–`"6"`, a role like `"primary"`, `"#rrggbb"`, or `""` to clear |
| `move_node(id, x, y)` | top-left, in board coordinates; **Animation** has the sliding kind |
| `resize_node(id, w, h)` | both above zero |
| `set_theme(name)` | a preset: `"dracula-dark"`, `"tokyo-night-light"`, `"light"` |
| `set_var(name, value)` | every `{{name}}` on the board, in one write |

Adding and removing nodes and edges is on **Nodes & edges**; controls on the board's edge are on **Panels**.

Writes land together once the handler returns, as one change. A write the board refuses, like `set_text` on an image, shows as this script's error.

### Example

```js
on_click("a1b2c3d4e5f60718", () => {
  set_text("a1b2c3d4e5f60718", now("### %H:%M"));
  set_color("a1b2c3d4e5f60718", "primary");
});
```

### Limits

Each handler has 50 ms, so `while (true) {}` stops with an error instead of freezing the tab. An `every()` runs in every open client at the same instant: write a value each client can work out for itself, like one derived from `now()`, and they agree.
