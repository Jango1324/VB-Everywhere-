import type { ControlType } from '@vbe/ir';
import { useStore } from '../store';
import Window from './Window';

const TOOLS: { type: ControlType; glyph: string; title: string }[] = [
  { type: 'Label', glyph: 'A', title: 'Label' },
  { type: 'TextBox', glyph: 'ab', title: 'TextBox' },
  { type: 'ListBox', glyph: '≡', title: 'ListBox' },
  { type: 'CheckBox', glyph: '☑', title: 'CheckBox' },
  { type: 'CommandButton', glyph: '▭', title: 'CommandButton' },
];

export default function Toolbox() {
  const { placing, dispatch } = useStore();

  return (
    <Window title="Toolbox" className="vb-toolbox">
      <div className="vb-toolbox-grid">
        {TOOLS.map((tool) => (
          <button
            type="button"
            key={tool.type}
            title={tool.title}
            className={`vb-tool-button vb-raised${placing === tool.type ? ' selected' : ''}`}
            onClick={() => dispatch({ type: 'setPlacing', tool: placing === tool.type ? null : tool.type })}
          >
            {tool.glyph}
          </button>
        ))}
      </div>
    </Window>
  );
}
