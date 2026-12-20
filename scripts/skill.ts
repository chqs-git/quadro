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

if (import.meta.url === `file://${process.argv[1]}`) await bundle();
