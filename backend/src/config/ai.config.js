const ALLOWED_PROVIDERS = new Set(['gemini', 'openai']);

function getAiConfig() {
  const provider = String(process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  if (!ALLOWED_PROVIDERS.has(provider)) {
    throw new Error(`Unsupported AI_PROVIDER "${provider}". Supported: gemini, openai.`);
  }

  const defaultModel = provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini';

  return {
    provider,
    apiKey: String(process.env.AI_API_KEY || '').trim(),
    model: String(process.env.AI_MODEL || defaultModel).trim().replace(/^models\//, ''),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 25000),
    maxImageBytes: Number(process.env.AI_MAX_IMAGE_BYTES || 4 * 1024 * 1024),
    maxRetries: Number(process.env.AI_MAX_RETRIES || 2),
  };
}

module.exports = { getAiConfig };
