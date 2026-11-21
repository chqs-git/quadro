use extboard_core::Vars;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn interpolate(text: &str, vars_json: &str) -> Result<String, JsError> {
    let vars: Vars = serde_json::from_str(vars_json).map_err(|error| JsError::new(&error.to_string()))?;
    Ok(extboard_core::interpolate(text, &vars).into_owned())
}

#[wasm_bindgen]
pub fn is_image(file: &str) -> bool {
    extboard_core::is_image(file)
}
