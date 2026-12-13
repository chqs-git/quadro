import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, snippetCompletion, type Completion, type CompletionContext } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { bracketMatching, HighlightStyle, indentOnInput, StreamLanguage, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { linter, lintGutter, lintKeymap, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { highlightSelectionMatches } from '@codemirror/search';
import { Annotation, EditorState } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { pathProblem } from '../canvas/shapes.ts';

export interface NodeChoice {
  id: string;
  label: string;
}

export interface EditorOptions {
  doc: string;
  onchange: (doc: string) => void;
  nodes: () => NodeChoice[];
}

export interface ScriptEditor {
  setDoc(doc: string): void;
  // The engine's error, drawn on the line it names, and the ids no node answers to.
  setProblems(error: string | null, dangling: string[]): void;
  focus(): void;
  destroy(): void;
}

const API: Completion[] = [
  snippetCompletion('on_click("${id}", () => {\n\t${}\n});', { label: 'on_click', detail: '(id, handler)', info: 'runs when that node is clicked' }),
  snippetCompletion('every(${1}, () => {\n\t${}\n});', { label: 'every', detail: '(secs, handler)', info: 'runs on the wall clock, 1 s at least' }),
  snippetCompletion('now("${%H:%M}")', { label: 'now', detail: '(format)', info: 'the instant this run is for, strftime' }),
  snippetCompletion('theme_color(${0})', { label: 'theme_color', detail: '(slot)', info: '"#rrggbb" from the board palette' }),
  snippetCompletion('read_json("${file}")', { label: 'read_json', detail: '(file)', info: "a file the board's data block names" }),
  snippetCompletion('set_text("${id}", ${text})', { label: 'set_text', detail: '(id, markdown)', info: "a text node's text" }),
  snippetCompletion('set_color("${id}", "${color}")', { label: 'set_color', detail: '(id, color)', info: '"1"–"6", a role, "#rrggbb", "" clears' }),
  snippetCompletion('move_node("${id}", ${x}, ${y})', { label: 'move_node', detail: '(id, x, y)', info: 'top-left, board coordinates' }),
  snippetCompletion('resize_node("${id}", ${width}, ${height})', { label: 'resize_node', detail: '(id, w, h)', info: 'both above zero' }),
  snippetCompletion('set_theme("${name}")', { label: 'set_theme', detail: '(name)', info: 'a preset name' }),
  snippetCompletion('set_var("${name}", ${value})', { label: 'set_var', detail: '(name, value)', info: 'every {{name}} on the board' }),
  snippetCompletion('get_var("${name}")', { label: 'get_var', detail: '(name)', info: "a board var's value" }),
  snippetCompletion('panel("${title}", [\n\t${}\n]);', { label: 'panel', detail: '(title, widgets)', info: 'controls on the left edge' }),
].map((completion) => ({ ...completion, type: 'function', boost: 1 }));

const external = Annotation.define<boolean>();

const LINE = /\(line (\d+)\)$/;

function complete(nodes: () => NodeChoice[]) {
  return (context: CompletionContext) => {
    const inside = syntaxTree(context.state).resolveInner(context.pos, -1);

    // Inside a string, the board's node ids; their own text says which is which.
    if (inside.name === 'String') {
      return {
        from: inside.from + 1,
        to: Math.max(inside.from + 1, inside.to - 1),
        options: nodes().map(({ id, label }) => ({ label: id, detail: label, type: 'constant' })),
        validFor: /^[\w-]*$/,
      };
    }

    const word = context.matchBefore(/\w*/);
    if (!word || (word.from === word.to && !context.explicit)) return null;

    return { from: word.from, options: API, validFor: /^\w*$/ };
  };
}

const theme = EditorView.theme({
  '&': { height: '100%', background: 'var(--field)', color: 'var(--fg)', borderRadius: 'var(--radius-s)', fontSize: 'var(--text-s)' },
  '&.cm-focused': { outline: '2px solid var(--accent)', outlineOffset: '1px' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.5' },
  '.cm-content': { caretColor: 'var(--fg)' },
  '.cm-cursor': { borderLeftColor: 'var(--fg)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { background: 'var(--selected) !important' },
  '.cm-gutters': { background: 'transparent', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { background: 'var(--hover)' },
  '.cm-matchingBracket': { background: 'var(--selected)', outline: 'none' },
  '.cm-selectionMatch': { background: 'var(--hover)' },
  '.cm-tooltip': { border: '1px solid var(--edge)', borderRadius: 'var(--radius-s)', background: 'var(--surface)', color: 'var(--fg)', boxShadow: 'var(--shadow)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: 'var(--selected)', color: 'var(--fg)' },
  '.cm-completionDetail': { color: 'var(--muted)', fontStyle: 'normal' },
  '.cm-completionInfo': { padding: 'var(--space-1) var(--space-2)' },
  '.cm-diagnostic-error, .cm-diagnostic-warning': { borderLeft: '2px solid var(--warn)' },
  '.cm-lintRange-error, .cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--warn)' },
  // CodeMirror's own gutter icons are another icon set: a dot in the theme's warning colour instead.
  '.cm-lint-marker-error, .cm-lint-marker-warning': {
    content: 'normal',
    boxSizing: 'border-box',
    width: '0.5em',
    height: '0.5em',
    margin: '0.25em',
    border: '1.5px solid var(--warn)',
    borderRadius: '50%',
  },
  '.cm-lint-marker-error': { background: 'var(--warn)' },
});

// Coloured from the board's own palette, so a script reads in the board's theme.
const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword], color: 'var(--slot-6, var(--accent))' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--slot-7, var(--fg))' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--slot-5, var(--fg))' },
  { tag: tags.comment, color: 'var(--muted)' },
  { tag: tags.function(tags.variableName), color: 'var(--accent)' },
  { tag: tags.propertyName, color: 'var(--slot-1, var(--fg))' },
  { tag: tags.tagName, color: 'var(--slot-6, var(--accent))' },
]);

export function createScriptEditor(parent: HTMLElement, { doc, onchange, nodes }: EditorOptions): ScriptEditor {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightSelectionMatches(),
        autocompletion({ icons: false }),
        lintGutter(),
        javascript(),
        javascriptLanguage.data.of({ autocomplete: complete(nodes) }),
        syntaxHighlighting(highlight),
        EditorState.tabSize.of(2),
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...completionKeymap, ...lintKeymap, indentWithTab]),
        theme,
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((transaction) => transaction.annotation(external))) onchange(update.state.doc.toString());
        }),
      ],
    }),
  });

  return {
    setDoc(next) {
      const current = view.state.doc.toString();
      if (next !== current) view.dispatch({ changes: { from: 0, to: current.length, insert: next }, annotations: external.of(true) });
    },

    setProblems(error, dangling) {
      const { doc: text } = view.state;
      const diagnostics: Diagnostic[] = [];

      const line = error ? Number(LINE.exec(error)?.[1]) : NaN;
      if (error && line >= 1 && line <= text.lines) {
        const { from, to } = text.line(line);
        diagnostics.push({ from, to, severity: 'error', message: error });
      }

      const source = text.toString();
      for (const id of dangling) {
        for (let at = source.indexOf(id); at !== -1; at = source.indexOf(id, at + id.length)) {
          diagnostics.push({ from: at, to: at + id.length, severity: 'warning', message: `no node has the id ${id}` });
        }
      }

      view.dispatch(setDiagnostics(view.state, diagnostics));
    },

    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}

export interface PathEditor {
  focus(): void;
  destroy(): void;
}

// Commands as keywords and numbers as numbers, and pasted markup as tags and attributes.
const pathLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^<\/?[\w:-]+/) || stream.match(/^\/?>/)) return 'tagName';
    if (stream.match(/^[A-Za-z][\w:-]*(?=\s*=)/)) return 'propertyName';
    if (stream.match(/^[A-Za-z]/)) return 'keyword';
    if (stream.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/)) return 'number';
    stream.next();

    return null;
  },
});

const pathLint = linter((view) => {
  const problem = pathProblem(view.state.doc.toString());

  return problem ? [{ from: problem.from, to: Math.max(problem.to, problem.from), severity: 'error', message: problem.message }] : [];
}, { delay: 200 });

export function createPathEditor(parent: HTMLElement, doc: string, onchange: (doc: string) => void): PathEditor {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        history(),
        drawSelection(),
        lintGutter(),
        pathLanguage,
        pathLint,
        syntaxHighlighting(highlight),
        EditorView.lineWrapping,
        keymap.of([...defaultKeymap, ...historyKeymap, ...lintKeymap]),
        theme,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onchange(update.state.doc.toString());
        }),
      ],
    }),
  });

  return { focus: () => view.focus(), destroy: () => view.destroy() };
}
