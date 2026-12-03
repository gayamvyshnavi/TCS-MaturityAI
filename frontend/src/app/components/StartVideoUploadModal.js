'use client';

import React, { useEffect, useRef, useState } from 'react';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ACCEPTED_TYPES = '.mp4,.webm,.mp3,.m4a,.wav,.mpeg,.mpga';

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StartVideoUploadModal({
  isOpen,
  framework,
  frameworkConfig,
  onReportGenerated,
  onContinue,
  onClose,
}) {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSelectedFile(null);
    setError('');
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [framework, isOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen || !framework || !frameworkConfig) return null;

  const fw = frameworkConfig;
  const isAudioOnly = (selectedFile?.type || '').startsWith('audio/');

  const handleFileChange = (e) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setError(
        `File is ${formatFileSize(file.size)}, which exceeds the 25 MB Whisper limit. Please compress the video or extract an MP3/M4A audio file under 25 MB.`
      );
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleUploadAndGenerate = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a video or audio file first.');
      return;
    }

    setUploading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('framework', framework);

      const res = await fetch('/api/media/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false || !data.assessmentId) {
        setError(data.message || `Failed to generate report (HTTP ${res.status}).`);
        return;
      }

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onReportGenerated) {
        onReportGenerated(data.assessmentId);
      }
    } catch (err) {
      setError(err.message || 'Network error while uploading video.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(15, 23, 42, 0.78)',
      backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}>
      <div style={{
        background: 'var(--bg-card)',
        border: `1px solid ${fw.color}40`,
        borderTop: `3px solid ${fw.color}`,
        borderRadius: '18px',
        padding: '32px',
        maxWidth: '560px',
        width: '100%',
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: '0 24px 70px rgba(0,0,0,0.65)',
      }}>
        <div className="d-flex align-items-center gap-3 mb-3">
          <div style={{
            width: '44px', height: '44px', borderRadius: '11px',
            background: `${fw.color}18`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <span className="material-icons" style={{ color: fw.color, fontSize: '1.45rem' }}>video_call</span>
          </div>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: fw.color, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              {fw.tag} · {fw.label}
            </div>
            <h2 style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Upload Walkthrough Video
            </h2>
          </div>
        </div>

        <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '20px' }}>
          Upload your {framework} walkthrough video or audio file (max 25 MB). It will automatically analyze your practices across L0–L5 and generate your {framework} maturity report.
        </p>

        {error && (
          <div style={{
            background: 'rgba(248, 81, 73, 0.1)',
            border: '1px solid rgba(248, 81, 73, 0.35)',
            color: '#ff7b72',
            borderRadius: '10px',
            padding: '10px 14px',
            fontSize: '0.84rem',
            marginBottom: '16px',
          }}>
            {error}
          </div>
        )}

        <form onSubmit={handleUploadAndGenerate}>
          <div className="mb-3">
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Video / Audio File (MP4, WebM, MP3, M4A, WAV — max 25 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              onChange={handleFileChange}
              disabled={uploading}
              className="form-control"
              style={{
                background: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border)',
                fontSize: '0.85rem',
              }}
            />
          </div>

          {previewUrl && (
            <div className="mb-3">
              {isAudioOnly ? (
                <audio controls src={previewUrl} style={{ width: '100%' }} />
              ) : (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={previewUrl}
                  style={{ width: '100%', maxHeight: '220px', borderRadius: '10px', background: '#000' }}
                />
              )}
            </div>
          )}

          <div className="d-flex flex-column gap-2 mt-3">
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="btn-premium w-100 justify-content-center"
              style={{
                padding: '11px',
                fontSize: '0.92rem',
                opacity: uploading || !selectedFile ? 0.65 : 1,
              }}
            >
              {uploading ? 'Analyzing Video & Generating Report...' : 'Upload & Generate Report'}
            </button>

            <button
              type="button"
              onClick={onContinue}
              disabled={uploading}
              style={{
                background: 'transparent',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                borderRadius: '8px',
                padding: '10px',
                cursor: uploading ? 'not-allowed' : 'pointer',
                fontSize: '0.88rem',
                fontWeight: 700,
              }}
            >
              Skip &amp; Continue to Assessment →
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '0.82rem',
                cursor: uploading ? 'not-allowed' : 'pointer',
                padding: '4px',
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
