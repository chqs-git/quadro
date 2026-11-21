use extboard_core::{Node, NodeKind, Side};
use serde_json::{Map, Value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn sides_polygon(sides: u8) -> Vec<f32> {
    extboard_core::sides_polygon(sides)
        .into_iter()
        .flat_map(|(x, y)| [x, y])
        .collect()
}

#[wasm_bindgen]
pub fn sides_inset(sides: Option<u8>) -> f32 {
    extboard_core::sides_inset(extboard_core::sides_of(sides))
}

#[wasm_bindgen]
pub fn side_facing(from: Vec<f64>, to: Vec<f64>) -> Result<String, JsError> {
    Ok(side_name(extboard_core::side_facing(&rect_node(&from)?, &rect_node(&to)?)).to_owned())
}

#[wasm_bindgen]
pub fn edge_ends(
    from: Vec<f64>,
    from_side: Option<String>,
    to: Vec<f64>,
    to_side: Option<String>,
) -> Result<Vec<f32>, JsError> {
    let ((from_x, from_y), (to_x, to_y)) = extboard_core::edge_ends(
        &rect_node(&from)?,
        from_side.as_deref().and_then(parse_side),
        &rect_node(&to)?,
        to_side.as_deref().and_then(parse_side),
    );
    Ok(vec![from_x, from_y, to_x, to_y])
}

fn rect_node(rect: &[f64]) -> Result<Node, JsError> {
    let [x, y, width, height] = rect else {
        return Err(JsError::new("a rect is [x, y, width, height]"));
    };
    Ok(Node {
        id: String::new(),
        x: x.round() as i64,
        y: y.round() as i64,
        width: width.round() as i64,
        height: height.round() as i64,
        color: None,
        sides: None,
        kind: NodeKind::Text { text: String::new() },
        extra: Map::new(),
    })
}

fn parse_side(name: &str) -> Option<Side> {
    serde_json::from_value(Value::String(name.to_owned())).ok()
}

fn side_name(side: Side) -> &'static str {
    match side {
        Side::Top => "top",
        Side::Right => "right",
        Side::Bottom => "bottom",
        Side::Left => "left",
    }
}
