import { useState, useEffect } from 'react';
import './App.css';
import Header from './components/Header';
import Encode from './components/Encode';
import Decode from './components/Decode';
import Footer from './components/Footer';

export default function App() {
  const [tab, setTab] = useState('encode');
  const [darkMode, setDarkMode] = useState(true);

  useEffect(() => {
    document.documentElement.className = darkMode ? '' : 'light';
  }, [darkMode]);

  return (
    <div className="app-wrapper">
      <Header darkMode={darkMode} setDarkMode={setDarkMode} />

      {/* Tab Bar */}
      <div className="tab-bar">
        <button
          className={`tab-btn ${tab === 'encode' ? 'active-encode' : ''}`}
          onClick={() => setTab('encode')}
        >
          <span>🔒</span>
          <span>Encode</span>
          <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>Hide a message</span>
        </button>
        <button
          className={`tab-btn ${tab === 'decode' ? 'active-decode' : ''}`}
          onClick={() => setTab('decode')}
        >
          <span>🔓</span>
          <span>Decode</span>
          <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>Extract a message</span>
        </button>
      </div>

      {/* Main Content */}
      <main className="main-content">
        {tab === 'encode' ? <Encode /> : <Decode />}
      </main>

      <Footer />
    </div>
  );
}
