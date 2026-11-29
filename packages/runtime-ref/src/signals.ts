// Internal control-flow signals for the interpreter. None of these escape
// session.ts -- every one is caught and turned into an effect (or nothing),
// so the engine never throws to the caller.

export class ExitSubSignal {}

export class StepBudgetExceeded {}

export class VbRuntimeError extends Error {}
