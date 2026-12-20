import { build } from 'vite';

// Bundles the app's markdown and charts into the skill folder, which agents fetch without npm.
export const bundle = (write = true): ReturnType<typeof build> =>
  build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      lib: { entry: 'src/skill/markdown.ts', formats: ['es'], fileName: () => 'markdown.mjs' },
      outDir: 'public/skill',
      emptyOutDir: false,
      write,
    },
  });

// Mermaid, as one classic script a render page inlines. Too large to commit, so builds make it.
export const bundleDiagrams = (): ReturnType<typeof build> =>
  build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      lib: { entry: 'src/skill/diagram.ts', formats: ['iife'], name: 'quadroDiagrams', fileName: () => 'diagram.js' },
      outDir: 'public/skill',
      emptyOutDir: false,
    },
  });

if (import.meta.main) await Promise.all([bundle(), bundleDiagrams()]);
