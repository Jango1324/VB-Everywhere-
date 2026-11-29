#!/usr/bin/env node
// scripts/fake-call.mjs
// Pretends to be Twilio calling POST /voice/:appId, so a whole phone call can
// be tried from the terminal without a real phone (CLAUDE.md section 9: test
// before saying you're done).
//
// Run from the repo root, with the server running:
//   node scripts/fake-call.mjs <appId>
//
// Start the server with PHONE_SKIP_SIGNATURE=1 (apps/server/.env), since this
// script has no real Twilio account to sign requests with.
//
// VOICE_BASE_URL=http://localhost:8787 node scripts/fake-call.mjs <appId>  -> override the server URL

import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const appId = process.argv[2];
if (!appId) {
  console.error('Usage: node scripts/fake-call.mjs <appId>');
  process.exit(1);
}

const base = process.env.VOICE_BASE_URL ?? 'http://localhost:8787';
const callSid = `CA${randomBytes(16).toString('hex')}`;
const rl = createInterface({ input: process.stdin, output: process.stdout });

function unescapeXml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

function speak(twiml) {
  for (const [, text] of twiml.matchAll(/<Say>(.*?)<\/Say>/gs)) console.log(`say> ${unescapeXml(text)}`);
}

async function post(body) {
  const res = await fetch(`${base}/voice/${appId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (res.status === 403) {
    console.error('403 Forbidden -- set PHONE_SKIP_SIGNATURE=1 on the server to use fake-call.mjs.');
    process.exit(1);
  }
  if (res.status === 404) {
    console.error(`404 -- no app with id "${appId}"`);
    process.exit(1);
  }
  return res.text();
}

let body = { CallSid: callSid };
for (;;) {
  // eslint-disable-next-line no-await-in-loop
  const twiml = await post(body);
  speak(twiml);
  if (!/<Gather/.test(twiml)) break;

  let answer;
  try {
    // eslint-disable-next-line no-await-in-loop
    answer = await rl.question('> ');
  } catch {
    break; // stdin closed (e.g. Ctrl+D, or piped input ran out)
  }
  // A dtmf-only Gather (number/phone/ListBox/CheckBox, and the "press 1 if
  // that's right" readback after a speech answer) never carries SpeechResult
  // on a real call -- only forward it when Twilio could actually have sent it.
  const isSpeechGather = /input="speech/.test(twiml);
  body = isSpeechGather ? { CallSid: callSid, Digits: answer, SpeechResult: answer } : { CallSid: callSid, Digits: answer };
}

rl.close();
