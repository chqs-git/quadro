use extboard_core::{Canvas, Edge, Node, PRESET_SLOTS, Theme};
use serde::Deserialize;
use serde_json::json;
use wasm_bindgen::prelude::*;

use crate::canvas::parse_canvas;

// The whole of what a script can write, each through the same core call an edit makes.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Effect {
    Theme { name: String },
    Move { node: String, x: i64, y: i64 },
    Resize { node: String, width: i64, height: i64 },
    Color { node: String, color: String },
    Text { node: String, text: String },
    Var { name: String, value: String },
    // Parsed one at a time, so a malformed node is that effect's error, not the whole batch's.
    AddNode { node: serde_json::Value },
    RemoveNode { node: String },
    AddEdge { edge: serde_json::Value },
    RemoveEdge { edge: String },
}

// The instant `at` (epoch seconds) in local time, so existing strftime strings keep their meaning.
#[wasm_bindgen]
pub fn now(format: &str, at: f64) -> Result<String, JsError> {
    use std::fmt::Write;
    let when = chrono::DateTime::from_timestamp(at as i64, 0)
        .ok_or_else(|| JsError::new(&format!("now: {at} is not an instant")))?
        .with_timezone(&chrono::Local);
    let mut out = String::new();
    write!(out, "{}", when.format(format)).map_err(|_| JsError::new(&format!("now: {format:?} is not a time format")))?;
    Ok(out)
}

// `{ canvas, error }`: `canvas` is null when nothing changed, so a quiet tick is not a write.
#[wasm_bindgen]
pub fn apply_effects(canvas_json: &str, effects_json: &str) -> Result<String, JsError> {
    let before = parse_canvas(canvas_json)?;
    let effects: Vec<Effect> = serde_json::from_str(effects_json).map_err(|error| JsError::new(&error.to_string()))?;
    let mut canvas = before.clone();
    let mut error = None;
    for effect in effects {
        let outcome = match effect {
            Effect::Theme { name } => {
                let mut theme = canvas.stored_theme();
                theme.name = name;
                canvas.set_theme(&theme);
                Ok(())
            }
            Effect::Move { node, x, y } => canvas.move_node(&node, x, y).map_err(|e| e.to_string()),
            Effect::Resize { node, width, height } => canvas.resize_node(&node, width, height).map_err(|e| e.to_string()),
            Effect::Color { node, color } => {
                let color = (!color.is_empty()).then(|| slot_named(&color));
                canvas.set_color(&node, color.as_deref()).map_err(|e| e.to_string())
            }
            Effect::Text { node, text } => canvas.set_text(&node, text).map_err(|e| e.to_string()),
            Effect::Var { name, value } => {
                canvas.set_var(&name, &value);
                Ok(())
            }
            Effect::AddNode { node } => serde_json::from_value(node).map_err(|e| format!("add_node: {e}")).and_then(|node| put_node(&mut canvas, node)),
            Effect::RemoveNode { node } => drop_node(&mut canvas, &node),
            Effect::AddEdge { edge } => serde_json::from_value(edge).map_err(|e| format!("add_edge: {e}")).and_then(|edge| put_edge(&mut canvas, edge)),
            Effect::RemoveEdge { edge } => drop_edge(&mut canvas, &edge),
        };
        if let Err(e) = outcome {
            error = Some(e);
        }
    }
    let changed = extboard_core::rev(&canvas) != extboard_core::rev(&before);
    Ok(json!({
        "canvas": changed.then(|| serde_json::to_value(&canvas).ok()).flatten(),
        "error": error,
    })
    .to_string())
}

// A script's adds and removes are idempotent, so every client running the same scene agrees.
fn put_node(canvas: &mut Canvas, node: Node) -> Result<(), String> {
    match canvas.nodes.iter_mut().find(|existing| existing.id == node.id) {
        Some(existing) => *existing = node,
        None => canvas.add_node(node).map_err(|e| e.to_string())?,
    }
    Ok(())
}

fn drop_node(canvas: &mut Canvas, id: &str) -> Result<(), String> {
    if canvas.nodes.iter().any(|node| node.id == id) {
        canvas.remove_node(id).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn put_edge(canvas: &mut Canvas, edge: Edge) -> Result<(), String> {
    drop_edge(canvas, &edge.id)?;
    canvas.add_edge(edge).map_err(|e| e.to_string())
}

fn drop_edge(canvas: &mut Canvas, id: &str) -> Result<(), String> {
    if canvas.edges.iter().any(|edge| edge.id == id) {
        canvas.remove_edge(id).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// `set_color(id, "primary")` stores the slot the role names, so the node follows the theme.
#[wasm_bindgen]
pub fn slot_named(color: &str) -> String {
    (1..=PRESET_SLOTS)
        .find(|slot| Theme::role(*slot) == color)
        .map_or_else(|| color.to_owned(), |slot| slot.to_string())
}
