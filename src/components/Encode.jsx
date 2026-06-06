import { useState, useRef, useCallback } from 'react';

const ALLOWED = ['image/png', 'image/bmp', 'image/gif', 'image/webp'];
const MAX_CHARS = 100000;

/* ── LSB ENCODE ── */
function encodeMessageToCanvas(imgEl, message) {
  const canvas = document.createElement('canvas');
  canvas.width = imgEl.naturalWidth;
  canvas.height = imgEl.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgEl, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  // Build binary string: UTF-16 chars + null terminator
  const fullMessage = message + '\0';
  let binary = '';
  for (let i = 0; i < fullMessage.length; i++) {
    const code = fullMessage.charCodeAt(i);
    binary += code.toString(2).padStart(16, '0');
  }

  if (binary.length > data.length * 3 / 4) {
    throw new Error('Message too long for this image');
  }

  let bitIdx = 0;
  for (let i = 0; i < data.length && bitIdx < binary.length; i++) {
    // Skip alpha channel (i % 4 === 3)
    if (i % 4 === 3) continue;
    data[i] = (data[i] & 0xFE) | parseInt(binary[bitIdx], 10);
    bitIdx++;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/* ── CAPACITY CALC ── */
function getCapacity(imgEl) {
  if (!imgEl) return 0;
  const pixels = imgEl.naturalWidth * imgEl.naturalHeight;
  // 3 channels per pixel, 1 bit each → 3 bits/pixel → chars = bits/16
  return Math.floor((pixels * 3) / 16) - 1;
}

export default function Encode() {
  const [imgSrc, setImgSrc] = useState(null);
  const [imgFile, setImgFile] = useState(null);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState(null); // { type, text }
  const [loading, setLoading] = useState(false);
  const [encodedURL, setEncodedURL] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [capacity, setCapacity] = useState(0);
  const imgRef = useRef(null);
  const fileInputRef = useRef(null);

  const handleFile = useCallback((file) => {
    if (!file) return;
    if (!ALLOWED.includes(file.type)) {
      setStatus({ type: 'error', text: `Invalid file type. Allowed: PNG, BMP, GIF, WEBP. Got: ${file.type || 'unknown'}` });
      return;
    }
    setStatus(null);
    setEncodedURL(null);
    setImgFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setImgSrc(e.target.result);
    reader.readAsDataURL(file);
  }, []);

  const onInputChange = (e) => handleFile(e.target.files[0]);

  const onDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const onDragLeave = () => setDragging(false);
  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  };

  const onImgLoad = () => {
    if (imgRef.current) setCapacity(getCapacity(imgRef.current));
  };

  const handleEncode = async () => {
    if (!imgSrc) { setStatus({ type: 'error', text: 'Please select an image first.' }); return; }
    if (!message.trim()) { setStatus({ type: 'error', text: 'Please enter a secret message.' }); return; }
    if (message.length > capacity) {
      setStatus({ type: 'error', text: `Message too long. Max capacity: ${capacity.toLocaleString()} chars. Your message: ${message.length.toLocaleString()} chars.` });
      return;
    }

    setLoading(true);
    setStatus(null);
    setEncodedURL(null);

    // Defer to next tick so UI can update
    await new Promise(r => setTimeout(r, 60));

    try {
      const canvas = encodeMessageToCanvas(imgRef.current, message);
      const url = canvas.toDataURL('image/png');
      setEncodedURL(url);
      setStatus({ type: 'success', text: `✓ Message encoded successfully into ${message.length.toLocaleString()} characters. Download your stego image below.` });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!encodedURL) return;
    const a = document.createElement('a');
    a.href = encodedURL;
    const base = imgFile ? imgFile.name.replace(/\.[^/.]+$/, '') : 'image';
    a.download = `${base}_encoded.png`;
    a.click();
  };

  const usedPct = capacity > 0 ? Math.min((message.length / capacity) * 100, 100) : 0;
  const barClass = usedPct > 90 ? 'danger' : usedPct > 70 ? 'warn' : '';
  const counterClass = message.length > capacity * 0.9 ? 'danger' : message.length > capacity * 0.7 ? 'warn' : '';

  const step1Done = !!imgSrc;
  const step2Done = step1Done && message.trim().length > 0;
  const step3Done = !!encodedURL;

  return (
    <div>
      {/* Step indicator */}
      <div className="steps-row">
        {['Upload Image', 'Enter Message', 'Download'].map((label, i) => {
          const done = [step1Done, step2Done, step3Done][i];
          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <div className={`step-item ${done ? 'done' : ''}`}>
                <div className="step-num">{done ? '✓' : i + 1}</div>
                <span style={{ fontSize: '0.72rem' }}>{label}</span>
              </div>
              {i < 2 && <div className="step-connector" />}
            </div>
          );
        })}
      </div>

      {/* Info banner */}
      <div className="info-panel" style={{ marginBottom: 20 }}>
        <span>ℹ️</span>
        <span>
          LSB steganography modifies the least significant bit of each color channel to encode your message. Changes are imperceptible to the human eye. <strong>Use PNG, BMP, or WebP</strong> — JPEG compression will destroy the hidden data.
        </span>
      </div>

      {/* Step 1: Upload */}
      <div className="steg-card">
        <div className="card-heading">Step 1 — Select Cover Image</div>
        {!imgSrc ? (
          <div
            className={`drop-zone ${dragging ? 'dragging' : ''}`}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="drop-icon">🖼️</span>
            <div className="drop-label">Drag &amp; drop an image here</div>
            <div className="drop-sublabel">or click to browse · PNG · BMP · WebP · GIF</div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.bmp,.webp,.gif,image/png,image/bmp,image/webp,image/gif"
              onChange={onInputChange}
              style={{ display: 'none' }}
            />
          </div>
        ) : (
          <div>
            <div className="img-preview-wrap">
              <img
                ref={imgRef}
                src={imgSrc}
                alt="Cover"
                className="img-preview"
                onLoad={onImgLoad}
              />
              <span className="img-preview-badge">
                {imgFile?.name}
              </span>
            </div>
            {capacity > 0 && (
              <div className="capacity-bar-wrap">
                <div className="capacity-label">
                  <span>Message capacity</span>
                  <span>{capacity.toLocaleString()} chars max</span>
                </div>
                <div className="capacity-bar-bg">
                  <div
                    className={`capacity-bar-fill ${barClass}`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
              </div>
            )}
            <div style={{ marginTop: 12 }}>
              <button
                className="btn-steg btn-outline"
                style={{ fontSize: '0.78rem', padding: '7px 16px' }}
                onClick={() => { setImgSrc(null); setImgFile(null); setEncodedURL(null); setStatus(null); setCapacity(0); }}
              >
                ✕ Remove Image
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Message */}
      <div className="steg-card">
        <div className="card-heading">Step 2 — Secret Message</div>
        <textarea
          className="msg-textarea"
          placeholder="Type your secret message here..."
          value={message}
          onChange={e => setMessage(e.target.value)}
          maxLength={MAX_CHARS}
          spellCheck={false}
        />
        <div className={`char-counter ${counterClass}`}>
          {message.length.toLocaleString()} / {capacity > 0 ? capacity.toLocaleString() : MAX_CHARS.toLocaleString()} characters
          {capacity > 0 && message.length > capacity && (
            <span style={{ marginLeft: 8, color: 'var(--red)' }}>⚠ exceeds image capacity</span>
          )}
        </div>
      </div>

      {/* Encode button */}
      <div className="steg-card">
        <div className="card-heading">Step 3 — Encode &amp; Download</div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            className="btn-steg btn-cyan"
            onClick={handleEncode}
            disabled={loading || !imgSrc || !message.trim()}
          >
            {loading ? (
              <>
                <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                Encoding…
              </>
            ) : (
              <> 🔒 Encode Message </>
            )}
          </button>

          {encodedURL && (
            <button className="btn-steg btn-green" onClick={handleDownload}>
              ⬇ Download Stego Image
            </button>
          )}
        </div>

        {loading && (
          <div className="spinner-wrap" style={{ justifyContent: 'flex-start', paddingLeft: 0, marginTop: 12 }}>
            <div className="spinner" />
            <span>Encoding message into pixel data…</span>
          </div>
        )}

        {status && (
          <div className={`steg-alert alert-${status.type}`} style={{ marginTop: 14 }}>
            <span>{status.type === 'success' ? '✓' : status.type === 'error' ? '✗' : 'ℹ'}</span>
            <span>{status.text}</span>
          </div>
        )}
      </div>
    </div>
  );
}
