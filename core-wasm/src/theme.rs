use serde_json::json;
use wasm_bindgen::prelude::*;

use crate::canvas::parse_canvas;

const FONT_ROLE_COUNT: usize = extboard_core::FONT_ROLES.len();

#[wasm_bindgen]
pub fn theme(canvas_json: &str) -> Result<String, JsError> {
    let canvas = parse_canvas(canvas_json)?;
    let fonts = canvas.fonts();
    let text_fonts: Vec<Option<&str>> = (0..FONT_ROLE_COUNT).map(|role| fonts.font(role)).collect();
    Ok(json!({
        "colors": canvas.theme().colors,
        "fonts": text_fonts,
        "library": fonts.library,
    })
    .to_string())
}
