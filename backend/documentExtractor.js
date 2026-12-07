/**
 * backend/documentExtractor.js
 * Extracts plain text from uploaded .pdf, .docx, and .txt files in memory
 * so they feed directly into the same transcriptMapper & report pipeline
 * used for video walkthrough transcripts.
 */

/**
 * Provide lightweight pure-JS browser globals required by pdfjs-dist (used by pdf-parse v2)
 * when native @napi-rs/canvas binaries are unavailable in serverless environments like Vercel.
 */
function ensurePdfJsGlobals() {
  if (typeof globalThis.DOMMatrix === 'undefined') {
    globalThis.DOMMatrix = class DOMMatrix {
      constructor(init) {
        const vals = Array.isArray(init) && init.length >= 6 ? init : [1, 0, 0, 1, 0, 0];
        this.a = Number(vals[0]);
        this.b = Number(vals[1]);
        this.c = Number(vals[2]);
        this.d = Number(vals[3]);
        this.e = Number(vals[4]);
        this.f = Number(vals[5]);
      }
      _mul(m) {
        return [
          this.a * m.a + this.c * m.b,
          this.b * m.a + this.d * m.b,
          this.a * m.c + this.c * m.d,
          this.b * m.c + this.d * m.d,
          this.a * m.e + this.c * m.f + this.e,
          this.b * m.e + this.d * m.f + this.f,
        ];
      }
      multiplySelf(other) {
        const m = other instanceof DOMMatrix ? other : new DOMMatrix(other);
        [this.a, this.b, this.c, this.d, this.e, this.f] = this._mul(m);
        return this;
      }
      multiply(other) {
        return new DOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).multiplySelf(other);
      }
      preMultiplySelf(other) {
        const m = other instanceof DOMMatrix ? other : new DOMMatrix(other);
        [this.a, this.b, this.c, this.d, this.e, this.f] = m._mul(this);
        return this;
      }
      translateSelf(tx = 0, ty = 0) {
        return this.multiplySelf(new DOMMatrix([1, 0, 0, 1, tx, ty]));
      }
      translate(tx = 0, ty = 0) {
        return this.multiply(new DOMMatrix([1, 0, 0, 1, tx, ty]));
      }
      scaleSelf(sx = 1, sy = sx) {
        return this.multiplySelf(new DOMMatrix([sx, 0, 0, sy, 0, 0]));
      }
      scale(sx = 1, sy = sx) {
        return this.multiply(new DOMMatrix([sx, 0, 0, sy, 0, 0]));
      }
      invertSelf() {
        const det = this.a * this.d - this.b * this.c;
        if (!det) {
          this.a = this.b = this.c = this.d = this.e = this.f = NaN;
          return this;
        }
        const { a, b, c, d, e, f } = this;
        this.a = d / det;
        this.b = -b / det;
        this.c = -c / det;
        this.d = a / det;
        this.e = (c * f - d * e) / det;
        this.f = (b * e - a * f) / det;
        return this;
      }
      inverse() {
        return new DOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).invertSelf();
      }
    };
  }
  if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class ImageData {
      constructor(dataOrWidth, widthOrHeight, maybeHeight) {
        if (typeof dataOrWidth === 'number') {
          this.width = dataOrWidth;
          this.height = widthOrHeight;
          this.data = new Uint8ClampedArray(this.width * this.height * 4);
        } else {
          this.data = dataOrWidth;
          this.width = widthOrHeight;
          this.height = maybeHeight || (dataOrWidth.length / (4 * widthOrHeight));
        }
      }
    };
  }
  if (typeof globalThis.Path2D === 'undefined') {
    globalThis.Path2D = class Path2D {
      addPath() {}
    };
  }
}

export class DocumentExtractionError extends Error {
  constructor(message, { status = 400, code = 'DOCUMENT_ERROR' } = {}) {
    super(message);
    this.name = 'DocumentExtractionError';
    this.status = status;
    this.code = code;
  }
}

function getExtension(filename = '') {
  const idx = String(filename).lastIndexOf('.');
  return idx >= 0 ? String(filename).slice(idx).toLowerCase() : '';
}

function resolveDocumentKind(filename = '', mimeType = '') {
  const ext = getExtension(filename);
  const mime = String(mimeType || '').toLowerCase();

  if (ext === '.pdf' || mime === 'application/pdf') {
    return 'pdf';
  }
  if (
    ext === '.docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (ext === '.txt' || mime.startsWith('text/plain')) {
    return 'txt';
  }
  return null;
}

/**
 * Extract clean text from an uploaded .pdf, .docx, or .txt Buffer.
 * @param {Buffer} buffer
 * @param {{ filename?: string, mimeType?: string }} options
 * @returns {Promise<{ text: string, segments: Array, provider: string, model: string }>}
 */
export async function extractTextFromDocument(buffer, { filename = '', mimeType = '' } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new DocumentExtractionError('Uploaded document is empty.', {
      status: 400,
      code: 'EMPTY_DOCUMENT',
    });
  }

  const kind = resolveDocumentKind(filename, mimeType);
  if (!kind) {
    throw new DocumentExtractionError(
      'Unsupported document type. Please upload a .pdf, .docx, or .txt file.',
      { status: 400, code: 'UNSUPPORTED_DOCUMENT_TYPE' }
    );
  }

  if (kind === 'docx') {
    try {
      const mammothMod = await import('mammoth');
      const mammoth = mammothMod.default || mammothMod;
      const parsed = await mammoth.extractRawText({ buffer });
      const text = String(parsed?.value || '').trim();

      if (!text) {
        throw new DocumentExtractionError(
          'No readable text could be extracted from this .docx file. Please ensure it contains written walkthrough content.',
          { status: 422, code: 'EMPTY_DOCUMENT_TEXT' }
        );
      }

      return {
        text,
        segments: [],
        provider: 'document-docx',
        model: 'mammoth',
      };
    } catch (err) {
      if (err instanceof DocumentExtractionError) throw err;
      throw new DocumentExtractionError(
        `Failed to read DOCX file: ${err?.message || 'Invalid or corrupted .docx document.'}`,
        { status: 400, code: 'DOCX_PARSE_ERROR' }
      );
    }
  }

  if (kind === 'txt') {
    // Reject binary files masquerading with a .txt extension
    if (buffer.includes(0)) {
      throw new DocumentExtractionError(
        'The uploaded .txt file appears to contain binary data instead of plain text.',
        { status: 400, code: 'INVALID_TEXT_FILE' }
      );
    }

    const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
    if (!text) {
      throw new DocumentExtractionError(
        'The uploaded .txt file is empty. Please include your maturity walkthrough details.',
        { status: 422, code: 'EMPTY_DOCUMENT_TEXT' }
      );
    }

    return {
      text,
      segments: [],
      provider: 'document-txt',
      model: 'utf8-text',
    };
  }

  // PDF extraction via pdf-parse v2 (lazy-loaded to avoid cold-start overhead on non-PDF routes)
  let parser;
  try {
    ensurePdfJsGlobals();
    if (!globalThis.pdfjsWorker) {
      globalThis.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    }
    const { PDFParse } = await import('pdf-parse');
    parser = new PDFParse({ data: buffer });
    const parsed = await parser.getText();
    const text = String(parsed?.text || '').trim();

    if (!text) {
      throw new DocumentExtractionError(
        'No readable text could be extracted from this PDF (scanned/image-only PDFs are not supported). Please upload a text-based .pdf, .docx, or .txt file.',
        { status: 422, code: 'EMPTY_DOCUMENT_TEXT' }
      );
    }

    return {
      text,
      segments: [],
      provider: 'document-pdf',
      model: 'pdf-parse',
    };
  } catch (err) {
    if (err instanceof DocumentExtractionError) throw err;
    throw new DocumentExtractionError(
      `Failed to read PDF file: ${err?.message || 'Invalid or corrupted PDF.'}`,
      { status: 400, code: 'PDF_PARSE_ERROR' }
    );
  } finally {
    if (parser) {
      await parser.destroy().catch(() => {});
    }
  }
}

