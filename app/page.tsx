"use client";
import { useEffect, useState } from "react";
type Status = { connected: boolean };
type Result = { title: string; ok: boolean; url?: string | null; error?: string };
export default function Home() {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [labels, setLabels] = useState("");
  const [content, setContent] = useState("");
  const [bulkJson, setBulkJson] = useState("");
  const [bulkMode, setBulkMode] = useState(false);
  const [draft, setDraft] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  async function refresh() {
    try { const r = await fetch("/api/status"); const d: Status = await r.json(); setConnected(d.connected); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  async function publish() {
    setBusy(true); setMessage(""); setResults([]);
    try {
      const payload = bulkMode
        ? { articles: JSON.parse(bulkJson), draft }
        : { title, labels: labels.split(",").map(x => x.trim()).filter(Boolean), content, draft };
      const r = await fetch("/api/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Publishing failed.");
      setMessage(d.message || "Publishing finished.");
      if (Array.isArray(d.results)) setResults(d.results);
      else setResults([{ title, ok: true, url: d.url }]);
      if (!draft && !bulkMode) { setTitle(""); setLabels(""); setContent(""); }
    } catch (e) { setMessage(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  }
  return <main className="shell">
    <div className="brand">Spotlight Africa Hub</div>
    <h1>Publisher</h1>
    <p className="sub">Prepare articles and send them directly to the Spotlight Africa Hub blog.</p>
    <section className="panel">
      <p className="status">{loading ? "Checking Google connection…" : connected ? "Google Blogger account connected." : "Google account not connected yet."}</p>
      {!connected && <a className="linkbtn primary" href="/api/auth/login">Connect Google account</a>}
      {connected && <button className="secondary" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); setConnected(false); }}>Disconnect</button>}
      <div className="modeSwitch">
        <button type="button" className={!bulkMode ? "primary" : "secondary"} onClick={() => { setBulkMode(false); setMessage(""); setResults([]); }}>Single article</button>
        <button type="button" className={bulkMode ? "primary" : "secondary"} onClick={() => { setBulkMode(true); setMessage(""); setResults([]); }}>Bulk articles</button>
      </div>
      {!bulkMode ? <>
        <label htmlFor="title">Article title</label>
        <input id="title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Enter article headline" />
        <label htmlFor="labels">Labels (comma separated)</label>
        <input id="labels" value={labels} onChange={e => setLabels(e.target.value)} placeholder="Entertainment, Nigeria, Creators" />
        <label htmlFor="content">Article content (HTML supported)</label>
        <textarea id="content" value={content} onChange={e => setContent(e.target.value)} placeholder="Write or paste your complete article here…" />
      </> : <>
        <label htmlFor="bulk">Articles JSON (maximum 10 per batch)</label>
        <textarea id="bulk" value={bulkJson} onChange={e => setBulkJson(e.target.value)} placeholder={'[\n  {\n    "title": "Article headline",\n    "content": "<p>Full article in HTML...</p>",\n    "labels": ["People", "Nigeria"]\n  }\n]'} />
        <p className="note">Paste an array of article objects. Each needs a title and content; labels are optional. Articles are processed one by one, and a failure on one does not stop the others.</p>
      </>}
      <label><input type="checkbox" checked={draft} onChange={e => setDraft(e.target.checked)} style={{width: "auto", marginRight: 9}} /> Save as draft instead of publishing</label>
      <div className="actions"><button className="primary" disabled={!connected || busy || (bulkMode ? !bulkJson.trim() : !title.trim() || !content.trim())} onClick={publish}>{busy ? "Working…" : draft ? (bulkMode ? "Save batch as drafts" : "Save draft") : (bulkMode ? "Publish batch" : "Publish article")}</button></div>
      {message && <div className="message" role="status">{message}</div>}
      {results.length > 0 && <div className="results"><h2>Results</h2>{results.map((item, i) => <div className="result" key={i}><strong>{item.ok ? "Saved" : "Failed"}:</strong> {item.title}{item.url && <> — <a href={item.url} target="_blank" rel="noreferrer">Open post</a></>}{item.error && <p>{item.error}</p>}</div>)}</div>}
      <p className="note">Only connect the Google account that has permission to manage the Spotlight Africa Hub Blogger site. Your Google tokens are encrypted and stored in a secure, HttpOnly session cookie. Do not share credentials with anyone.</p>
    </section>
    <footer>Spotlight Africa Hub · Publishing workspace</footer>
  </main>;
}
