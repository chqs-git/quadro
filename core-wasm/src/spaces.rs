use wasm_bindgen::prelude::*;

use crate::canvas::parse_canvas;

#[wasm_bindgen]
pub fn is_space_id(id: &str) -> bool {
    extboard_core::is_space_id(id)
}

#[wasm_bindgen]
pub fn space_path(path: &str) -> Option<String> {
    extboard_core::space_path(path).map(str::to_owned)
}

#[wasm_bindgen]
pub fn untitled(attempt: usize) -> String {
    extboard_core::untitled(attempt)
}

#[wasm_bindgen]
pub fn nth_name(name: &str, attempt: u32) -> String {
    extboard_core::nth_name(name, attempt)
}

#[wasm_bindgen]
pub fn inner_id(parent: &str, name: &str) -> String {
    extboard_core::inner_id(parent, name)
}

#[wasm_bindgen]
pub fn child_of(parent_id: &str, parent_json: &str) -> Result<String, JsError> {
    Ok(extboard_core::child_of(parent_id, &parse_canvas(parent_json)?).to_pretty_string())
}

#[wasm_bindgen]
pub fn reparented(canvas_json: &str, from: &str, to: &str) -> Result<Option<String>, JsError> {
    Ok(extboard_core::reparented(parse_canvas(canvas_json)?, from, to).map(|canvas| canvas.to_pretty_string()))
}
