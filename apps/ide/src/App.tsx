import { useEffect, useRef, useState } from 'react';
import type { Control } from '@vbe/ir';
import { compile } from '@vbe/compiler';
import './vb6.css';
import MenuBar, { type Menu } from './components/MenuBar';
import Toolbox from './components/Toolbox';
import FormWindow from './components/FormWindow';
import CodeWindow, { type JumpTarget } from './components/CodeWindow';
import PropertiesPanel from './components/PropertiesPanel';
import PreviewWindow from './components/PreviewWindow';
import CompilingDialog from './components/CompilingDialog';
import MakeErrorDialog from './components/MakeErrorDialog';
import MakeResultDialog, { type MakeKind } from './components/MakeResultDialog';
import MsgBoxDialog from './components/MsgBoxDialog';
import NewFromTemplateDialog from './components/NewFromTemplateDialog';
import { StoreProvider, useStore, emptyForm } from './store';
import { foodbankFixture, withoutCode } from './fixtures';
import { makeApp, type MakeAppResult } from './server';
import { compileErrorMessage, defaultEventFor } from './codegen';

const APP_ID_STORAGE_PREFIX = 'vbe:appId:';
const OWNER_KEY_STORAGE_PREFIX = 'vbe:ownerKey:';

// Keyed by form name so re-opening the same form restores the appId (and its
// owner key, docs/CONTRACTS.md 5.1) its web/phone/kiosk were made under,
// instead of forking a new one / losing dashboard access.
function loadAppId(formName: string): string | null {
  try {
    return localStorage.getItem(`${APP_ID_STORAGE_PREFIX}${formName}`);
  } catch {
    return null;
  }
}

function loadOwnerKey(formName: string): string | null {
  try {
    return localStorage.getItem(`${OWNER_KEY_STORAGE_PREFIX}${formName}`);
  } catch {
    return null;
  }
}

function saveMakeIds(formName: string, appId: string, ownerKey: string | null): void {
  try {
    localStorage.setItem(`${APP_ID_STORAGE_PREFIX}${formName}`, appId);
    if (ownerKey) localStorage.setItem(`${OWNER_KEY_STORAGE_PREFIX}${formName}`, ownerKey);
  } catch {
    // storage unavailable (e.g. private browsing) -- appId/ownerKey still live in IDE state this session
  }
}

type MakeState =
  | { step: 'idle' }
  | { step: 'compiling'; label: string }
  | { step: 'result'; kind: MakeKind; result: MakeAppResult; ownerKey: string | null }
  | { step: 'error'; title: string; lines: string[] };

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
}

function Shell() {
  const { ir, selectedId, appId, ownerKey, codeErrors, dispatch } = useStore();
  const [running, setRunning] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [make, setMake] = useState<MakeState>({ step: 'idle' });
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [view, setView] = useState<'design' | 'code'>('design');
  const [jumpTo, setJumpTo] = useState<JumpTarget | null>(null);
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const jumpNonceRef = useRef(0);

  function openCode(object: string, event: JumpTarget['event']) {
    jumpNonceRef.current += 1;
    setJumpTo({ object, event, nonce: jumpNonceRef.current });
    setView('code');
  }

  // Blocks F5/Make when the Code window has an uncompiled draft open --
  // ir.code itself only ever holds the last version that compiled cleanly
  // (store.tsx 'setCode'), so this is the only place that can still be broken.
  function blockedByCodeErrors(): boolean {
    const message = compileErrorMessage(codeErrors);
    if (message) setBlockedMsg(message);
    return message !== null;
  }

  function startRun() {
    if (blockedByCodeErrors()) return;
    setRunKey((k) => k + 1);
    setRunning(true);
  }

  function startMake(kind: MakeKind, label: string) {
    if (blockedByCodeErrors()) return;
    if (ir.code) {
      const compiled = compile(ir.code.source, ir.controls);
      if (!compiled.ok) {
        setMake({
          step: 'error',
          title: 'Compile Error',
          lines: compiled.errors.map((e) => `Line ${e.line}, Col ${e.col}: ${e.message}`),
        });
        return;
      }
    }
    setMake({ step: 'compiling', label });
    makeApp(ir, appId ?? undefined, ownerKey)
      .then((result) => {
        const effectiveOwnerKey = result.ownerKey ?? ownerKey;
        saveMakeIds(ir.form.name, result.appId, effectiveOwnerKey);
        dispatch({ type: 'setAppId', appId: result.appId, ownerKey: effectiveOwnerKey });
        setMake({ step: 'result', kind, result, ownerKey: effectiveOwnerKey });
      })
      .catch((err) =>
        setMake({ step: 'error', title: 'Server Error', lines: [err instanceof Error ? err.message : String(err)] }),
      );
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'F5') {
        e.preventDefault();
        startRun();
      } else if (e.key === 'F7') {
        e.preventDefault();
        setView(e.shiftKey ? 'design' : 'code');
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedId &&
        !running &&
        view === 'design' &&
        !isEditableTarget(e.target)
      ) {
        dispatch({ type: 'delete', id: selectedId });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, dispatch, running, view]);

  const menus: Menu[] = [
    {
      label: 'File',
      items: [
        { label: 'New', onSelect: () => dispatch({ type: 'setIr', ir: emptyForm(), appId: null, ownerKey: null }) },
        { label: 'New from template...', onSelect: () => setShowTemplatePicker(true) },
        {
          label: 'Open...',
          onSelect: () =>
            dispatch({
              type: 'setIr',
              ir: foodbankFixture,
              appId: loadAppId(foodbankFixture.form.name),
              ownerKey: loadOwnerKey(foodbankFixture.form.name),
            }),
        },
        {
          label: 'Open (no code)...',
          onSelect: () => {
            const ir = withoutCode(foodbankFixture);
            dispatch({ type: 'setIr', ir, appId: loadAppId(ir.form.name), ownerKey: loadOwnerKey(ir.form.name) });
          },
        },
      ],
    },
    { label: 'Run', items: [{ label: 'Start  F5', onSelect: startRun }] },
    {
      label: 'View',
      items: [
        { label: 'Code  F7', onSelect: () => setView('code') },
        { label: 'Object  Shift+F7', onSelect: () => setView('design') },
      ],
    },
    {
      label: 'Make',
      items: [
        { label: 'Make Web App...', onSelect: () => startMake('web', 'Compiling Web App...') },
        { label: 'Make Phone Line...', onSelect: () => startMake('phone', 'Compiling Phone Line...') },
        { label: 'Make Kiosk...', onSelect: () => startMake('kiosk', 'Compiling Kiosk...') },
      ],
    },
    { label: 'Help', items: [{ label: 'About VB Everywhere...', disabled: true }] },
  ];

  return (
    <div className="vb-shell">
      <div className="vb-titlebar">VB Everywhere - [design]</div>
      <MenuBar menus={menus} />
      <div className="vb-mdi">
        <Toolbox />
        {view === 'code' ? (
          <CodeWindow key={ir.form.name} jumpTo={jumpTo} />
        ) : (
          <FormWindow
            onOpenControl={(control: Control) => openCode(control.id, defaultEventFor(control.type))}
            onOpenForm={() => openCode('Form', 'Load')}
          />
        )}
        <PropertiesPanel />
      </div>
      {running && <PreviewWindow key={runKey} ir={ir} onClose={() => setRunning(false)} />}

      {blockedMsg && <MsgBoxDialog title="VB Everywhere" text={blockedMsg} onOk={() => setBlockedMsg(null)} />}

      {showTemplatePicker && (
        <NewFromTemplateDialog
          onLoad={(templateIr) => {
            dispatch({ type: 'setIr', ir: templateIr, appId: null, ownerKey: null });
            setShowTemplatePicker(false);
          }}
          onCancel={() => setShowTemplatePicker(false)}
        />
      )}

      {make.step === 'compiling' && <CompilingDialog label={make.label} />}
      {make.step === 'result' && (
        <MakeResultDialog kind={make.kind} result={make.result} ownerKey={make.ownerKey} onOk={() => setMake({ step: 'idle' })} />
      )}
      {make.step === 'error' && (
        <MakeErrorDialog title={make.title} lines={make.lines} onOk={() => setMake({ step: 'idle' })} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
