# Quadro

A sandbox board application to host your notes and small applications inside. Boards live in a folder on your disk (Chromium) or in the browser's private storage (OPFS).

# How to Run

Prerequisites: Node, Rust with the `wasm32-unknown-unknown` target and `wasm-bindgen-cli`. `core/` is the board format and model, vendored from [extboard](https://github.com/chqs-git/extboard)'s `extboard-core` at `e6108ff`; `core-wasm/` binds it for the browser.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Builds `core-wasm`, then starts Vite |
| `npm run build` | Production bundle in `dist/`, brotli-compressed |
| `npm run preview` | Serves the built bundle |
| `npm run check` | Type-checks the Svelte app |
| `npm test` | Rust tests, then `node --test` |
