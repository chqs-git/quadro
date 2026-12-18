Animation changes how the board looks, not what it says. Nothing is saved and other clients do not see it, except where a function below says it writes.

### Moving and changing

| | |
|---|---|
| `tween(id, props, ms, options)` | animates to `props` over `ms` and holds there |
| `pulse(id)` | a quick bump that ends where it started |
| `move_node(id, x, y, { ms })` | slides there, then writes the new place once it lands |
| `zoom_to(ids, { ms })` | pans and zooms the view to frame a node id or a list of them, or the whole board with none; 600 ms by default |

`props` on a node: `x`, `y` (board coordinates), `opacity`, `scale`, `color` (a slot, a role or `"#rrggbb"`). On an edge: `opacity`, and `draw` from 0 to 1, how much of the line is drawn.

### Options

| | |
|---|---|
| `easing` | `"linear"`, `"ease"`, `"ease-in"`, `"ease-out"` or `"ease-in-out"` |
| `delay` | ms to wait first |
| `repeat` | extra runs; `Infinity` loops |
| `alternate` | `true` runs every other one backwards |

`move_node` takes `ms`, `easing` and `delay`; `zoom_to` takes `ms` and `delay`. `zoom_to` moves only the view of whoever is watching: the board is not written. A node sliding when it starts is framed where it will land, so a `zoom_to` beside a `move_node` follows the move.

### Appearing

`add_node` fades a node in and `add_edge` draws an edge from its source, its arrowheads once the line is whole (see **Nodes & edges**). Pass `{ ms: 0 }` for none.

### One after another

`tween`, `pulse`, a sliding `move_node`, `zoom_to`, `add_node` and `add_edge` all return something with `.then(() => …)`. The callback runs once that one lands. If it returns another, the next `.then` waits for that one too, so a chain reads in order:

```js
tween(edge, { draw: 0 }, 400)
  .then(() => {
    remove_edge(edge);
    move_node(a, -620, 27, { ms: 600 });
    return add_node({ id: "n1", type: "text", text: "New", x: 0, y: 0, width: 120, height: 60 }, { ms: 600 });
  })
  .then(() => add_edge({ id: "e1", fromNode: a, toNode: "n1" }))
  .then(() => pulse("n1"));
```

A callback is a handler like any other: its writes land together when it returns, it has 50 ms, and a throw shows as this script's error. It is not a Promise, so `await` does not wait on it.

### Example: a scene with a restart

```js
function reset() {
  remove_node("n1");
  move_node(a, -500, 27);
  add_edge({ id: "e0", fromNode: a, toNode: b }, { ms: 0 });
}

on_click(play, () => {
  reset();
  tween("e0", { opacity: 0 }, 400).then(() => {
    remove_edge("e0");
    return add_node({ id: "n1", type: "text", text: "New", x: 0, y: 0, width: 120, height: 60 });
  });
});
```

`reset()` puts the board back in one write, so the scene starts from the same place every time.

### Limits

Reloading a script stops what it was animating and drops its looks; deleting a node or an edge does the same for it. Off screen, an animation still takes its time but is not drawn, and a loop is not shown at all. With reduced motion on, everything lands at once. An edge follows a sliding node, but a group's children do not follow the group.
