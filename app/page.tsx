"use client";
import { useEffect, useState } from "react";
type Status = { connected: boolean };
export default function Home() {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [labels, setLabels] = useState("");
  const [content, setContent] = useState("");
  const [draft, setDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function refresh() {
    try { const r = await fetch("/api/status"); const d: Status = await r.json(); setConnected(d.connected); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  async function publish() {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, labels: labels.split(",").map(x => x.trim()).filter(Boolean), content, draft }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Publishing failed.");
      setMessage(d.url ? `Successfully published: ${d.url}` : "Article saved as a draft.");
      if (!draft) { setTitle(""); setLabels(""); setContent(""); }
    } catch (e) { setMessage(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  }
  return <main className="shell">
    <div className="brand">Spotlight Africa Hub</div>
    <h1>Publisher</h1>
    <p className="sub">Prepare your article here and publish it directly to the Spotlight Africa Hub blog.</p>
    <section className="panel">
      <p className="status">{loading ? "Checking Google connection…" : connected ? "Google Blogger account connected." : "Google account not connected yet."}</p>
      {!connected && <a className="linkbtn primary" href="/api/auth/login">Connect Google account</a>}
      {connected && <button className="secondary" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); setConnected(false); }}>Disconnect</button>}
      <label htmlFor="title">Article title</label>
      <input id="title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Enter article headline" />
      <label htmlFor="labels">Labels (comma separated)</label>
      <input id="labels" value={labels} onChange={e => setLabels(e.target.value)} placeholder="Entertainment, Nigeria, Creators" />
      <label htmlFor="content">Article content (HTML supported)</label>
      <textarea id="content" value={content} onChange={e => setContent(e.target.value)} placeholder="Write or paste your complete article here…" />
      <label><input type="checkbox" checked={draft} onChange={e => setDraft(e.target.checked)} style={{width: "auto", marginRight: 9}} /> Save as draft instead of publishing</label>
      <div className="actions"><button className="primary" disabled={!connected || busy || !title.trim() || !content.trim()} onClick={publish}>{busy ? "Working…" : draft ? "Save draft" : "Publish article"}</button></div>
      {message && <div className="message" role="status">{message}</div>}
      <p className="note">Only connect the Google account that has permission to manage the Spotlight Africa Hub Blogger site. Your Google tokens are encrypted and stored in a secure, HttpOnly session cookie. Do not share credentials with anyone.</p>
    </section>
    <footer>Spotlight Africa Hub · Publishing workspace</footer>
  </main>;
}