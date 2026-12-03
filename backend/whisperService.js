/**
 * backend/whisperService.js
 * Vercel-serverless-compatible speech-to-text service using free-tier
 * hosted Whisper APIs (Groq whisper-large-v3-turbo or Hugging Face Inference).
 *
 * Transcripts stay strictly in backend memory and are never returned to the UI.
 */

const GROQ_TRANSCRIPTION_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_WHISPER_MODEL = process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo';

const HF_TRANSCRIPTION_URL =
  process.env.HF_WHISPER_URL ||
  'https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3';

export class WhisperServiceError extends Error {
  constructor(message, { status = 500, code = 'WHISPER_ERROR' } = {}) {
    super(message);
    this.name = 'WhisperServiceError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Determine which free Whisper provider to use based on env vars.
 * @returns {'groq' | 'huggingface'}
 */
export function resolveWhisperProvider() {
  const explicit = (process.env.WHISPER_PROVIDER || '').trim().toLowerCase();
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  const hasHf = Boolean(process.env.HF_API_TOKEN?.trim());

  if (explicit === 'groq') {
    if (!hasGroq) {
      throw new WhisperServiceError(
        'WHISPER_PROVIDER is set to "groq", but GROQ_API_KEY is missing in backend environment variables.',
        { status: 503, code: 'WHISPER_KEY_MISSING' }
      );
    }
    return 'groq';
  }

  if (explicit === 'huggingface' || explicit === 'hf') {
    if (!hasHf) {
      throw new WhisperServiceError(
        'WHISPER_PROVIDER is set to "huggingface", but HF_API_TOKEN is missing in backend environment variables.',
        { status: 503, code: 'WHISPER_KEY_MISSING' }
      );
    }
    return 'huggingface';
  }

  if (hasGroq) return 'groq';
  if (hasHf) return 'huggingface';

  throw new WhisperServiceError(
    'Free Whisper transcription is not configured. Set GROQ_API_KEY (recommended free tier) or HF_API_TOKEN in backend/.env or Vercel environment variables.',
    { status: 503, code: 'WHISPER_KEY_MISSING' }
  );
}

async function transcribeWithGroq(audioBuffer, { filename, mimeType }) {
  const apiKey = process.env.GROQ_API_KEY.trim();
  const form = new FormData();
  const blob = new Blob([audioBuffer], { type: mimeType || 'audio/mpeg' });

  form.append('file', blob, filename || 'assessment-audio.mp3');
  form.append('model', GROQ_WHISPER_MODEL);
  form.append('language', 'en');
  form.append('response_format', 'verbose_json');

  const res = await fetch(GROQ_TRANSCRIPTION_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const status = res.status === 429 ? 429 : 502;
    throw new WhisperServiceError(
      `Groq Whisper API failed (${res.status}): ${errBody.slice(0, 240) || res.statusText}`,
      { status, code: res.status === 429 ? 'WHISPER_RATE_LIMIT' : 'WHISPER_UPSTREAM_ERROR' }
    );
  }

  const data = await res.json();
  return {
    text: String(data.text || '').trim(),
    segments: Array.isArray(data.segments)
      ? data.segments.map((s) => ({
          start: Number(s.start || 0),
          end: Number(s.end || 0),
          text: String(s.text || '').trim(),
        })).filter((s) => s.text.length > 0)
      : [],
    provider: 'groq',
    model: GROQ_WHISPER_MODEL,
  };
}

async function transcribeWithHuggingFace(audioBuffer, { mimeType }) {
  const token = process.env.HF_API_TOKEN.trim();

  const callHf = () =>
    fetch(HF_TRANSCRIPTION_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType || 'audio/mpeg',
      },
      body: audioBuffer,
      signal: AbortSignal.timeout(50000),
    });

  let res = await callHf();

  // Free-tier HF models occasionally return 503 while warming up.
  if (res.status === 503) {
    const body = await res.json().catch(() => ({}));
    const waitMs = Math.min(Math.max(Number(body.estimated_time || 8) * 1000, 3000), 15000);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    res = await callHf();
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const status = res.status === 429 ? 429 : 502;
    throw new WhisperServiceError(
      `Hugging Face Whisper API failed (${res.status}): ${errBody.slice(0, 240) || res.statusText}`,
      { status, code: res.status === 429 ? 'WHISPER_RATE_LIMIT' : 'WHISPER_UPSTREAM_ERROR' }
    );
  }

  const data = await res.json();
  const text = String(data.text || '').trim();
  const chunks = Array.isArray(data.chunks) ? data.chunks : [];

  return {
    text,
    segments: chunks
      .map((c) => ({
        start: Array.isArray(c.timestamp) ? Number(c.timestamp[0] || 0) : 0,
        end: Array.isArray(c.timestamp) ? Number(c.timestamp[1] || 0) : 0,
        text: String(c.text || '').trim(),
      }))
      .filter((s) => s.text.length > 0),
    provider: 'huggingface',
    model: 'openai/whisper-large-v3',
  };
}

/**
 * Transcribe an in-memory audio Buffer using the configured free Whisper API.
 * @param {Buffer} audioBuffer
 * @param {{ filename?: string, mimeType?: string }} options
 * @returns {Promise<{ text: string, segments: Array<{start:number,end:number,text:string}>, provider: string, model: string }>}
 */
export async function transcribeAudioBuffer(audioBuffer, options = {}) {
  if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
    throw new WhisperServiceError('Uploaded audio buffer is empty.', {
      status: 400,
      code: 'EMPTY_AUDIO',
    });
  }

  const provider = resolveWhisperProvider();
  const result =
    provider === 'groq'
      ? await transcribeWithGroq(audioBuffer, options)
      : await transcribeWithHuggingFace(audioBuffer, options);

  if (!result.text) {
    throw new WhisperServiceError(
      'No speech could be detected in the uploaded video. Please ensure clear spoken audio and try again.',
      { status: 422, code: 'EMPTY_TRANSCRIPT' }
    );
  }

  return result;
}
