A panel is a set of controls a script puts on the left edge of the board. Every open client draws the same panel, and a control bound to a var moves in all of them.

### Making one

| | |
|---|---|
| `panel(title, widgets)` | draws the panel; calling it again with the same title replaces it |
| `get_var(name)` | a board var's value, or `undefined` |

`widgets` is a list. Each widget is an object with a `type`:

| | |
|---|---|
| `{ type: "text", text }` | a line of plain text |
| `{ type: "button", label, on_click }` | runs `on_click()` |
| `{ type: "slider", label, min, max, step, value }` | a number; 0 to 100 in steps of 1 by default |
| `{ type: "toggle", label, value }` | `true` or `false` |
| `{ type: "input", label, value }` | a line of text |
| `{ type: "select", label, options, value }` | one of `options`, a list of strings |
| `{ type: "row", children }` | widgets side by side |
| `{ type: "column", children }` | widgets one under another |

### Wiring

`bind: "speed"` ties a slider, toggle, input or select to the var `speed` both ways: moving it writes `set_var("speed", …)`, and a change from anywhere moves it. That is the usual way; `value` is only what it shows before the var exists.

`on_change: (value) => …` runs on every change instead, or as well, under the same 50 ms as any handler. It gets a number from a slider, `true` or `false` from a toggle, and a string from an input or select. A bound control writes its var first, but `get_var` still reads the old value until the handler returns.

Vars are saved as strings, so `get_var("speed")` after a slider moves is `"1.5"`: wrap it in `Number(…)` before doing sums with it.

### Where they go

Panels stack down the left edge in the order the script makes them, and wrap into a new column when the height runs out. Click a title to fold a panel away; any number can be open at once.

A panel lasts as long as its script. Editing the script redraws its panels, deleting it takes them away, and an edit that does not compile keeps the ones that were working.

### Limits

A widget that is wrong shows as an error row in its place; the rest of the panel still works. One panel holds up to 200 widgets, counting the ones inside rows and columns.

### Example

```js
panel("Motion", [
  { type: "slider", label: "Speed (ms)", min: 100, max: 2000, step: 50, value: 600, bind: "speed" },
  { type: "button", label: "Bump", on_click: () => tween("a1b2c3d4e5f60718", { scale: 1.2 }, Number(get_var("speed") ?? 600), { repeat: 1, alternate: true }) },
]);
```
