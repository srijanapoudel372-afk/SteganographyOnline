import { useState, useRef, useCallback, useMemo } from 'react';

// ─────────────────────────────────────────────
//  Allowed image formats for steganography
//  JPEG is excluded — lossy compression destroys LSB data
// ─────────────────────────────────────────────
const ALLOWED_TYPES = ['image/png', 'image/bmp', 'image/gif', 'image/webp'];
const MAX_MESSAGE_LENGTH = 100000;

// ─────────────────────────────────────────────
//  LSB DECODE ENGINE
//  Reads the least significant bit of each R, G, B channel
//  in sequence, groups every 16 bits into a UTF-16 char code,
//  and stops when it hits a null terminator (charCode === 0).
// ─────────────────────────────────────────────
function decodeMessageFromImage(imgElement) {
  // Create an off-screen canvas matching the image dimensions
  const canvas = document.createElement('canvas');
  canvas.width  = imgElement.naturalWidth;
  canvas.height = imgElement.naturalHeight;

  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgElement, 0, 0);

  // Get raw pixel data: [R, G, B, A,  R, G, B, A, ...]
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  let binaryString = '';
  let message      = '';

  for (let i = 0; i < data.length; i++) {
    // Skip the alpha channel (every 4th byte)
    if (i % 4 === 3) continue;

    // Extract the least significant bit of this channel
    binaryString += (data[i] & 1).toString();

    // Every time we accumulate 16 bits, decode one UTF-16 character
    if (binaryString.length % 16 === 0) {
      const charCode = parseInt(binaryString.slice(-16), 2);

      // Null terminator signals the end of the hidden message
      if (charCode === 0) break;

      message += String.fromCharCode(charCode);

      // Safety guard against runaway decoding on non-encoded images
      if (message.length > MAX_MESSAGE_LENGTH) {
        throw new Error(
          'Decoded message exceeds the maximum allowed size. ' +
          'This image may not contain a valid encoded message.'
        );
      }
    }
  }

  return message;
}

// ─────────────────────────────────────────────
//  HELPER — format file size for display
// ─────────────────────────────────────────────
function formatFileSize(bytes) {
  if (bytes < 1024)       return `${bytes} B`;
  if (bytes < 1048576)    return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

// ─────────────────────────────────────────────
//  HELPER — validate file type
// ─────────────────────────────────────────────
function validateFile(file) {
  if (!file) return 'No file selected.';
  if (!ALLOWED_TYPES.includes(file.type)) {
    return `Unsupported file type "${file.type || 'unknown'}". Please use PNG, BMP, GIF, or WebP. JPEG is not supported because its lossy compression destroys hidden data.`;
  }
  return null; // null means valid
}

// ─────────────────────────────────────────────
//  MAIN COMPONENT
// ─────────────────────────────────────────────
export default function Decode() {
  // ── Image state ──────────────────────────────
  const [imgSrc,    setImgSrc]    = useState(null);   // base64 data URL shown in <img>
  const [imgFile,   setImgFile]   = useState(null);   // original File object (for name/size)
  const [imgDims,   setImgDims]   = useState(null);   // { w, h } natural image dimensions

  // ── Result state ─────────────────────────────
  const [decodedMsg,  setDecodedMsg]  = useState('');
  const [status,      setStatus]      = useState(null); // { type: 'success'|'error'|'warn', text }
  const [loading,     setLoading]     = useState(false);

  // ── UI state ─────────────────────────────────
  const [dragging,    setDragging]    = useState(false);
  const [copied,      setCopied]      = useState(false);
  const [showBinary,  setShowBinary]  = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  // ── Refs ─────────────────────────────────────
  const imgRef       = useRef(null);
  const fileInputRef = useRef(null);

  // ─────────────────────────────────────────────
  //  FILE HANDLING
  // ─────────────────────────────────────────────
  const handleFile = useCallback((file) => {
    if (!file) return;

    // Validate the file type before doing anything else
    const validationError = validateFile(file);
    if (validationError) {
      setStatus({ type: 'error', text: validationError });
      return;
    }

    // Reset all previous results when a new image is loaded
    setStatus(null);
    setDecodedMsg('');
    setCopied(false);
    setShowBinary(false);
    setShowDetails(false);
    setImgFile(file);
    setImgDims(null);

    // Read the file as a base64 data URL so we can display it
    const reader = new FileReader();
    reader.onload = (e) => setImgSrc(e.target.result);
    reader.onerror = () => setStatus({ type: 'error', text: 'Failed to read the file. Please try again.' });
    reader.readAsDataURL(file);
  }, []);

  // Called when the <input type="file"> changes
  const onInputChange = (e) => {
    handleFile(e.target.files[0]);
    // Reset the input so the same file can be re-selected if removed
    e.target.value = '';
  };

  // Drag-and-drop handlers
  const onDragOver  = (e) => { e.preventDefault(); setDragging(true);  };
  const onDragLeave = ()  => setDragging(false);
  const onDrop      = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  };

  // Called once the <img> has loaded so we can read its natural dimensions
  const onImageLoad = () => {
    if (imgRef.current) {
      setImgDims({
        w: imgRef.current.naturalWidth,
        h: imgRef.current.naturalHeight,
      });
    }
  };

  // Remove the current image and reset everything
  const removeImage = () => {
    setImgSrc(null);
    setImgFile(null);
    setImgDims(null);
    setDecodedMsg('');
    setStatus(null);
    setShowBinary(false);
    setShowDetails(false);
    setCopied(false);
  };

  // ─────────────────────────────────────────────
  //  DECODE HANDLER
  // ─────────────────────────────────────────────
  const handleDecode = async () => {
    if (!imgSrc) {
      setStatus({ type: 'error', text: 'Please upload an image before decoding.' });
      return;
    }
    if (!imgRef.current) {
      setStatus({ type: 'error', text: 'Image not ready. Please wait a moment and try again.' });
      return;
    }

    setLoading(true);
    setStatus(null);
    setDecodedMsg('');
    setCopied(false);
    setShowBinary(false);

    // Defer execution to next tick so the UI (loading spinner) can render first
    await new Promise((resolve) => setTimeout(resolve, 80));

    try {
      const msg = decodeMessageFromImage(imgRef.current);

      if (!msg || msg.length === 0) {
        setStatus({
          type: 'warn',
          text: 'No hidden message was found in this image. ' +
                'Make sure you are using an image that was previously encoded with this tool, ' +
                'and that it has not been re-saved as JPEG.',
        });
      } else {
        setDecodedMsg(msg);
        setStatus({
          type: 'success',
          text: `Hidden message successfully decoded! Found ${msg.length.toLocaleString()} character${msg.length !== 1 ? 's' : ''}.`,
        });
      }
    } catch (err) {
      setStatus({
        type: 'error',
        text: `Decoding failed: ${err.message}`,
      });
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────
  //  COPY TO CLIPBOARD
  // ─────────────────────────────────────────────
  const handleCopy = () => {
    if (!decodedMsg) return;

    // Modern clipboard API
    navigator.clipboard.writeText(decodedMsg)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      })
      .catch(() => {
        // Fallback for older browsers or restricted environments
        try {
          const el = document.createElement('textarea');
          el.value = decodedMsg;
          el.style.position = 'fixed';
          el.style.opacity  = '0';
          document.body.appendChild(el);
          el.focus();
          el.select();
          document.execCommand('copy');
          document.body.removeChild(el);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          setStatus({ type: 'error', text: 'Could not copy to clipboard. Please select and copy manually.' });
        }
      });
  };

  // ─────────────────────────────────────────────
  //  SAVE AS TEXT FILE
  // ─────────────────────────────────────────────
  const handleSaveTxt = () => {
    if (!decodedMsg) return;
    const blob = new Blob([decodedMsg], { type: 'text/plain;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'decoded_message.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ─────────────────────────────────────────────
  //  BINARY REPRESENTATION (memoized — only recalculates when decodedMsg changes)
  //  Converts each character to its 16-bit UTF-16 binary representation
  // ─────────────────────────────────────────────
  const binaryRepresentation = useMemo(() => {
    if (!decodedMsg) return '';
    return Array.from(decodedMsg)
      .map((char) => char.charCodeAt(0).toString(2).padStart(16, '0'))
      .join(' ');
  }, [decodedMsg]);

  // ─────────────────────────────────────────────
  //  COMPUTED STEP STATES  (for progress indicators)
  // ─────────────────────────────────────────────
  const step1Done = !!imgSrc;
  const step2Done = !!decodedMsg && status?.type === 'success';
  const step3Done = step2Done && copied;

  // ─────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────
  return (
    <div>

      {/* ── STEP PROGRESS INDICATOR ─────────────── */}
      <div className="steps-row">
        {[
          { label: 'Upload Stego Image', done: step1Done },
          { label: 'Decode',             done: step2Done },
          { label: 'Copy Message',       done: step3Done },
        ].map(({ label, done }, i) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div className={`step-item ${done ? 'done green-step' : ''}`}>
              <div className="step-num">{done ? '✓' : i + 1}</div>
              <span style={{ fontSize: '0.72rem' }}>{label}</span>
            </div>
            {i < 2 && <div className="step-connector" />}
          </div>
        ))}
      </div>

      {/* ── INFO BANNER ─────────────────────────── */}
      <div className="info-panel green" style={{ marginBottom: 20 }}>
        <span>ℹ️</span>
        <span>
          Upload an image that was previously encoded with this tool. The decoder reads the Least
          Significant Bit (LSB) of each R, G, B channel to reconstruct the hidden message.{' '}
          <strong>Only PNG, BMP, or WebP</strong> images retain LSB data intact — JPEG compression
          permanently destroys it.
        </span>
      </div>

      {/* ── STEP 1: UPLOAD IMAGE ─────────────────── */}
      <div className="steg-card">
        <div className="card-heading green">Step 1 — Upload Encoded Image</div>

        {!imgSrc ? (
          /* Drop Zone — shown when no image is loaded */
          <div
            className={`drop-zone green ${dragging ? 'dragging' : ''}`}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            aria-label="Upload encoded image"
            onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
          >
            <span className="drop-icon">🔍</span>
            <div className="drop-label">Drag &amp; drop your encoded image here</div>
            <div className="drop-sublabel">
              or click to browse &nbsp;·&nbsp; PNG &nbsp;·&nbsp; BMP &nbsp;·&nbsp; WebP &nbsp;·&nbsp; GIF
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.bmp,.webp,.gif,image/png,image/bmp,image/webp,image/gif"
              onChange={onInputChange}
              style={{ display: 'none' }}
              aria-hidden="true"
            />
          </div>
        ) : (
          /* Image Preview — shown once an image is loaded */
          <div>
            <div className="img-preview-wrap">
              <img
                ref={imgRef}
                src={imgSrc}
                alt="Uploaded encoded image preview"
                className="img-preview"
                crossOrigin="anonymous"
                onLoad={onImageLoad}
              />
              <span className="img-preview-badge">{imgFile?.name}</span>
            </div>

            {/* Image metadata details (toggleable) */}
            {imgDims && (
              <div style={{ marginTop: 12 }}>
                <button
                  className="btn-steg btn-outline"
                  style={{ fontSize: '0.78rem', padding: '6px 14px' }}
                  onClick={() => setShowDetails((s) => !s)}
                >
                  {showDetails ? '▲ Hide Details' : '▼ Show Image Details'}
                </button>

                {showDetails && (
                  <div
                    className="steg-alert alert-info"
                    style={{ marginTop: 10, flexDirection: 'column', gap: 4 }}
                  >
                    <div><strong>File name:</strong> {imgFile?.name}</div>
                    <div><strong>File size:</strong> {formatFileSize(imgFile?.size ?? 0)}</div>
                    <div><strong>Dimensions:</strong> {imgDims.w} × {imgDims.h} px</div>
                    <div><strong>Format:</strong> {imgFile?.type}</div>
                    <div>
                      <strong>Max capacity:</strong>{' '}
                      {Math.floor((imgDims.w * imgDims.h * 3) / 16 - 1).toLocaleString()} characters
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Remove image button */}
            <div style={{ marginTop: 12 }}>
              <button
                className="btn-steg btn-outline"
                style={{ fontSize: '0.78rem', padding: '7px 16px' }}
                onClick={removeImage}
              >
                ✕ Remove Image
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── STEP 2: DECODE BUTTON ────────────────── */}
      <div className="steg-card">
        <div className="card-heading green">Step 2 — Extract Hidden Message</div>

        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
          Click the button below to begin the LSB decoding process. The algorithm will scan every
          pixel of the image, extract the least significant bit from each color channel, and
          reconstruct the original hidden message.
        </p>

        <button
          className="btn-steg btn-green"
          onClick={handleDecode}
          disabled={loading || !imgSrc}
          style={{ minWidth: 180 }}
        >
          {loading ? (
            <>
              <span className="spinner green" style={{ width: 16, height: 16, borderWidth: 2 }} />
              Decoding…
            </>
          ) : (
            '🔓 Decode Message'
          )}
        </button>

        {/* Loading indicator with extra detail */}
        {loading && (
          <div className="spinner-wrap" style={{ justifyContent: 'flex-start', paddingLeft: 0, marginTop: 14 }}>
            <div className="spinner green" />
            <span>Reading pixel LSBs and reconstructing hidden message…</span>
          </div>
        )}

        {/* Success / error / warning alert */}
        {status && (
          <div
            className={`steg-alert alert-${
              status.type === 'warn' ? 'warn' : status.type
            }`}
            style={{ marginTop: 14 }}
          >
            <span>
              {status.type === 'success' ? '✓' : status.type === 'error' ? '✗' : '⚠'}
            </span>
            <span>{status.text}</span>
          </div>
        )}
      </div>

      {/* ── STEP 3: DECODED MESSAGE ──────────────── */}
      {decodedMsg && (
        <>
          <div className="steg-card">
            <div className="card-heading green">Step 3 — Hidden Message</div>

            {/* Decoded output label */}
            <div className="decoded-label">
              Decoded output &mdash; {decodedMsg.length.toLocaleString()} character
              {decodedMsg.length !== 1 ? 's' : ''}
            </div>

            {/* The decoded message box */}
            <div className="decoded-box">{decodedMsg}</div>

            {/* Action buttons */}
            <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>

              {/* Copy to Clipboard */}
              <button className="btn-steg btn-green" onClick={handleCopy}>
                {copied ? '✓ Copied!' : '📋 Copy to Clipboard'}
              </button>

              {/* Save as .txt */}
              <button className="btn-steg btn-outline" onClick={handleSaveTxt}>
                ⬇ Save as .txt
              </button>

              {/* Toggle binary view */}
              <button
                className="btn-steg btn-outline"
                onClick={() => setShowBinary((s) => !s)}
              >
                {showBinary ? '🔼 Hide Binary' : '🔽 Show Binary (UTF-16)'}
              </button>

            </div>

            {/* Confirmation message after copying */}
            {copied && (
              <div className="steg-alert alert-success" style={{ marginTop: 12 }}>
                <span>✓</span>
                <span>Message copied to clipboard successfully!</span>
              </div>
            )}
          </div>

          {/* ── BINARY PANEL (conditionally shown) ─── */}
          {showBinary && (
            <div className="steg-card">
              <div className="card-heading green">Binary Representation (UTF-16)</div>

              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.6 }}>
                Each character below is displayed as its 16-bit UTF-16 binary code. This is
                the exact bit sequence that was embedded into the image pixel data using LSB
                steganography.
              </p>

              <pre className="decoded-box" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {binaryRepresentation}
              </pre>

              <div style={{ marginTop: 10 }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', fontFamily: 'var(--mono)' }}>
                  {binaryRepresentation.replace(/ /g, '').length.toLocaleString()} total bits &nbsp;·&nbsp;
                  {decodedMsg.length.toLocaleString()} characters &nbsp;·&nbsp;
                  16 bits per character
                </span>
              </div>
            </div>
          )}
        </>
      )}

    </div>
  );
}