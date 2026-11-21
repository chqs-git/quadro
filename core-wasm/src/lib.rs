mod canvas;
mod geometry;
mod spaces;
mod text;
mod theme;

pub use canvas::{format, fresh_id, rev, validate};
pub use geometry::{edge_ends, side_facing, sides_inset, sides_polygon};
pub use spaces::{is_space_id, nth_name, space_path, untitled};
pub use text::{interpolate, is_image};
pub use theme::theme;
