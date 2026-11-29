import { createContext, useContext, useReducer, type ReactNode } from 'react';
import type { Control, ControlType, FormIR } from '@vbe/ir';
import type { CompileError, CompileResult } from '@vbe/compiler';

export const GRID = 8;
export function snap(n: number): number {
  return Math.round(n / GRID) * GRID;
}

const PREFIX: Record<ControlType, string> = {
  Label: 'lbl',
  TextBox: 'txt',
  ListBox: 'lst',
  CheckBox: 'chk',
  CommandButton: 'cmd',
  Image: 'img',
  Slider: 'sld',
};

const DEFAULT_SIZE: Record<ControlType, { w: number; h: number }> = {
  Label: { w: 80, h: 16 },
  TextBox: { w: 120, h: 22 },
  ListBox: { w: 120, h: 60 },
  CheckBox: { w: 120, h: 18 },
  CommandButton: { w: 90, h: 24 },
  Image: { w: 80, h: 80 },
  Slider: { w: 120, h: 22 },
};

export function emptyForm(): FormIR {
  return {
    version: 1,
    form: { name: 'Form1', caption: 'Form1' },
    controls: [],
    layout: {},
  };
}

function uniqueId(ir: FormIR, type: ControlType): string {
  const prefix = PREFIX[type];
  const used = new Set(ir.controls.map((c) => c.id.toLowerCase()));
  let n = 1;
  while (used.has(`${prefix}${n}`.toLowerCase())) n++;
  return `${prefix}${n}`;
}

function defaultsFor(type: ControlType): Partial<Control> {
  switch (type) {
    case 'TextBox':
      return { input: 'text' };
    case 'ListBox':
      return { items: [] };
    default:
      return {};
  }
}

function nextTabIndex(ir: FormIR): number {
  return ir.controls.reduce((max, c) => Math.max(max, c.tabIndex), 0) + 1;
}

export type State = {
  ir: FormIR;
  selectedId: string | null;
  placing: ControlType | null;
  appId: string | null;
  ownerKey: string | null;
  // The Code window's live text, kept even when it doesn't compile (ir.code
  // only ever holds the last version that compiled cleanly, see 'setCode').
  codeDraft: string;
  codeErrors: CompileError[];
};

export type Action =
  // appId/ownerKey: restored for this form (File > Open, looked up by form
  // name in localStorage by the caller), or null for a fresh form (File > New).
  | { type: 'setIr'; ir: FormIR; appId: string | null; ownerKey: string | null }
  | { type: 'setAppId'; appId: string | null; ownerKey: string | null }
  | { type: 'setPlacing'; tool: ControlType | null }
  | { type: 'place'; controlType: ControlType; x: number; y: number }
  | { type: 'move'; id: string; x: number; y: number }
  | { type: 'update'; id: string; patch: Partial<Control> }
  | { type: 'rename'; id: string; newId: string }
  | { type: 'delete'; id: string }
  | { type: 'select'; id: string | null }
  | { type: 'setCode'; source: string; compiled: CompileResult };

// Rough MS Sans Serif advance width at 11px -- just enough to keep a
// control's default caption from clipping inside its default box.
const CHAR_WIDTH = 7;
function widthForCaption(caption: string, minWidth: number): number {
  return Math.max(minWidth, caption.length * CHAR_WIDTH + 16);
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'setIr':
      return {
        ir: action.ir,
        selectedId: null,
        placing: null,
        appId: action.appId,
        ownerKey: action.ownerKey,
        codeDraft: action.ir.code?.source ?? '',
        codeErrors: [],
      };
    case 'setAppId':
      return { ...state, appId: action.appId, ownerKey: action.ownerKey };
    case 'setPlacing':
      return { ...state, placing: action.tool };
    case 'place': {
      const id = uniqueId(state.ir, action.controlType);
      const { w: minWidth, h } = DEFAULT_SIZE[action.controlType];
      const label = `${action.controlType}${state.ir.controls.length + 1}`;
      const w = widthForCaption(label, minWidth);
      const control: Control = {
        id,
        type: action.controlType,
        label,
        tabIndex: nextTabIndex(state.ir),
        ...defaultsFor(action.controlType),
      };
      return {
        ...state,
        ir: {
          ...state.ir,
          controls: [...state.ir.controls, control],
          layout: { ...state.ir.layout, [id]: { x: snap(action.x), y: snap(action.y), w, h } },
        },
        selectedId: id,
        placing: null,
      };
    }
    case 'move':
      return {
        ...state,
        ir: {
          ...state.ir,
          layout: {
            ...state.ir.layout,
            [action.id]: { ...state.ir.layout[action.id], x: snap(action.x), y: snap(action.y) },
          },
        },
      };
    case 'update':
      return {
        ...state,
        ir: {
          ...state.ir,
          controls: state.ir.controls.map((c) => (c.id === action.id ? { ...c, ...action.patch } : c)),
        },
      };
    case 'rename': {
      const newId = action.newId.trim();
      if (!newId) return state;
      const conflict = state.ir.controls.some(
        (c) => c.id !== action.id && c.id.toLowerCase() === newId.toLowerCase(),
      );
      if (conflict) return state;
      const layout = { ...state.ir.layout };
      layout[newId] = layout[action.id];
      delete layout[action.id];
      return {
        ...state,
        selectedId: newId,
        ir: {
          ...state.ir,
          controls: state.ir.controls.map((c) => (c.id === action.id ? { ...c, id: newId } : c)),
          layout,
        },
      };
    }
    case 'delete': {
      const layout = { ...state.ir.layout };
      delete layout[action.id];
      return {
        ...state,
        selectedId: state.selectedId === action.id ? null : state.selectedId,
        ir: {
          ...state.ir,
          controls: state.ir.controls.filter((c) => c.id !== action.id),
          layout,
        },
      };
    }
    case 'select':
      return { ...state, selectedId: action.id };
    case 'setCode':
      if (action.compiled.ok) {
        return {
          ...state,
          codeDraft: action.source,
          codeErrors: [],
          ir: { ...state.ir, code: { source: action.source, ast: action.compiled.ast } },
        };
      }
      return { ...state, codeDraft: action.source, codeErrors: action.compiled.errors };
    default:
      return state;
  }
}

type StoreValue = State & { dispatch: React.Dispatch<Action> };

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    ir: emptyForm(),
    selectedId: null,
    placing: null,
    appId: null,
    ownerKey: null,
    codeDraft: '',
    codeErrors: [],
  });
  return <StoreContext.Provider value={{ ...state, dispatch }}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
