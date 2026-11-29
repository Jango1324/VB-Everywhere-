# Events Contract (v1.1)

**Status:** agreed between Z (lead) and Nathaniel (runtime). It sits alongside `docs/CONTRACTS.md` (Runtime API, section 4).
**Applies to:** `packages/runtime` (Nathaniel), the IDE preview and web app (Z), the phone line (Michael), and the kiosk (Max).
**Rule:** change this only by agreement between Z and Nathaniel, announced in the team chat.

---

## 1. What an event is

An **event** is the one way a channel tells the engine *"the person just did something."* The engine replies with a list of **effects** (what should happen next). Channels never change the engine's state any other way.

```
channel  --UiEvent-->  session.dispatch(event)  --Effect[]-->  channel shows the effects
```

## 2. Event types (exact shapes)

```ts
type Value = string | number | boolean;

type UiEvent =
  | { type: 'change'; id: string; value: Value }   // the person entered or chose something
  | { type: 'click';  id: string };                // the person pressed something
```

That's all of them. There's no `load` event: `session.start()` runs `Form_Load`, once, before any event.

## 3. The `value` for each control type (`change` events)

| Control type | `value` must be | Example | What the engine stores |
|---|---|---|---|
| `TextBox` (any `input`) | **string**, exactly as entered. Numbers are sent as text too | `{ type:'change', id:'txtHouseholdSize', value:'3' }` | `Text = '3'` |
| `ListBox` | **string**: one of the control's `items`, exactly as written (case-sensitive), or `''` to clear | `{ type:'change', id:'lstPickupDay', value:'Wed' }` | `Text = 'Wed'`, `ListIndex = 1` (0-based; `-1` when cleared) |
| `CheckBox` | **boolean** | `{ type:'change', id:'chkDelivery', value:true }` | `Value = true` |
| `Label`, `CommandButton` | not allowed | none | returns an `error` effect, stores nothing |

Notes:
- A TextBox always gets a string. The engine converts it when VB code or the built-in checks need a number (`IsNumeric`, `Val`, `min`/`max`).
- Sending the same `change` twice is fine. The second just stores the same value again.

## 4. How the engine processes each event

### 4.1 `change`

1. Find the control by `id`, ignoring capitals. If not found, return an `error` effect and stop.
2. Check `value` against section 3. If wrong, return an `error` effect and stop (nothing stored).
3. Store the value.
4. If a handler `<id>_Change` exists, run it and collect its effects.
5. Return the effects (often an empty list).

- **No `set` effect** for the value the person entered. The screen already shows it.
- **Built-in checks do not run on `change`.** They only run on submit (section 5).

### 4.2 `click`

1. Find the control by `id`, ignoring capitals. If not found, return an `error` effect and stop.
2. If a handler `<id>_Click` exists, run it and collect its effects. A `Submit` statement inside it triggers section 5.
3. If **no** handler exists **and** the control is a `CommandButton`, run section 5 (built-in checks, then submit).
4. If no handler exists and it's not a `CommandButton`, do nothing and return `[]`.

## 5. Submitting (built-in checks)

Triggered by the VB statement `Submit`, or by clicking a `CommandButton` that has no `_Click` handler.

1. Check every input control (TextBox, ListBox, CheckBox) in `tabIndex` order, in this order of rules:
   1. `required`: TextBox/ListBox `Text` not empty after trimming. A required CheckBox must be `true`.
   2. `input: 'number'`: TextBox text is numeric (if not empty).
   3. `min` / `max`: the number is within range (if set).
   4. `maxLength`: the text length is at most `maxLength` (if set).
2. **On the first failure:** add one `msgbox` effect with the wording from `docs/CONTRACTS.md` section 4.1, and do **not** submit.
3. **If all pass:** add one `submit` effect with `data` = `state()`.
4. Either way, the VB code continues with the next statement. Authors usually put `Submit` last.

`state()` and `submit.data` contain one key per **input** control, keyed by `id` as declared:
- TextBox and ListBox give their `Text` (string).
- CheckBox gives its `Value` (boolean).
- Labels and buttons are left out.

## 6. Effects returned (reminder)

```ts
type Effect =
  | { type: 'set';    id: string; prop: string; value: Value }  // VB code changed a property
  | { type: 'msgbox'; text: string }                            // show or say this message
  | { type: 'submit'; data: Record<string, Value> }             // save this sign-up
  | { type: 'error';  message: string };                        // something went wrong
```

- Effects come back **in the order they happened**.
- `MsgBox` **does not pause** the code. It adds a `msgbox` effect and execution continues.
- The engine **never throws** to the caller. Every problem becomes an `error` effect, and earlier effects from the same call are still returned before it.
- Step budget: 10,000 statements per `start()` or `dispatch()` call (override with `maxSteps`). Exceeding it gives `{ type:'error', message:'step budget exceeded' }`.

## 7. Order and lifecycle rules

1. `createSession(form)` creates one session per person (per browser tab, per phone call, per kiosk visit).
2. `start()` is called **exactly once**, before any `dispatch`. It runs `Form_Load` and returns its effects.
3. `dispatch(event)` is called any number of times, **one at a time**. It's synchronous, with no promises.
4. `dispatch` before `start` returns an `error` effect (`'session not started'`).
5. **After an `error` effect the session stays usable.** The answers stored so far are kept.
6. **Phone line only:** after each `dispatch`, call `save()` and keep the string. On the next webhook, call `restoreSession(form, saved)` and continue.

## 8. How each channel produces events

### Web (IDE preview and web app), owned by Z
- **TextBox:** send `change` when the person leaves the field (blur) or presses Enter. Avoid one event per keystroke.
- **ListBox:** send `change` with the chosen item's text as soon as it's picked.
- **CheckBox:** send `change` with `true`/`false` when ticked or unticked.
- **Buttons:** send `click` on press.

### Kiosk (old phone, one question per screen), owned by Max
- **When the person taps Next on a question:** send `change` for that control. If the engine returns a `msgbox`, show it and stay on that screen.
- **On the last screen:** send `click` for the submit button, which is the **first CommandButton by `tabIndex`**.

### Phone line, owned by Michael
Ask input controls in `tabIndex` order and speak each control's `label`:

| Control | Prompt pattern | Event sent |
|---|---|---|
| TextBox | "*label*. Type it, then press pound." | `change` with the digits as a string, e.g. `'3'` |
| ListBox | "*label*. Press 1 for *item 1*, 2 for *item 2*…" | `change` with `items[n-1]` |
| CheckBox | "*label*. Press 1 for yes, 2 for no." | `change` with `true` (1) or `false` (2) |

At the end, send `click` for the **first CommandButton by `tabIndex`**.
- If the engine returns a `msgbox`: speak the text, then ask again starting from the first input control that fails its built-in check (Michael can work this out from the form and `state()`).
- If the engine returns `submit`: say "Thank you, you're signed up."

## 9. Error cases (all return an `error` effect, never a crash)

| Situation | Example `message` |
|---|---|
| Unknown control `id` | `Unknown control: txtNme` |
| `change` on a Label or CommandButton | `Cannot change cmdSubmit` |
| Wrong value type (e.g. string for a CheckBox) | `chkDelivery expects true or false` |
| ListBox value not in `items` | `lstPickupDay has no option "Thu"` |
| `dispatch` before `start` | `session not started` |
| Runtime problem in VB code (e.g. division by zero) | `Division by zero (line 7)` |
| Too many steps | `step budget exceeded` |

## 10. Worked example (food-bank form, `foodbank.ir.json`)

Controls:
- `txtName`: required
- `txtHouseholdSize`: number, required, min 1, max 20
- `lstPickupDay`: items `Mon` / `Wed` / `Fri`
- `chkDelivery`
- `cmdSubmit`: has a `cmdSubmit_Click` handler that checks the name and the number, then calls `Submit`

```
start()
  → []

dispatch({ type:'click', id:'cmdSubmit' })               // pressed Submit with nothing filled
  → [ { type:'msgbox', text:'Please enter your name.' } ]   // from the VB code (Exit Sub after it)

dispatch({ type:'change', id:'txtName', value:'Ana' })
  → []
dispatch({ type:'change', id:'txtHouseholdSize', value:'abc' })
  → []
dispatch({ type:'click', id:'cmdSubmit' })
  → [ { type:'msgbox', text:'Household size must be a number.' } ]

dispatch({ type:'change', id:'txtHouseholdSize', value:'3' })
  → []
dispatch({ type:'change', id:'lstPickupDay', value:'Wed' })
  → []
dispatch({ type:'change', id:'chkDelivery', value:true })
  → []
dispatch({ type:'click', id:'cmdSubmit' })
  → [ { type:'submit', data:{ txtName:'Ana', txtHouseholdSize:'3', lstPickupDay:'Wed', chkDelivery:true } } ]

dispatch({ type:'change', id:'lstPickupDay', value:'Thu' })
  → [ { type:'error', message:'lstPickupDay has no option "Thu"' } ]
```

## 11. Open item (proposed, not yet agreed)

On the phone, the caller needs to know **which** question to answer again after a failed check. Proposed **optional** addition, backward compatible:

```ts
{ type: 'msgbox'; text: string; id?: string }   // id = the control the message is about, when known
```

The built-in checks would set `id` to the failing control. Messages from VB code (`MsgBox`) would leave it out. Z, Nathaniel and Michael decide before Gate 2.