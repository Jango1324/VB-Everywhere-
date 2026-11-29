import './vb6.css';
import MenuBar, { type Menu } from './components/MenuBar';
import Toolbox from './components/Toolbox';
import FormWindow from './components/FormWindow';
import PropertiesPanel from './components/PropertiesPanel';

const MENUS: Menu[] = [
  {
    label: 'File',
    items: [
      { label: 'Open...', disabled: true },
      { label: 'Open (no code)...', disabled: true },
    ],
  },
  { label: 'Run', items: [{ label: 'Start  F5', disabled: true }] },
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

export default function App() {
  return (
    <div className="vb-shell">
      <div className="vb-titlebar">VB Everywhere - [design]</div>
      <MenuBar menus={MENUS} />
      <div className="vb-mdi">
        <Toolbox />
        <FormWindow />
        <PropertiesPanel />
      </div>
    </div>
  );
}
