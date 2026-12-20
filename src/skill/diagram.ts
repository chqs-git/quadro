import { diagramSvg } from '../board/diagram.ts';
import type { ChartLook } from '../canvas/style.ts';

// Swaps each mermaid placeholder the render left for its drawing; one that will not parse stays as code.
async function draw(pre: HTMLElement): Promise<void> {
  try {
    const colors: string[] = JSON.parse(pre.dataset.colors ?? '[]');
    const look: ChartLook = JSON.parse(pre.dataset.look ?? '{}');
    const font = getComputedStyle(pre.parentElement ?? pre).fontFamily;
    const drawing = document.createElement('div');
    drawing.className = 'diagram';
    drawing.innerHTML = await diagramSvg(pre.textContent ?? '', font, colors, look);
    if (look.text !== null) drawing.style.color = colors[look.text];
    pre.replaceWith(drawing);
  } catch {
    pre.classList.add('failed');
  }
}

document.querySelectorAll<HTMLElement>('pre.diagram[data-look]').forEach(draw);
