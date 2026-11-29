import type { Control } from '@vbe/ir';

import {
  channels,
  countSubmissions,
  getAppId,
  getOwnerKey,
  stripOwnerKeyFromUrl,
  parseSubmission,
  parseSubmissionList,
  resolveApiBase,
  buildCsv,
  csvFilename,
  inputFields,
  unionFields,
} from './submissions';

import type {
  Channel,
  Field,
  Submission,
} from './submissions';

const submissions: Submission[] = [];
let activeFilter: Channel | 'all' = 'all';
let formName: string | null = null;
// Input fields of the current form (TextBox/ListBox/CheckBox, from GET
// /b/:appId), in display order -- null until that fetch resolves, in which
// case the table/export fall back to unionFields of whatever's been seen
// (demo mode has no form to fetch at all).
let formFields: Field[] | null = null;

function getElement(id: string): HTMLElement {
  const node = document.getElementById(id);

  if (!node) {
    throw new Error(`Missing dashboard element: ${id}`);
  }

  return node;
}

const table = getElement('submissions');
const tableHeadRow = getElement('submissions-head-row');
const status = getElement('connection-status');
const emptyState = getElement('empty-state');
const simulateButton = getElement('simulate');
const exportButton = getElement('export-csv');
const filterButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.filter-button'),
);

for (const button of filterButtons) {
  button.addEventListener('click', () => {
    activeFilter = (button.dataset.filter as Channel | 'all') ?? 'all';
    for (const b of filterButtons) {
      b.classList.toggle('active', b === button);
    }
    render();
  });
}

exportButton.addEventListener('click', () => {
  const visible = visibleSubmissions();
  const csv = buildCsv(visible, currentFields(visible));
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = csvFilename(formName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

function setStatus(
  message: string,
  className = '',
): void {
  status.textContent = message;
  status.className = className;
}

function updateCounters(): void {
  const counts = countSubmissions(submissions);

  getElement('total-count').textContent =
    String(counts.total);

  for (const channel of channels) {
    getElement(`${channel}-count`).textContent =
      String(counts[channel]);
  }
}

function createCell(text: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  cell.textContent = text;
  return cell;
}

function visibleSubmissions(): Submission[] {
  const filtered =
    activeFilter === 'all'
      ? submissions
      : submissions.filter((s) => s.channel === activeFilter);

  return filtered
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

// The form's own input fields when known (from GET /b/:appId), else a
// fallback built from whatever keys the visible submissions actually have.
function currentFields(visible: Submission[]): Field[] {
  return formFields ?? unionFields(visible);
}

// Time and Channel are static <th>s already in index.html; everything after
// them is rebuilt here to match the current fields, one <th> per field,
// textContent only (never innerHTML -- a form's field label is author-chosen
// text, not markup).
function renderHead(fields: Field[]): void {
  while (tableHeadRow.children.length > 2) {
    tableHeadRow.removeChild(tableHeadRow.lastChild as Node);
  }
  for (const field of fields) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = field.label;
    tableHeadRow.appendChild(th);
  }
}

function render(): void {
  table.textContent = '';

  const sorted = visibleSubmissions();
  const fields = currentFields(sorted);
  renderHead(fields);

  for (const submission of sorted) {
    const row = document.createElement('tr');

    row.appendChild(
      createCell(
        new Date(submission.createdAt).toLocaleString(),
      ),
    );

    const channelCell = createCell(
      submission.channel.toUpperCase(),
    );

    channelCell.className =
      `channel ${submission.channel}`;

    row.appendChild(channelCell);

    for (const field of fields) {
      const value = submission.data[field.id];
      row.appendChild(createCell(value === undefined ? '' : String(value)));
    }

    table.appendChild(row);
  }

  emptyState.hidden = sorted.length > 0;
  updateCounters();
}

function simulateSubmission(): void {
  const channel: Channel =
    channels[Math.floor(Math.random() * channels.length)];

  const days = ['Mon', 'Wed', 'Fri'];

  submissions.push({
    channel,
    createdAt: new Date().toISOString(),
    data: {
      txtHouseholdSize:
        String(Math.floor(Math.random() * 6) + 1),

      lstPickupDay:
        days[Math.floor(Math.random() * days.length)],

      chkDelivery: Math.random() > 0.5,
    },
  });

  render();
}

// GET /b/:appId is the public signed bundle (CLAUDE.md 6.5) -- fetched here
// for the form's display name (CSV filename) and its controls (table/export
// columns), so there's no need to verify the signature the way the
// kiosk/web renderer does.
async function loadFormBundle(apiUrl: string, appId: string): Promise<void> {
  try {
    const response = await fetch(
      `${apiUrl}/b/${encodeURIComponent(appId)}`,
      { cache: 'no-store' },
    );
    if (!response.ok) return;

    const body = (await response.json()) as { form?: { form?: { name?: string }; controls?: Control[] } };
    if (typeof body.form?.form?.name === 'string') {
      formName = body.form.form.name;
    }
    if (Array.isArray(body.form?.controls)) {
      formFields = inputFields(body.form.controls);
      render();
    }
  } catch {
    // formName/formFields stay null -- csvFilename falls back to "export",
    // and the table/export fall back to unionFields of whatever's been seen
  }
}

function connect(apiUrl: string, appId: string, ownerKey: string | null): void {
  simulateButton.hidden = true;

  const base = apiUrl.replace(/\/+$/, '');
  const endpoint =
    `${base}/api/apps/${encodeURIComponent(appId)}`;

  // ?key= -- the only way to authenticate an EventSource, which can't set
  // headers (docs/CONTRACTS.md 5.1); reused for the plain fetch below too.
  const keyParam = ownerKey ? `key=${encodeURIComponent(ownerKey)}` : '';

  let stream: EventSource;
  let loading = false;
  let refreshPending = false;
  let connected = false;
  let closed = false;

  async function refresh(): Promise<void> {
    if (closed) return;

    if (loading) {
      refreshPending = true;
      return;
    }

    loading = true;

    try {
      const response = await fetch(
        `${endpoint}/submissions?${keyParam}`,
        { cache: 'no-store' },
      );

      if (response.status === 401) {
        closed = true;
        stream?.close();
        setStatus('Owner key required', 'disconnected');
        return;
      }

      if (!response.ok) {
        throw new Error('Unable to load submissions.');
      }

      const result: unknown = await response.json();
      const loaded = parseSubmissionList(result);

      if (closed) return;

      submissions.length = 0;

      for (const submission of loaded) {
        submissions.push(submission);
      }

      render();

      setStatus(
        connected
          ? 'Live connection'
          : 'Submissions loaded - Connecting to live stream',
        connected ? 'connected' : '',
      );
    } catch {
      if (!closed) {
        setStatus(
          'Unable to load submissions',
          'disconnected',
        );
      }
    } finally {
      loading = false;

      if (refreshPending && !closed) {
        refreshPending = false;
        void refresh();
      }
    }
  }

  setStatus('Connecting to server...');

  try {
    stream = new EventSource(`${endpoint}/stream?${keyParam}`);

    stream.onopen = () => {
      connected = true;
      void refresh();
    };

    function onSubmission(event: MessageEvent): void {
      if (!parseSubmission(event.data)) {
        setStatus(
          'Unexpected live event - Refreshing submissions',
        );
      }

      // ponytail: reload the authoritative submission list
      // on each live event to avoid duplicate entries.
      // -> upgrade: merge events using stable submission IDs.
      void refresh();
    }

    stream.onmessage = onSubmission;

    stream.addEventListener(
      'submission',
      onSubmission,
    );

    stream.onerror = () => {
      if (closed) return;
      connected = false;

      setStatus(
        'Connection lost - Reconnecting...',
        'disconnected',
      );
    };

    window.addEventListener('pagehide', () => {
      closed = true;
      stream.close();
    });

    void refresh();
  } catch {
    setStatus(
      'Unable to connect to server',
      'disconnected',
    );
  }
}

function ownerKeyStorageKey(appId: string): string {
  return `vbe:ownerKey:${appId}`;
}

// ?key= is a one-time carrier, never a persistent address: on arrival, save
// it to sessionStorage (scoped to this appId) and scrub it from the address
// bar immediately, so it never sits there, in browser history, or in a
// shared screenshot/link. From then on it's read back from sessionStorage.
function resolveOwnerKey(appId: string): string | null {
  const storageKey = ownerKeyStorageKey(appId);
  const fromUrl = getOwnerKey(window.location.search);

  if (fromUrl) {
    try {
      sessionStorage.setItem(storageKey, fromUrl);
    } catch {
      // sessionStorage unavailable (e.g. private browsing) -- falls through
      // to returning fromUrl directly below, for this page load only
    }
    history.replaceState(null, '', stripOwnerKeyFromUrl(window.location.href));
  }

  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return fromUrl;
  }
}

const params = new URLSearchParams(
  window.location.search,
);

const demo = params.get('demo') === '1';

const appId = getAppId(
  window.location.pathname,
  window.location.search,
);

const ownerKey = appId ? resolveOwnerKey(appId) : null;

const apiUrl = resolveApiBase(
  import.meta.env.VITE_API_URL as string | undefined,
  import.meta.env.DEV,
  window.location.origin,
);

render();

if (demo) {
  setStatus('Demo mode (?demo=1) - showing sample data');

  simulateButton.addEventListener(
    'click',
    simulateSubmission,
  );
} else if (appId) {
  connect(apiUrl, appId, ownerKey);
  void loadFormBundle(apiUrl, appId);
} else {
  simulateButton.hidden = true;

  setStatus(
    'No app id in URL - add ?demo=1 to see sample data',
    'disconnected',
  );
}