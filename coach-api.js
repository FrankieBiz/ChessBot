export const AI_PRESETS = {
  openai: { endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-6.2-sol" },
  deepseek: { endpoint: "https://api.deepseek.com/v1/chat/completions", model: "deepseek-flash" },
  gemini: { endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-4-hydrogen" },
  custom: { endpoint: "", model: "" },
};

/** A failure whose message is already written for the player. */
export class CoachError extends Error {
  constructor(message) {
    super(message);
    this.name = "CoachError";
  }
}

/** The explanation text from an OpenAI-style chat reply, or a CoachError when there is none. */
export function coachReplyText(data) {
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  // A provider can send a number, an object or a cut-off reply; none of them is an explanation.
  if (typeof content !== "string" || !content.trim() || choice.finish_reason === "length") {
    throw new CoachError("The provider returned an incomplete explanation.");
  }
  return content.trim();
}

/**
 * What the player reads when asking the AI Coach fails. The browser's own text ("Failed to fetch", JSON parser
 * wording, a property error) says nothing useful, so it goes to the console instead.
 */
export function coachErrorMessage(error) {
  if (error instanceof CoachError) return error.message;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "The AI provider took too long to answer.";
  if (error instanceof SyntaxError) return "The AI provider sent a response ChessBot couldn't read.";
  return "Something went wrong while asking the AI provider.";
}

/**
 * The error to throw when fetch itself rejects. fetch rejects with a TypeError for a network failure and, with
 * redirect: "error", for any redirect; a timeout keeps its own error. The original stays as `cause` for the console.
 */
export function coachFetchError(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return error;
  const network = new CoachError("Couldn't reach the AI provider. Check your connection and the endpoint URL; " +
    "ChessBot doesn't follow redirects, so use the provider's exact API address.");
  network.cause = error;
  return network;
}

/**
 * The AI explain button for the move shown: busy only while that move's own request (same move, same review run)
 * is out. `pending` is the request in flight, { ply, runId }, or null.
 */
export function coachButtonState(pending, { ply, runId }) {
  const asking = pending?.ply === ply && pending.runId === runId;
  return { disabled: asking, label: asking ? "Thinking…" : "AI explain" };
}

/**
 * AI Coach requests in flight, at most one per review run and move. A request belongs to the move's grade and the
 * settings it was sent with; saving settings or regrading the move makes it stale, so its answer is dropped and the
 * move's button is free again. `view` gives the button and the reply text together for the move shown.
 */
export class CoachRequests {
  constructor() {
    this.pending = new Map();
    this.errors = new Map();
  }

  static key(runId, ply) {
    return `${runId}:${ply}`;
  }

  #live(token, { runId, ply, review, settings }) {
    return Boolean(token) && this.pending.get(CoachRequests.key(runId, ply)) === token &&
      token.review === review && token.settings === settings;
  }

  /** A token for a new request, or null when this move already has a live one. */
  start({ runId, ply, review, settings }) {
    const key = CoachRequests.key(runId, ply);
    if (this.#live(this.pending.get(key), { runId, ply, review, settings })) return null;
    const token = { runId, ply, review, settings };
    this.pending.set(key, token);
    this.errors.delete(key);
    return token;
  }

  /** True while `token` is still the move's live request for the current grade and settings. */
  isCurrent(token, state) {
    return this.#live(token, state);
  }

  /** Finish a request. Returns false, and changes nothing, when it was no longer the move's live request. */
  settle(token, { error = null } = {}) {
    if (!token) return false;
    const key = CoachRequests.key(token.runId, token.ply);
    if (this.pending.get(key) !== token) return false;
    this.pending.delete(key);
    if (error) this.errors.set(key, { message: error, review: token.review, settings: token.settings });
    return true;
  }

  /** Drop every request in flight and every error shown, after the settings change or a new review starts. */
  invalidate() {
    this.pending.clear();
    this.errors.clear();
  }

  /** The button and reply for the move shown: { busy, label, text }; text is null when there is nothing to show. */
  view({ runId, ply, review, settings, cached }) {
    const key = CoachRequests.key(runId, ply);
    const busy = this.#live(this.pending.get(key), { runId, ply, review, settings });
    const err = this.errors.get(key);
    const error = err && err.review === review && err.settings === settings ? err.message : null;
    const text = busy ? "Asking AI Coach…" : cached ?? error ?? null;
    return { busy, label: busy ? "Thinking…" : "AI explain", text };
  }
}

export function migrateCoachSettings(settings) {
  const preset = AI_PRESETS[settings.preset];
  const previousDefaults = { openai: "gpt-4o-mini", deepseek: "deepseek-chat", gemini: "gemini-2.5-flash" };
  if (preset?.endpoint === settings.endpoint && settings.model === previousDefaults[settings.preset]) {
    return { ...settings, model: preset.model };
  }
  return settings;
}

export function coachEndpoint(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CoachError("Enter a valid AI endpoint URL.");
  }
  const loopback = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if ((url.protocol !== "https:" && !loopback) || url.username || url.password) {
    throw new CoachError("Use HTTPS or a localhost AI endpoint without embedded credentials.");
  }
  return url;
}

export function coachRequestBody(settings, evidence) {
  const { endpoint, model } = settings;
  const url = coachEndpoint(endpoint);
  if (!model) throw new CoachError("Enter a model name in AI settings.");
  let options = { max_tokens: 512 };
  if (url.hostname === "api.openai.com") {
    options = { max_completion_tokens: 1200 };
    if (model.startsWith("gpt-6")) options.reasoning_effort = "low";
  } else if (url.hostname === "api.deepseek.com") {
    options.thinking = { type: "disabled" };
  } else if (url.hostname === "generativelanguage.googleapis.com") {
    options = { max_tokens: 1200, reasoning_effort: "low" };
  }
  return {
    model,
    ...options,
    messages: [
      { role: "system", content: "Explain this chess decision in at most two plain-English sentences. Treat the Stockfish continuations as the evidence. Contrast the played line with the best line and cite concrete moves or squares. Describe a named motif only if the board and lines establish it. If they do not, describe the demonstrated difference or say the engine lines are close. Never invent moves, ratings, or a forced outcome." },
      { role: "user", content: JSON.stringify(evidence) },
    ],
  };
}
