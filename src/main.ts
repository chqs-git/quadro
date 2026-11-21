import { mount } from 'svelte';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@xyflow/svelte/dist/style.css';
import './board/chrome.css';
import { loadCore } from './core.ts';
import App from './App.svelte';

await loadCore();
mount(App, { target: document.getElementById('app') as HTMLElement });
