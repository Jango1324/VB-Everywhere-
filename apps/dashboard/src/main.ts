import {
  channels,
  countSubmissions,
  getAppId,
  getOwnerKey,
  parseSubmission,
  parseSubmissionList,
  resolveApiBase,
} from './submissions';

import type {
  Channel,
  Submission,
} from './submissions';

const submissions: Submission[] = [];

function getElement(id: string): HTMLElement {
  const node = document.getElementById(id);

  if (!node) {
    throw new Error(`Missing dashboard element: ${id}`);
  }

  return node;
}

const table = getElement('submissions');
const status = getElement('connection-status');
const emptyState = getElement('empty-state');
const simulateButton = getElement('simulate');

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

function render(): void {
  table.textContent = '';

  const sorted = submissions.slice().sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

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

    const fields = submission.data;
    const details: string[] = [];

    if (fields.txtHouseholdSize !== undefined) {
      details.push(
        `Household: ${String(fields.txtHouseholdSize)}`,
      );
    }

    if (fields.lstPickupDay !== undefined) {
      details.push(
        `Pickup: ${String(fields.lstPickupDay)}`,
      );
    }

    if (typeof fields.chkDelivery === 'boolean') {
      details.push(
        `Delivery: ${fields.chkDelivery ? 'Yes' : 'No'}`,
      );
    }

    row.appendChild(
      createCell(
        details.join(' | ') || 'Submission received',
      ),
    );

    table.appendChild(row);
  }

  emptyState.hidden = submissions.length > 0;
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

const params = new URLSearchParams(
  window.location.search,
);

const demo = params.get('demo') === '1';

const appId = getAppId(
  window.location.pathname,
  window.location.search,
);

const ownerKey = getOwnerKey(window.location.search);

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
} else {
  simulateButton.hidden = true;

  setStatus(
    'No app id in URL - add ?demo=1 to see sample data',
    'disconnected',
  );
}