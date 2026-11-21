use wasm_bindgen::prelude::*;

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
