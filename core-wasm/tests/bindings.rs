use core_wasm::{edge_ends, format, rev};

const SIMPLE: &str = include_str!("../../../extboard/crates/core/tests/fixtures/simple.canvas");

#[test]
fn the_pinned_rev_comes_through_the_binding() {
    assert_eq!(rev(SIMPLE).ok(), Some("6535237b11b258b5".to_owned()));
}

#[test]
fn a_formatted_canvas_formats_to_itself() {
    let formatted = format(SIMPLE).ok().expect("formats");
    assert_eq!(format(&formatted).ok(), Some(formatted));
}

#[test]
fn an_unspecified_side_faces_the_other_node() {
    let ends = edge_ends(vec![0.0, 0.0, 100.0, 100.0], None, vec![300.0, 0.0, 100.0, 100.0], None)
        .ok()
        .expect("ends");
    assert_eq!(ends, vec![100.0, 50.0, 300.0, 50.0]);
}
