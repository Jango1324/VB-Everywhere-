import {
  channels,
  countSubmissions,
  parseSubmission,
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

function addSubmission(submission: Submission): void {
  submissions.unshift(submission);

  const row = document.createElement('tr');

  row.appendChild(
    createCell(
      new Date(submission.createdAt).toLocaleTimeString(),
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
    createCell(details.join(' | ') || 'Submission received'),
  );

  table.insertBefore(row, table.firstChild);

  emptyState.hidden = true;

  updateCounters();
}

function simulateSubmission(): void {
  const channel: Channel =
    channels[Math.floor(Math.random() * channels.length)];

  const days = ['Mon', 'Wed', 'Fri'];

  addSubmission({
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
}

function connect(apiUrl: string, appId: string): void {
  simulateButton.hidden = true;

  setStatus('Connecting to server...');

  try {
    const url =
      `${apiUrl.replace(/\/+$/, '')}` +
      `/api/apps/${encodeURIComponent(appId)}/stream`;

    const stream = new EventSource(url);

    stream.onopen = () => {
      setStatus('Live connection', 'connected');
    };

    stream.onmessage = (event) => {
      const submission = parseSubmission(event.data);

      if (!submission) {
        setStatus(
          'Invalid submission received - ignored',
          'disconnected',
        );
        return;
      }

      addSubmission(submission);
      setStatus('Live connection', 'connected');
    };

    stream.onerror = () => {
      setStatus(
        'Connection lost - reconnecting...',
        'disconnected',
      );
    };

    // EventSource automatically attempts reconnection.
    window.addEventListener('pagehide', () => {
      stream.close();
    });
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

const appId = params.get('appId');

const apiUrl = import.meta.env.VITE_API_URL as
  | string
  | undefined;

updateCounters();

if (appId && apiUrl) {
  connect(apiUrl, appId);
} else if (appId) {
  simulateButton.hidden = true;

  setStatus(
    'Missing VITE_API_URL configuration',
    'disconnected',
  );
} else {
  // ponytail: explicit demo mode when no appId is supplied
  // -> upgrade: launch dashboard from the IDE with appId.
  setStatus('Demo mode - Server not connected');

  simulateButton.addEventListener(
    'click',
    simulateSubmission,
  );
}