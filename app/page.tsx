'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, AudioLines, CircleHelp, FolderOpen, Radio, Settings2, Sparkles, Trash2, Upload, Wifi } from 'lucide-react';
import { analyze, DEFAULT_GEMINI_MODEL, deleteRecording, listRecordings, readWav, saveRecording, type Recording } from './memory';

export default function Home() {
  const [tab, setTab] = useState<'pendant' | 'recordings'>('pendant');
  const [guide, setGuide] = useState(false);
  const [rows, setRows] = useState<Recording[]>([]);
  const [selected, setSelected] = useState<string>();
  const [url, setUrl] = useState('');
  const [waveform, setWaveform] = useState<{ audio: Blob; peaks: number[] }>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [model, setModel] = useState(DEFAULT_GEMINI_MODEL);
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [reportView, setReportView] = useState<'Report' | 'Notes' | 'Tasks'>('Report');
  const [keyReady, setKeyReady] = useState(false);
  const apiKey = useRef('');
  const input = useRef<HTMLInputElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const recording = rows.find(row => row.id === selected);
  const selectedAudio = recording?.audio;

  useEffect(() => {
    listRecordings().then(files => setRows(files.sort((a, b) => b.added - a.added)))
      .catch(() => setNotice('Local recording storage could not be opened.'));
    if ('serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)
        .then(() => setOfflineReady(true)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!selectedAudio) return;
    const source = URL.createObjectURL(selectedAudio);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [selectedAudio]);

  useEffect(() => {
    if (!selectedAudio || selectedAudio.size > 12 * 1024 * 1024 || !window.AudioContext) return;
    let active = true;
    const context = new AudioContext();
    selectedAudio.arrayBuffer().then(data => context.decodeAudioData(data)).then(decoded => {
      if (!active) return;
      const samples = decoded.getChannelData(0);
      const peaks = Array.from({length: 72}, (_, index) => {
        const start = Math.floor(index * samples.length / 72);
        const end = Math.floor((index + 1) * samples.length / 72);
        let peak = 0;
        for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i]));
        return peak;
      });
      setWaveform({ audio: selectedAudio, peaks });
    }).catch(() => {}).finally(() => { void context.close().catch(() => {}); });
    return () => { active = false; };
  }, [selectedAudio]);

  async function importFile(file?: File) {
    if (!file) return;
    setTab('recordings');
    setNotice('');
    try {
      const row = await readWav(file);
      await saveRecording(row);
      setRows(files => [row, ...files]);
      setSelected(row.id);
      setNotice('Recording saved on this device.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save this recording.');
    }
  }

  async function runAnalysis() {
    if (!recording || busy) return;
    if (!apiKey.current) { settings.current?.showModal(); return; }
    if (!window.confirm('Send this WAV to Google Gemini for analysis?')) return;
    setBusy(true);
    setNotice('Sending audio to Gemini…');
    try {
      const analysis = await analyze(recording.audio, apiKey.current, model, includeTranscript);
      const updated = { ...recording, analysis };
      await saveRecording(updated);
      setRows(files => files.map(row => row.id === updated.id ? updated : row));
      setSelected(updated.id);
      setNotice('Gemini report saved on this device.');
    } catch (error) {
      const message = error instanceof SyntaxError ? 'Gemini returned an unreadable report.'
        : error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')
          ? 'Could not reach Gemini. Switch from the pendant hotspot to an internet connection and retry.'
          : error instanceof Error ? error.message : 'Analysis failed. Try again.';
      setNotice(message);
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!recording || busy || !window.confirm('Remove this recording from this device?')) return;
    try {
      await deleteRecording(recording.id);
      setRows(files => files.filter(row => row.id !== recording.id));
      setSelected(undefined);
      setUrl('');
      setNotice('Recording removed from this device.');
    } catch { setNotice('Could not remove this recording.'); }
  }

  return <div className="shell">
    <header className="top">
      <button className="brand" onClick={() => setTab('pendant')}><span className="brand-icon"><AudioLines size={19} /></span>Ambient Memory</button>
      <nav aria-label="Main navigation">
        <button aria-current={tab === 'pendant' ? 'page' : undefined} onClick={() => setTab('pendant')}><Radio size={17} />Pendant</button>
        <button aria-current={tab === 'recordings' ? 'page' : undefined} onClick={() => setTab('recordings')}><FolderOpen size={17} />Recordings</button>
      </nav>
      <button className="icon-button" aria-label="Gemini settings" onClick={() => settings.current?.showModal()}><Settings2 size={21} /></button>
    </header>
    <main>
      {tab === 'pendant' ? <>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow"><span></span> Voice recorder companion</p>
            <h1>Ambient Memory<br />Pendant</h1>
            <p>Record with your pendant, listen on your phone, and turn a conversation into notes and tasks.</p>
            <div className="actions">
              <button className="primary" aria-expanded={guide} aria-controls="wifi-guide" onClick={() => setGuide(!guide)}><Wifi size={19} />Connect pendant<ArrowRight size={17} /></button>
              <a className="secondary" href="http://192.168.4.1/" target="_blank" rel="noopener noreferrer">Open pendant controls</a>
              <button className="secondary" onClick={() => input.current?.click()}><Upload size={17} />Import WAV</button>
            </div>
          </div>
          <div className="portrait" role="img" aria-label="Gunmetal oval pendant with a flower-shaped microphone grille"><div className="cord"></div><div className="charm"><span className="bail"></span><span className="inlay"><span className="grille">{Array.from({length: 7}, (_, index) => <i key={index} style={{transform: `rotate(${index * 360 / 7}deg) translateY(-22px)`}} />)}</span></span></div></div>
        </section>
        {guide && <section className="panel guide" id="wifi-guide">
          <h2>Connect over Wi-Fi</h2>
          <ol>
            <li>Power on the pendant and join <strong>AmbientPendant-WiFi</strong> with password <strong>pendant123</strong>. Stay connected if your phone says there’s no internet.</li>
            <li>Open the pendant controls and tap Start. Check that the LED lights up, then press the physical stop switch. Wait for the LED to turn off and the WAV to appear on the microSD recording list.</li>
            <li>Download the WAV, return here, and choose <strong>Import WAV</strong>. Reconnect to the internet before using Gemini.</li>
          </ol>
          <a className="primary" href="http://192.168.4.1/" target="_blank" rel="noopener noreferrer">Open pendant controls<ArrowRight size={17} /></a>
        </section>}
        <div className="foot"><CircleHelp size={17} /><span>Install from your browser menu on Android, or choose Share → Add to Home Screen in Safari on iPhone.</span>{offlineReady && <span className="ready">Offline ready</span>}</div>
      </> : <section className="library">
        <div className="heading"><div><p className="eyebrow">On this device</p><h1>Recordings</h1></div><button className="primary" onClick={() => input.current?.click()}><Upload size={17} />Import WAV</button></div>
        <p className="notice" role="status">{notice}</p>
        <div className="library-grid">
          <div className="panel list">
            <h2>Saved recordings</h2>
            {rows.length ? rows.map(row => <button className={'row ' + (selected === row.id ? 'active' : '')} key={row.id} onClick={() => { setSelected(row.id); setNotice(''); }}><AudioLines size={19} /><span><strong>{row.title}</strong><small>{new Date(row.added).toLocaleDateString()} · {row.analysis ? 'Analyzed' : 'Saved WAV'}</small></span></button>) : <p>Download a WAV from the pendant and import it here.</p>}
          </div>
          {recording && <article className="panel detail">
            <h2>{recording.title}</h2>
            {waveform && waveform.audio === selectedAudio && <div className="waveform" aria-hidden="true">
              {waveform.peaks.map((peak, index) => <i key={index} style={{height: `${Math.max(4, Math.sqrt(peak) * 100)}%`}} />)}
            </div>}
            {url && <audio key={url} controls src={url} aria-label="Recording playback" />}
            <div className="actions">
              <button className="primary" disabled={busy} onClick={runAnalysis}><Sparkles size={17} />{busy ? 'Analyzing…' : 'Analyze with Gemini'}</button>
              {url && <a className="secondary" href={url} download={recording.title}><ArrowDownToLine size={17} />Download</a>}
              <button className="icon-button" disabled={busy} onClick={remove} aria-label="Delete recording"><Trash2 size={18} /></button>
            </div>
            <label className="analysis-option"><input type="checkbox" checked={includeTranscript} disabled={busy} onChange={event => setIncludeTranscript(event.currentTarget.checked)} /> Include full transcript (uses more credits)</label>
            {recording.analysis && <div className="report">
              <div className="result-tabs" role="group" aria-label="Analysis view">
                {(['Report', 'Notes', 'Tasks'] as const).map(view => <button key={view} type="button" aria-pressed={reportView === view} onClick={() => setReportView(view)}>{view}</button>)}
              </div>
              {reportView === 'Report' && <p>{recording.analysis.report}</p>}
              {reportView === 'Notes' && (recording.analysis.notes.length ? <ul>{recording.analysis.notes.map((note, i) => <li key={i}>{note}</li>)}</ul> : <p>No notes identified.</p>)}
              {reportView === 'Tasks' && (recording.analysis.tasks.length ? <ul>{recording.analysis.tasks.map((task, i) => <li key={i}>{task}</li>)}</ul> : <p>No tasks identified.</p>)}
              {recording.analysis.transcript && <details><summary>Transcript</summary><p>{recording.analysis.transcript}</p></details>}
            </div>}
          </article>}
        </div>
      </section>}
    </main>
    <input type="file" ref={input} hidden accept=".wav,audio/wav,audio/x-wav" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void importFile(file); }} />
    <dialog ref={settings} onClose={() => settings.current?.querySelector('form')?.reset()}>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const entered = String(data.get('key') ?? '').trim();
        if (entered) { apiKey.current = entered; setKeyReady(true); }
        setModel(String(data.get('model')).trim());
        settings.current?.close();
      }}>
        <p className="eyebrow">Audio analysis</p><h2>Gemini settings</h2>
        <p>Enter your personal API key. It stays in this page’s memory until you close or reload it. The browser can access it during use.</p>
        <label>Gemini API key<input name="key" type="password" autoComplete="off" placeholder={keyReady ? 'Key set for this session' : 'Paste your key'} /></label>
        <label>Model ID<input name="model" defaultValue={model} required spellCheck={false} /></label>
        <div className="actions"><button className="primary" type="submit">Save for this session</button><button type="button" className="secondary" onClick={() => settings.current?.close()}>Cancel</button>{keyReady && <button type="button" className="secondary" onClick={() => { apiKey.current = ''; setKeyReady(false); settings.current?.close(); }}>Clear key</button>}</div>
      </form>
    </dialog>
  </div>;
}
