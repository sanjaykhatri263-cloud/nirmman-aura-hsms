const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models/";
const DEFAULT_MODEL = "gemini-2.5-flash";
const MAX_PROMPT_CHARS = 16_000;
const MAX_OUTPUT_TOKENS = 4_096;

export class GeminiProviderError extends Error {
  constructor(message) {
    super(message);
    this.name = "GeminiProviderError";
  }
}

/**
 * Opt-in Gemini JSON planner adapter. It performs planning only; it has no
 * patch, GitHub, filesystem, shell, or sandbox capabilities.
 *
 * Construction requires an explicit enable flag, caller-supplied API key,
 * per-instance call budget and injected fetch. No key is read from disk or
 * logged. Production use still requires founder approval for credentials and
 * API billing, plus independent prompt/data review.
 */
export function createGeminiPlannerProvider({
  enabled = false,
  apiKey,
  model = DEFAULT_MODEL,
  maxCalls,
  maxOutputTokens = 2_048,
  timeoutMs = 30_000,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (enabled !== true) throw new GeminiProviderError("Gemini provider is disabled; explicit opt-in is required.");
  if (typeof apiKey !== "string" || apiKey.length < 20 || apiKey.length > 512) {
    throw new TypeError("A caller-supplied Gemini API key is required.");
  }
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(model)) throw new TypeError("Invalid Gemini model identifier.");
  if (!Number.isSafeInteger(maxCalls) || maxCalls < 1 || maxCalls > 20) {
    throw new TypeError("maxCalls must be explicitly set between 1 and 20 per provider instance.");
  }
  if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > MAX_OUTPUT_TOKENS) {
    throw new TypeError("maxOutputTokens must be between 1 and 4096.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 60_000) {
    throw new TypeError("timeoutMs must be between 1000 and 60000.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");

  let calls = 0;
  return Object.freeze({
    get callsUsed() { return calls; },
    async generate(request) {
      if (!request || request.responseFormat !== "json"
        || typeof request.systemPrompt !== "string"
        || typeof request.userPayload !== "string"
        || request.systemPrompt.length > MAX_PROMPT_CHARS
        || request.userPayload.length > MAX_PROMPT_CHARS) {
        throw new GeminiProviderError("Planner request is invalid or exceeds the configured input bound.");
      }
      if (calls >= maxCalls) throw new GeminiProviderError("Gemini provider call budget exhausted.");
      calls += 1;
      const url = new URL(encodeURIComponent(model) + ":generateContent", API_ROOT);
      let response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: request.systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: request.userPayload }] }],
            generationConfig: {
              responseMimeType: "application/json",
              maxOutputTokens,
              temperature: 0.1,
            },
          }),
        });
      } catch {
        throw new GeminiProviderError("Gemini request failed or timed out; provider details were withheld.");
      }
      if (!response?.ok) {
        throw new GeminiProviderError("Gemini returned a non-success status; response body was withheld.");
      }
      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new GeminiProviderError("Gemini returned invalid JSON.");
      }
      const candidate = payload?.candidates?.[0];
      if (candidate?.finishReason && candidate.finishReason !== "STOP") {
        throw new GeminiProviderError("Gemini did not complete the structured response.");
      }
      const parts = candidate?.content?.parts;
      if (!Array.isArray(parts) || parts.length !== 1 || typeof parts[0]?.text !== "string") {
        throw new GeminiProviderError("Gemini response did not contain exactly one text part.");
      }
      try {
        return JSON.parse(parts[0].text);
      } catch {
        throw new GeminiProviderError("Gemini response was not valid JSON.");
      }
    },
  });
}
