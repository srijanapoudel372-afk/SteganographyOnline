export default function Header({ darkMode, setDarkMode }) {
  return (
    <header className="site-header">
      <button
        className="theme-toggle"
        onClick={() => setDarkMode(!darkMode)}
        title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        aria-label="Toggle theme"
      >
        {darkMode ? '☀️' : '🌙'}
      </button>

      <div className="header-eyebrow">
        <span className="eyebrow-dot" />
        LSB Steganography &bull; Browser-Only &bull; No Upload
      </div>

      <h1 className="site-title">
        <span className="accent">Stegan</span>ography
        <span className="accent2">Online</span>
      </h1>

      <p className="site-subtitle">
        Hide secret messages inside images using Least Significant Bit encoding.
        All processing happens locally in your browser — nothing leaves your device.
      </p>
    </header>
  );
}
