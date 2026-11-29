import { useEffect, useState } from 'react';
import { compile } from '@vbe/compiler';
import './vb6.css';
import MenuBar, { type Menu } from './components/MenuBar';
import Toolbox from './components/Toolbox';
import FormWindow from './components/FormWindow';
import PropertiesPanel from './components/PropertiesPanel';
import PreviewWindow from './components/PreviewWindow';
import CompilingDialog from './components/CompilingDialog';
import MakeErrorDialog from './components/MakeErrorDialog';
import MakeResultDialog, { type MakeKind } from './components/MakeResultDialog';
import { StoreProvider, useStore, emptyForm } from './store';
import { foodbankFixture, withoutCode } from './fixtures';
import { makeApp, type MakeAppResult } from './server';

const APP_ID_STORAGE_PREFIX = 'vbe:appId:';

// Keyed by form name so re-opening the same form restores the appId its
// web/phone/kiosk were made under, instead of forking a new one.
function loadAppId(formName: string): string | null {
  try {
    return localStorage.getItem(`${APP_ID_STORAGE_PREFIX}${formName}`);
  } catch {
    return null;
  }
}

function saveAppId(formName: string, appId: string): void {
  try {
    localStorage.setItem(`${APP_ID_STORAGE_PREFIX}${formName}`, appId);
  } catch {
    // storage unavailable (e.g. private browsing) -- appId still lives in IDE state this session
  }
}

type MakeState =
  | { step: 'idle' }
  | { step: 'compiling'; label: string }
  | { step: 'result'; kind: MakeKind; result: MakeAppResult }
  | { step: 'error'; title: string; lines: string[] };

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
}

function Shell() {
  const { ir, selectedId, appId, dispatch } = useStore();
  const [running, setRunning] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [make, setMake] = useState<MakeState>({ step: 'idle' });

  function startRun() {
    setRunKey((k) => k + 1);
    setRunning(true);
  }

  function startMake(kind: MakeKind, label: string) {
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
    makeApp(ir, appId ?? undefined)
      .then((result) => {
        saveAppId(ir.form.name, result.appId);
        dispatch({ type: 'setAppId', appId: result.appId });
        setMake({ step: 'result', kind, result });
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
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !running && !isEditableTarget(e.target)) {
        dispatch({ type: 'delete', id: selectedId });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, dispatch, running]);

  const menus: Menu[] = [
    {
      label: 'File',
      items: [
        { label: 'New', onSelect: () => dispatch({ type: 'setIr', ir: emptyForm(), appId: null }) },
        {
          label: 'Open...',
          onSelect: () => dispatch({ type: 'setIr', ir: foodbankFixture, appId: loadAppId(foodbankFixture.form.name) }),
        },
        {
          label: 'Open (no code)...',
          onSelect: () => {
            const ir = withoutCode(foodbankFixture);
            dispatch({ type: 'setIr', ir, appId: loadAppId(ir.form.name) });
          },
        },
      ],
    },
    { label: 'Run', items: [{ label: 'Start  F5', onSelect: startRun }] },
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
        <FormWindow />
        <PropertiesPanel />
      </div>
      {running && <PreviewWindow key={runKey} ir={ir} onClose={() => setRunning(false)} />}

      {make.step === 'compiling' && <CompilingDialog label={make.label} />}
      {make.step === 'result' && (
        <MakeResultDialog kind={make.kind} result={make.result} onOk={() => setMake({ step: 'idle' })} />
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
