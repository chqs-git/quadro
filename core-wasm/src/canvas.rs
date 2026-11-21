use extboard_core::Canvas;
use wasm_bindgen::prelude::*;

pub(crate) fn parse_canvas(json: &str) -> Result<Canvas, JsError> {
    serde_json::from_str(json).map_err(|error| JsError::new(&error.to_string()))
}

#[wasm_bindgen]
pub fn rev(canvas_json: &str) -> Result<String, JsError> {
    Ok(extboard_core::rev(&parse_canvas(canvas_json)?))
}

#[wasm_bindgen]
pub fn format(canvas_json: &str) -> Result<String, JsError> {
    Ok(parse_canvas(canvas_json)?.to_pretty_string())
}

#[wasm_bindgen]
pub fn validate(canvas_json: &str) -> Result<Vec<String>, JsError> {
    Ok(match extboard_core::validate(&parse_canvas(canvas_json)?) {
        Ok(()) => Vec::new(),
        Err(errors) => errors.iter().map(ToString::to_string).collect(),
    })
}

#[wasm_bindgen]
pub fn fresh_id(canvas_json: &str, seed: &str) -> Result<String, JsError> {
    Ok(extboard_core::fresh_id(&parse_canvas(canvas_json)?, seed.as_bytes()))
}
