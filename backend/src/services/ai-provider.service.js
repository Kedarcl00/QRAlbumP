const { getAiConfig } = require('../config/ai.config');

class AiServiceError extends Error {
  constructor(message, { statusCode = 502, retryable = false, code = 'AI_ERROR' } = {}) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.retryable = retryable;
    this.code = code;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonResponse(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

async function callGeminiVision({ apiKey, model, prompt, imageBase64, mimeType, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const apiMsg = data?.error?.message || `Gemini API returned HTTP ${response.status}`;
      if (response.status === 503) {
        throw new AiServiceError(
          'Gemini AI service is temporarily unavailable (503). Please retry in a moment.',
          { statusCode: 503, retryable: true, code: 'AI_SERVICE_UNAVAILABLE' }
        );
      }
      if (response.status === 429) {
        throw new AiServiceError(
          'AI rate limit reached (429). Please wait a moment and retry.',
          { statusCode: 429, retryable: true, code: 'AI_RATE_LIMITED' }
        );
      }
      throw new AiServiceError(apiMsg, {
        statusCode: response.status >= 500 ? 502 : 400,
        retryable: response.status >= 500,
      });
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new AiServiceError('AI provider returned an empty response.', {
        statusCode: 502,
        retryable: true,
      });
    }

    const usageMeta = data?.usageMetadata || {};
    return {
      json: parseJsonResponse(text),
      usage: {
        promptTokens: Number(usageMeta.promptTokenCount || 0),
        completionTokens: Number(usageMeta.candidatesTokenCount || 0),
        totalTokens: Number(usageMeta.totalTokenCount || 0),
      },
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AiServiceError('AI request timed out. Please try again.', {
        statusCode: 504,
        retryable: true,
        code: 'AI_TIMEOUT',
      });
    }
    if (err instanceof AiServiceError) throw err;
    throw new AiServiceError(`Invalid AI response format: ${err.message}`, {
      statusCode: 502,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAiVision({ apiKey, model, prompt, imageBase64, mimeType, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        temperature: 0.3,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${mimeType};base64,${imageBase64}`,
                  detail: 'low',
                },
              },
            ],
          },
        ],
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiMsg = data?.error?.message || `OpenAI API returned HTTP ${response.status}`;
      if (response.status === 503) {
        throw new AiServiceError(
          'OpenAI service is temporarily unavailable (503). Please retry.',
          { statusCode: 503, retryable: true, code: 'AI_SERVICE_UNAVAILABLE' }
        );
      }
      if (response.status === 429) {
        throw new AiServiceError(
          'OpenAI rate limit reached (429). Please retry shortly.',
          { statusCode: 429, retryable: true, code: 'AI_RATE_LIMITED' }
        );
      }
      throw new AiServiceError(apiMsg, {
        statusCode: response.status >= 500 ? 502 : 400,
        retryable: response.status >= 500,
      });
    }

    const text = data?.choices?.[0]?.message?.content;
    if (!text) {
      throw new AiServiceError('AI provider returned an empty response.', {
        statusCode: 502,
        retryable: true,
      });
    }

    const usageMeta = data?.usage || {};
    return {
      json: parseJsonResponse(text),
      usage: {
        promptTokens: Number(usageMeta.prompt_tokens || 0),
        completionTokens: Number(usageMeta.completion_tokens || 0),
        totalTokens: Number(usageMeta.total_tokens || 0),
      },
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AiServiceError('AI request timed out. Please try again.', {
        statusCode: 504,
        retryable: true,
        code: 'AI_TIMEOUT',
      });
    }
    if (err instanceof AiServiceError) throw err;
    throw new AiServiceError(`Invalid AI response format: ${err.message}`, {
      statusCode: 502,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Provider-independent vision JSON call with bounded retry on 503 / 429 / timeouts.
 */
async function generateVisionJson({ prompt, imageBuffer, mimeType = 'image/jpeg' }) {
  const config = getAiConfig();
  if (!config.apiKey) {
    throw new AiServiceError(
      'AI_API_KEY is not configured on the backend. Add it to backend/.env to enable AI analysis.',
      { statusCode: 503, retryable: false, code: 'AI_NOT_CONFIGURED' }
    );
  }

  const imageBase64 = imageBuffer.toString('base64');
  const startedAt = Date.now();
  let lastError;

  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    try {
      const result =
        config.provider === 'gemini'
          ? await callGeminiVision({
              apiKey: config.apiKey,
              model: config.model,
              prompt,
              imageBase64,
              mimeType,
              timeoutMs: config.timeoutMs,
            })
          : await callOpenAiVision({
              apiKey: config.apiKey,
              model: config.model,
              prompt,
              imageBase64,
              mimeType,
              timeoutMs: config.timeoutMs,
            });

      return {
        provider: config.provider,
        model: config.model,
        json: result.json,
        usage: {
          ...result.usage,
          durationMs: Date.now() - startedAt,
        },
      };
    } catch (err) {
      lastError = err;
      const shouldRetry = err instanceof AiServiceError && err.retryable && attempt < config.maxRetries;
      if (!shouldRetry) break;
      await sleep(800 * (attempt + 1));
    }
  }

  throw lastError;
}

module.exports = {
  generateVisionJson,
  AiServiceError,
};
