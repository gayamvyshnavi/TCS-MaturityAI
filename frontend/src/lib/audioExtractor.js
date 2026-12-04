/**
 * frontend/src/lib/audioExtractor.js
 * Client-side video validation and 16 kHz mono MP3 speech extraction
 * so uploads stay under Vercel Serverless's 4.5 MB request body limit.
 */

import { Mp3Encoder } from '@breezystack/lamejs';

const MAX_RAW_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB raw file cap for browser memory safety
const MAX_VERCEL_AUDIO_BYTES = 4.2 * 1024 * 1024; // 4.2 MB target (< 4.5 MB Vercel cap)
const MAX_DOCUMENT_BYTES = 4.2 * 1024 * 1024; // 4.2 MB target (< 4.5 MB Vercel cap)
const TARGET_SAMPLE_RATE = 16000;

const ALLOWED_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.mp3', '.wav', '.m4a', '.ogg'];
const PASSTHROUGH_AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.ogg'];
const DOCUMENT_EXTENSIONS = ['.pdf', '.docx', '.txt'];
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function getExtension(filename = '') {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

/**
 * Determine whether a selected File is a supported text/PDF/Word document (.pdf, .docx, or .txt).
 * @param {File} file
 * @returns {boolean}
 */
export function isDocumentFile(file) {
  if (!file) return false;
  const ext = getExtension(file.name);
  return (
    DOCUMENT_EXTENSIONS.includes(ext) ||
    file.type === 'application/pdf' ||
    file.type === DOCX_MIME ||
    file.type === 'text/plain'
  );
}

function readMediaDuration(file) {
  return new Promise((resolve) => {
    const isAudioOnly = file.type.startsWith('audio/') || PASSTHROUGH_AUDIO_EXTS.includes(getExtension(file.name));
    const el = document.createElement(isAudioOnly ? 'audio' : 'video');
    el.preload = 'metadata';
    const objectUrl = URL.createObjectURL(file);

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
    };

    el.onloadedmetadata = () => {
      const duration = Number.isFinite(el.duration) ? el.duration : 0;
      cleanup();
      resolve(duration);
    };
    el.onerror = () => {
      cleanup();
      resolve(0);
    };
    el.src = objectUrl;
  });
}

/**
 * Validate a user-selected video, audio, or document (.pdf, .docx, or .txt) file before processing.
 * @param {File} file
 * @returns {Promise<{ valid: boolean, error?: string, durationSec: number, fileKind?: 'media' | 'document', extension?: string }>}
 */
export async function validateVideoFile(file) {
  if (!file) {
    return { valid: false, error: 'Please select a file first.', durationSec: 0 };
  }

  const ext = getExtension(file.name);

  if (isDocumentFile(file)) {
    if (file.size === 0) {
      return { valid: false, error: 'The selected document is empty.', durationSec: 0 };
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      return {
        valid: false,
        error: 'Document exceeds the 4.2 MB upload limit. Please upload a smaller .pdf, .docx, or .txt file.',
        durationSec: 0,
      };
    }
    if (ext === '.txt' || file.type === 'text/plain') {
      const content = await file.text().catch(() => '');
      if (!content.trim()) {
        return {
          valid: false,
          error: 'The selected .txt file is empty. Please add your walkthrough details.',
          durationSec: 0,
        };
      }
    }
    const inferredExt =
      ext ||
      (file.type === 'application/pdf' ? '.pdf' : file.type === DOCX_MIME ? '.docx' : '.txt');
    return {
      valid: true,
      durationSec: 0,
      fileKind: 'document',
      extension: inferredExt,
    };
  }

  const isMediaMime = file.type.startsWith('video/') || file.type.startsWith('audio/');
  if (!isMediaMime && !ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file type (${ext || file.type || 'unknown'}). Please upload .mp4, .webm, .mov, .mp3, .wav, .pdf, .docx, or .txt.`,
      durationSec: 0,
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected file is empty.', durationSec: 0 };
  }

  if (file.size > MAX_RAW_VIDEO_BYTES) {
    return {
      valid: false,
      error: 'Video file exceeds the 250 MB browser processing limit. Please trim or compress the video.',
      durationSec: 0,
    };
  }

  const durationSec = await readMediaDuration(file);
  if (durationSec > 0 && durationSec < 5) {
    return {
      valid: false,
      error: 'Recording is too short (under 5 seconds). Please upload a walkthrough covering the 5 assessment domains.',
      durationSec,
    };
  }
  if (durationSec > 20 * 60) {
    return {
      valid: false,
      error: 'Recording exceeds 20 minutes. Please keep the walkthrough concise (3–10 minutes recommended).',
      durationSec,
    };
  }

  return { valid: true, durationSec, fileKind: 'media', extension: ext };
}

function chooseMp3BitrateKbps(durationSec) {
  // Choose bitrate so durationSec * kbps / 8 stays safely under ~4.0 MB
  if (!durationSec || durationSec <= 600) return 48; // <= 10 min -> ~3.6 MB
  if (durationSec <= 900) return 32;                  // <= 15 min -> ~3.6 MB
  return 24;                                          // <= 20 min -> ~3.6 MB
}

function floatToInt16(float32) {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return int16;
}

function encodeMonoPcmToMp3(pcmFloat32, sampleRate, kbps) {
  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const samples = floatToInt16(pcmFloat32);
  const blockSize = 1152;
  const mp3Chunks = [];

  for (let i = 0; i < samples.length; i += blockSize) {
    const slice = samples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}

/**
 * Extract and compress speech audio (16 kHz mono MP3) from a browser video File.
 * Returns a Blob guaranteed to be checked against Vercel's 4.5 MB payload cap.
 * @param {File} file
 * @param {number} knownDurationSec
 * @returns {Promise<{ blob: Blob, filename: string, audioSizeBytes: number }>}
 */
export async function extractSpeechAudioBlob(file, knownDurationSec = 0) {
  const ext = getExtension(file.name);
  const isSmallAudio =
    (file.type.startsWith('audio/') || PASSTHROUGH_AUDIO_EXTS.includes(ext)) &&
    file.size <= MAX_VERCEL_AUDIO_BYTES;

  if (isSmallAudio) {
    return {
      blob: file,
      filename: file.name,
      audioSizeBytes: file.size,
    };
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AudioCtx || !OfflineCtx) {
    throw new Error('Your browser does not support Web Audio extraction. Please use a modern Chrome, Edge, or Firefox browser.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const audioCtx = new AudioCtx();
  let decoded;
  try {
    decoded = await audioCtx.decodeAudioData(arrayBuffer);
  } catch {
    throw new Error('Could not decode an audio track from this video. Ensure the file is a valid recording with spoken audio.');
  } finally {
    audioCtx.close().catch(() => {});
  }

  if (!decoded || decoded.numberOfChannels === 0 || decoded.duration <= 0) {
    throw new Error('The uploaded video does not contain an audio track.');
  }

  const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
  const offlineCtx = new OfflineCtx(1, frameCount, TARGET_SAMPLE_RATE);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  const monoPcm = rendered.getChannelData(0);

  const durationSec = decoded.duration || knownDurationSec;
  let kbps = chooseMp3BitrateKbps(durationSec);
  let mp3Blob = encodeMonoPcmToMp3(monoPcm, TARGET_SAMPLE_RATE, kbps);

  // Retry once at lower speech bitrate if slightly over target size
  if (mp3Blob.size > MAX_VERCEL_AUDIO_BYTES && kbps > 24) {
    kbps = 24;
    mp3Blob = encodeMonoPcmToMp3(monoPcm, TARGET_SAMPLE_RATE, kbps);
  }

  if (mp3Blob.size > MAX_VERCEL_AUDIO_BYTES) {
    throw new Error(
      `Extracted audio is ${(mp3Blob.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the 4.2 MB upload limit. Please upload a shorter recording (under 15 minutes).`
    );
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '') || 'assessment-walkthrough';
  return {
    blob: mp3Blob,
    filename: `${baseName}.mp3`,
    audioSizeBytes: mp3Blob.size,
  };
}
