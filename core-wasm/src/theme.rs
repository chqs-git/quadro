use extboard_core::{Fonts, PRESETS, Style, Theme};
use serde_json::json;
use wasm_bindgen::prelude::*;

use crate::canvas::parse_canvas;

const FONT_ROLE_COUNT: usize = extboard_core::FONT_ROLES.len();

fn parse<T: serde::de::DeserializeOwned>(json: &str) -> Result<T, JsError> {
    serde_json::from_str(json).map_err(|error| JsError::new(&error.to_string()))
}

#[wasm_bindgen]
pub fn theme(canvas_json: &str) -> Result<String, JsError> {
    let canvas = parse_canvas(canvas_json)?;
    let fonts = canvas.fonts();
    let text_fonts: Vec<Option<&str>> = (0..FONT_ROLE_COUNT).map(|role| fonts.font(role)).collect();
    Ok(json!({
        "colors": canvas.theme().colors,
        "fonts": text_fonts,
        "library": fonts.library,
        "styles": canvas.styles(),
    })
    .to_string())
}

// What the theme panel shows: the live palette, the presets and saved themes it
// can pick, and the font lists it edits.
#[wasm_bindgen]
pub fn theme_panel(canvas_json: &str) -> Result<String, JsError> {
    let canvas = parse_canvas(canvas_json)?;
    let presets: Vec<Theme> = PRESETS.iter().map(|(name, _)| Theme::preset(name)).collect();
    Ok(json!({
        "live": canvas.theme(),
        "presets": presets,
        "saved": canvas.themes(),
        "fonts": canvas.fonts(),
        "styles": canvas.styles(),
    })
    .to_string())
}

#[wasm_bindgen]
pub fn set_theme(canvas_json: &str, theme_json: &str) -> Result<String, JsError> {
    let mut canvas = parse_canvas(canvas_json)?;
    canvas.set_theme(&parse(theme_json)?);
    Ok(canvas.to_pretty_string())
}

// `None` when core refuses the name: empty, or a preset's.
#[wasm_bindgen]
pub fn save_theme(canvas_json: &str, theme_json: &str) -> Result<Option<String>, JsError> {
    let mut canvas = parse_canvas(canvas_json)?;
    let theme: Theme = parse(theme_json)?;
    if !canvas.save_theme(&theme) {
        return Ok(None);
    }
    canvas.set_theme(&theme);
    Ok(Some(canvas.to_pretty_string()))
}

#[wasm_bindgen]
pub fn fresh_theme_name(canvas_json: &str, from: &str) -> Result<String, JsError> {
    Ok(parse_canvas(canvas_json)?.fresh_theme_name(from))
}

#[wasm_bindgen]
pub fn set_fonts(canvas_json: &str, fonts_json: &str) -> Result<String, JsError> {
    let mut canvas = parse_canvas(canvas_json)?;
    let fonts: Fonts = parse(fonts_json)?;
    canvas.set_fonts(&fonts);
    Ok(canvas.to_pretty_string())
}

#[wasm_bindgen]
pub fn set_styles(canvas_json: &str, styles_json: &str) -> Result<String, JsError> {
    let mut canvas = parse_canvas(canvas_json)?;
    let styles: Vec<Style> = parse(styles_json)?;
    canvas.set_styles(&styles);
    Ok(canvas.to_pretty_string())
}
