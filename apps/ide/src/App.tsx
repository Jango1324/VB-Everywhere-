import { mock } from '@vbe/ir';

// Real (non-type-only) import so this file also proves @vbe/ir resolves
// through Vite without a build step. No UI beyond the title yet.
void mock;

export default function App() {
  return <div>VB Everywhere IDE</div>;
}
