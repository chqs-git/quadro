use extboard_core::{PRESET_SLOTS, Theme};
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
            Effect::Move { node, x, y } => canvas.move_node(&node, x, y),
            Effect::Resize { node, width, height } => canvas.resize_node(&node, width, height),
            Effect::Color { node, color } => {
                let color = (!color.is_empty()).then(|| slot_named(&color));
                canvas.set_color(&node, color.as_deref())
            }
            Effect::Text { node, text } => canvas.set_text(&node, text),
            Effect::Var { name, value } => {
                canvas.set_var(&name, &value);
                Ok(())
            }
        };
        if let Err(e) = outcome {
            error = Some(e.to_string());
        }
    }
    let changed = extboard_core::rev(&canvas) != extboard_core::rev(&before);
    Ok(json!({
        "canvas": changed.then(|| serde_json::to_value(&canvas).ok()).flatten(),
        "error": error,
    })
    .to_string())
}

// `set_color(id, "primary")` stores the slot the role names, so the node follows the theme.
fn slot_named(color: &str) -> String {
    (1..=PRESET_SLOTS)
        .find(|slot| Theme::role(*slot) == color)
        .map_or_else(|| color.to_owned(), |slot| slot.to_string())
}
