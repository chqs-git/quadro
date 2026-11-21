use extboard_core::{Canvas, rev};
use std::fs;

fn main() {
    let fixtures = std::env::args().nth(1).expect("a fixtures directory");
    let mut revs = serde_json::Map::new();
    for entry in fs::read_dir(fixtures).expect("a readable directory") {
        let path = entry.expect("an entry").path();
        let canvas: Canvas = serde_json::from_str(&fs::read_to_string(&path).expect("a file"))
            .expect("a canvas");
        let name = path.file_name().expect("a name").to_string_lossy().into_owned();
        revs.insert(name, rev(&canvas).into());
    }
    println!("{}", serde_json::Value::Object(revs));
}
