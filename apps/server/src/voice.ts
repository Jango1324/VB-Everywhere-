// Phone line call flow (CLAUDE.md section 6.5 "/voice/:appId", docs/EVENTS.md
// section 8 "Phone line"). Runs the SAME engine as the web (@vbe/runtime-ref)
// so validation can never drift between channels (CLAUDE.md section 1).
//
// Pure logic only -- no sqlite, no HTTP. app.ts loads the FormIR and the
// saved call row, calls handleVoice(), then persists whatever it returns.

import type { Control, FormIR, Value } from '@vbe/ir';
import { createSession, restoreSession, isNumericString } from '@vbe/runtime-ref';

const GATHER_TIMEOUT = 5;
const SPEECH_TIMEOUT = 3; // seconds of silence before Twilio finalizes a speech result
const SPEECH_GATHER_TIMEOUT = 6; // no-input timeout for speech fields specifically

export interface TwilioParams {
  CallSid: string;
  Digits?: string;
  SpeechResult?: string;
}

export interface CallRow {
  callSid: string;
  appId: string;
  saved: string;
  controlIndex: number;
  noInputCount: number;
  // 1 while controlIndex points at a field the submit check flagged (not the
  // normal forward sequence) -- a clean answer should go straight back to
  // submit instead of resuming the question order (docs/CONTRACTS.md 4.1).
  reasking: number;
  // 1 while waiting on the "press 1 if that's right, or 2 to say it again"
  // readback of a speech answer -- names get cut off/mistranscribed often
  // enough that we confirm before it ever reaches the runtime.
  confirming: number;
  pendingValue: string | null;
}

export interface VoiceResult {
  twiml: string;
  row: CallRow | null; // null = call finished, delete any saved row
  submission?: Record<string, Value>;
}

export function inputControls(ir: FormIR): Control[] {
  return ir.controls
    .filter((c) => c.type === 'TextBox' || c.type === 'ListBox' || c.type === 'CheckBox')
    .sort((a, b) => a.tabIndex - b.tabIndex);
}

export function submitControl(ir: FormIR): Control | undefined {
  return ir.controls.filter((c) => c.type === 'CommandButton').sort((a, b) => a.tabIndex - b.tabIndex)[0];
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function say(text: string): string {
  return `<Say>${xmlEscape(text)}</Say>`;
}

function hangupWith(text: string): string {
  return `<Response>${say(text)}<Hangup/></Response>`;
}

// Avoids "Need home delivery?." when a label already ends its own sentence.
function withEndPunctuation(label: string): string {
  const trimmed = label.trim();
  return /[.?!]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function questionPrompt(c: Control): string {
  const label = withEndPunctuation(c.label);
  if (c.type === 'ListBox') {
    const options = (c.items ?? []).map((item, i) => `Press ${i + 1} for ${item}`).join('. ');
    return `${label} ${options}.`;
  }
  if (c.type === 'CheckBox') return `${label} Press 1 for yes, 2 for no.`;
  if (c.input === 'number' || c.input === 'phone') return `${label} Then press pound.`;
  return c.label; // free text -> speech
}

function isDtmf(c: Control): boolean {
  return c.type === 'ListBox' || c.type === 'CheckBox' || c.input === 'number' || c.input === 'phone';
}

function gatherFor(appId: string, c: Control, prompt: string): string {
  const action = `/voice/${appId}`;
  if (!isDtmf(c)) {
    // free text -> speech, but still accept "*" by dtmf to repeat the question.
    // speechTimeout (not "auto") + the explicit model/enhanced/language tuning
    // stop Twilio from cutting a name off mid-word; actionOnEmptyResult means a
    // true no-input still reaches us, which re-asks once (below) before hangup.
    return (
      `<Response><Gather input="speech dtmf" action="${action}" method="POST" ` +
      `speechTimeout="${SPEECH_TIMEOUT}" timeout="${SPEECH_GATHER_TIMEOUT}" speechModel="phone_call" ` +
      `enhanced="true" language="en-CA" actionOnEmptyResult="true">${say(prompt)}</Gather></Response>`
    );
  }
  const numDigits = c.type === 'TextBox' ? '' : ' numDigits="1"';
  const finishOnKey = c.type === 'TextBox' ? ' finishOnKey="#"' : ' finishOnKey=""';
  return (
    `<Response><Gather input="dtmf" action="${action}" method="POST" ` +
    `timeout="${GATHER_TIMEOUT}"${finishOnKey}${numDigits} actionOnEmptyResult="true">${say(prompt)}</Gather></Response>`
  );
}

function confirmPrompt(value: string): string {
  return `I heard ${value}. Press 1 if that's right, or 2 to say it again.`;
}

// The readback itself is a plain yes/no digit press, never speech.
function confirmGatherFor(appId: string, pendingValue: string, prefix = ''): string {
  const action = `/voice/${appId}`;
  return (
    `<Response><Gather input="dtmf" action="${action}" method="POST" ` +
    `timeout="${GATHER_TIMEOUT}" numDigits="1" finishOnKey="" actionOnEmptyResult="true">` +
    `${say(`${prefix}${confirmPrompt(pendingValue)}`)}</Gather></Response>`
  );
}

type ParsedAnswer =
  | { kind: 'value'; value: Value }
  | { kind: 'repeat' }
  | { kind: 'invalid' }
  | { kind: 'empty' };

function parseAnswer(c: Control, params: TwilioParams): ParsedAnswer {
  const digits = (params.Digits ?? '').trim();
  const speech = (params.SpeechResult ?? '').trim();

  if (digits === '*') return { kind: 'repeat' };
  if (digits === '' && speech === '') return { kind: 'empty' };

  if (c.type === 'CheckBox') {
    if (digits === '1') return { kind: 'value', value: true };
    if (digits === '2') return { kind: 'value', value: false };
    return { kind: 'invalid' };
  }
  if (c.type === 'ListBox') {
    const items = c.items ?? [];
    const n = Number(digits);
    if (Number.isInteger(n) && n >= 1 && n <= items.length) return { kind: 'value', value: items[n - 1] };
    return { kind: 'invalid' };
  }
  if (c.input === 'number' || c.input === 'phone') {
    return digits === '' ? { kind: 'invalid' } : { kind: 'value', value: digits };
  }
  const text = speech || digits;
  return text === '' ? { kind: 'invalid' } : { kind: 'value', value: text };
}

// Mirrors @vbe/runtime-ref's built-in submit checks (docs/CONTRACTS.md 4.1) so
// the phone line can work out *which* control a submit-time msgbox is about --
// the Effect itself doesn't carry an id (docs/EVENTS.md section 11, not yet
// agreed). shortcut: duplicates that rule order; upgrade: drop this once
// msgbox effects carry `id`.
function controlFails(c: Control, value: Value | undefined): boolean {
  if (c.type === 'CheckBox') return !!c.required && value !== true;
  const text = String(value ?? '');
  if (c.required && text.trim().length === 0) return true;
  if (c.type === 'TextBox' && c.input === 'number' && text.trim().length > 0) {
    if (!isNumericString(text)) return true;
    const n = parseFloat(text);
    if ((c.min !== undefined && n < c.min) || (c.max !== undefined && n > c.max)) return true;
  }
  if (c.type === 'TextBox' && c.maxLength !== undefined && text.length > c.maxLength) return true;
  return false;
}

function firstFailingIndex(inputs: Control[], state: Record<string, Value>): number {
  for (let i = 0; i < inputs.length; i++) {
    if (controlFails(inputs[i], state[inputs[i].id])) return i;
  }
  return 0;
}

function finishSubmit(callSid: string, appId: string, ir: FormIR, session: ReturnType<typeof createSession>): VoiceResult {
  const submit = submitControl(ir);
  if (!submit) return { twiml: hangupWith('Thank you.'), row: null };

  const effects = session.dispatch({ type: 'click', id: submit.id });
  const submitEffect = effects.find((e) => e.type === 'submit');
  if (submitEffect && submitEffect.type === 'submit') {
    return { twiml: hangupWith("Thank you, you're signed up."), row: null, submission: submitEffect.data };
  }

  const inputs = inputControls(ir);
  const msgbox = effects.find((e) => e.type === 'msgbox');
  const idx = msgbox && msgbox.type === 'msgbox' ? firstFailingIndex(inputs, session.state()) : 0;
  const target = inputs[idx] ?? inputs[0];
  const prefix = msgbox && msgbox.type === 'msgbox' ? `${msgbox.text} ` : '';
  return {
    twiml: gatherFor(appId, target, `${prefix}${questionPrompt(target)}`),
    row: { callSid, appId, saved: session.save(), controlIndex: idx, noInputCount: 0, reasking: 1, confirming: 0, pendingValue: null },
  };
}

// Applies a confirmed answer to `waiting` and advances the call -- shared by
// the normal dtmf-answer path and the "press 1" branch after a speech readback.
function applyAnswer(
  callSid: string,
  appId: string,
  ir: FormIR,
  session: ReturnType<typeof createSession>,
  inputs: Control[],
  existing: CallRow,
  waiting: Control,
  value: Value,
): VoiceResult {
  const effects = session.dispatch({ type: 'change', id: waiting.id, value });
  const error = effects.find((e) => e.type === 'error');
  if (error) {
    return {
      twiml: gatherFor(appId, waiting, `Sorry, that wasn't a valid answer. ${questionPrompt(waiting)}`),
      row: { ...existing, saved: session.save(), noInputCount: 0, confirming: 0, pendingValue: null },
    };
  }

  const msgbox = effects.find((e) => e.type === 'msgbox');
  if (msgbox && msgbox.type === 'msgbox') {
    const idx = firstFailingIndex(inputs, session.state());
    const target = inputs[idx];
    return {
      twiml: gatherFor(appId, target, `${msgbox.text} ${questionPrompt(target)}`),
      row: { ...existing, saved: session.save(), controlIndex: idx, noInputCount: 0, reasking: 1, confirming: 0, pendingValue: null },
    };
  }

  // Already past every field once (this answer was fixing one the submit
  // check flagged) -- go straight back to submit instead of re-walking the
  // fields that follow it, which were answered already.
  if (existing.reasking) return finishSubmit(callSid, appId, ir, session);

  const nextIndex = existing.controlIndex + 1;
  if (nextIndex < inputs.length) {
    return {
      twiml: gatherFor(appId, inputs[nextIndex], questionPrompt(inputs[nextIndex])),
      row: { ...existing, saved: session.save(), controlIndex: nextIndex, noInputCount: 0, reasking: 0, confirming: 0, pendingValue: null },
    };
  }

  return finishSubmit(callSid, appId, ir, session);
}

export function handleVoice(appId: string, ir: FormIR, params: TwilioParams, existing: CallRow | undefined): VoiceResult {
  const inputs = inputControls(ir);
  const callSid = params.CallSid;

  if (!existing) {
    const session = createSession(ir);
    const startEffects = session.start();
    const welcome = startEffects
      .filter((e) => e.type === 'msgbox')
      .map((e) => (e.type === 'msgbox' ? e.text : ''))
      .join(' ');
    const greetingPrefix = welcome ? `${welcome} ` : '';

    if (inputs.length === 0) return finishSubmit(callSid, appId, ir, session);

    return {
      twiml: gatherFor(appId, inputs[0], `${greetingPrefix}${withEndPunctuation(ir.form.caption)} ${questionPrompt(inputs[0])}`),
      row: { callSid, appId, saved: session.save(), controlIndex: 0, noInputCount: 0, reasking: 0, confirming: 0, pendingValue: null },
    };
  }

  const session = restoreSession(ir, existing.saved);
  const waiting = inputs[existing.controlIndex] ?? inputs[0];

  if (existing.confirming) {
    const digits = (params.Digits ?? '').trim();
    const pendingValue = existing.pendingValue ?? '';

    if (digits === '1') {
      return applyAnswer(callSid, appId, ir, session, inputs, existing, waiting, pendingValue);
    }
    if (digits === '2') {
      return {
        twiml: gatherFor(appId, waiting, questionPrompt(waiting)),
        row: { ...existing, confirming: 0, pendingValue: null, noInputCount: 0 },
      };
    }
    if (digits === '') {
      // True silence -- mirror the main question flow: re-prompt once, then hang up.
      if (existing.noInputCount >= 1) return { twiml: hangupWith('Sorry, I did not hear a response. Goodbye.'), row: null };
      return {
        twiml: confirmGatherFor(appId, pendingValue, "I didn't hear anything. "),
        row: { ...existing, noInputCount: existing.noInputCount + 1 },
      };
    }
    // A stray digit that isn't 1 or 2 -- just repeat the readback, no hangup.
    return { twiml: confirmGatherFor(appId, pendingValue), row: { ...existing, noInputCount: 0 } };
  }

  const answer = parseAnswer(waiting, params);

  if (answer.kind === 'empty') {
    if (existing.noInputCount >= 1) return { twiml: hangupWith('Sorry, I did not hear a response. Goodbye.'), row: null };
    return {
      twiml: gatherFor(appId, waiting, `I didn't hear anything. ${questionPrompt(waiting)}`),
      row: { ...existing, noInputCount: existing.noInputCount + 1 },
    };
  }

  if (answer.kind === 'repeat') {
    return { twiml: gatherFor(appId, waiting, questionPrompt(waiting)), row: { ...existing, noInputCount: 0 } };
  }

  if (answer.kind === 'invalid') {
    return {
      twiml: gatherFor(appId, waiting, `Sorry, that wasn't a valid answer. ${questionPrompt(waiting)}`),
      row: { ...existing, noInputCount: 0 },
    };
  }

  // A speech field's answer gets read back for confirmation before it ever
  // reaches the runtime -- dtmf-only fields (number/phone/ListBox/CheckBox)
  // are unambiguous, so they skip straight to applyAnswer.
  if (!isDtmf(waiting)) {
    return {
      twiml: confirmGatherFor(appId, String(answer.value)),
      row: { ...existing, confirming: 1, pendingValue: String(answer.value), noInputCount: 0 },
    };
  }

  return applyAnswer(callSid, appId, ir, session, inputs, existing, waiting, answer.value);
}
