import { useEffect, useState } from 'react';
import './vb6.css';
import MenuBar, { type Menu } from './components/MenuBar';
import Toolbox from './components/Toolbox';
import FormWindow from './components/FormWindow';
import PropertiesPanel from './components/PropertiesPanel';
import PreviewWindow from './components/PreviewWindow';
import { StoreProvider, useStore } from './store';
import { foodbankFixture, withoutCode } from './fixtures';

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
}

function Shell() {
  const { ir, selectedId, dispatch } = useStore();
  const [running, setRunning] = useState(false);
  const [runKey, setRunKey] = useState(0);

  function startRun() {
    setRunKey((k) => k + 1);
    setRunning(true);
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
        { label: 'Open...', onSelect: () => dispatch({ type: 'setIr', ir: foodbankFixture }) },
        { label: 'Open (no code)...', onSelect: () => dispatch({ type: 'setIr', ir: withoutCode(foodbankFixture) }) },
      ],
    },
    { label: 'Run', items: [{ label: 'Start  F5', onSelect: startRun }] },
    {
      label: 'Make',
      items: [
        { label: 'Make Web App...', disabled: true },
        { label: 'Make Phone Line...', disabled: true },
        { label: 'Make Kiosk...', disabled: true },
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
