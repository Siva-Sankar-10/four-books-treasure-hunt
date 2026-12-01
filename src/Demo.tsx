import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import QRCode from "qrcode";
import { ArrowLeft, BookOpen, QrCode, RotateCcw } from "lucide-react";

const KEY = "twisted-series-demo-v1";
const books = [
  { title: "Twisted Games", riddle: "Where rules are written but hearts may disobey, your next story waits behind a royal game.", hint: "Think of the story built around a royal game." },
  { title: "Twisted Lies", riddle: "The final page is wrapped in truth and deception. Find the story where nothing is quite what it seems.", hint: "Look for the story where truth and deception are tangled." },
  { title: "Twisted Hate", riddle: "A beginning disguised as an ending. Find the book whose title carries the word that hides the opposite of affection.", hint: "Look for the book with the word 'Hate' in its title." },
];
const codes = ["Always Late and Silent", "Let's Dance Together"];
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const write = (v: any) => localStorage.setItem(KEY, JSON.stringify(v));
const qrUrl = (stage: number) => `${location.origin}/demo?stage=${stage}`;

export default function Demo() {
  const params = new URLSearchParams(location.search);
  const stageNo = Number(params.get("stage") || 0);
  const isScan = stageNo >= 1 && stageNo <= 3;
  const [state, setState] = useState<any>(() => read());
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const startStage = (n: number) => {
    const s = read();
    if (!s.started?.[n]) s.started = { ...(s.started || {}), [n]: Date.now() };
    write(s); setState(s);
  };
  useEffect(() => { if (isScan) startStage(stageNo); }, [stageNo]);

  const makeQr = async (n: number) => {
    setQr(await QRCode.toDataURL(qrUrl(n), { width: 320, margin: 2 }));
  };
  const reset = () => {
    localStorage.removeItem(KEY); setState({}); setQr(""); setMessage("Demo reset. Your real hunt is untouched.");
  };
  const elapsed = (n: number) => now - Number(state.started?.[n] || Date.now());
  const left = (n: number) => Math.max(0, 15 * 60 * 1000 - elapsed(n));
  const fmt = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2,"0")}:${String(Math.floor(ms % 60000 / 1000)).padStart(2,"0")}`;
  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    const expected = codes[stageNo - 1];
    if (code.trim().toLowerCase() !== expected?.toLowerCase()) { setMessage("That demo secret phrase is incorrect. Try again."); return; }
    const next = stageNo + 1;
    const s = read(); s.unlocked = Math.max(Number(s.unlocked || 1), next); write(s); setState(s);
    await makeQr(next); setCode(""); setMessage(`Correct! Demo QR for Chapter ${next} is ready.`);
  };

  if (isScan && Number(state.unlocked || 1) < stageNo) {
    return <main style={styles.page}><article style={styles.paper}>
      <p style={styles.eyebrow}>TWISTED SERIES · DEMO ACCESS</p>
      <h1 style={styles.h1}>This chapter is still sealed.</h1>
      <p style={styles.muted}>Complete the previous chapter and enter its helper phrase to unlock this QR.</p>
      <a href="/demo" style={styles.link}><ArrowLeft size={15}/> Return to Demo Control Room</a>
    </article></main>;
  }

  if (isScan) {
    const book = books[stageNo - 1];
    const expired = left(stageNo) <= 0;
    const hintReady = elapsed(stageNo) >= 60 * 1000;
    return <main style={styles.page}><article style={styles.paper}><a href="/demo" style={styles.link}><ArrowLeft size={15}/> Demo Control Room</a><p style={styles.eyebrow}>TWISTED SERIES · DEMO CHAPTER {stageNo}</p><BookOpen size={28}/><h1 style={styles.h1}>{book.title}</h1>
      {expired ? <div style={styles.warning}><p>This demo chapter timer has expired. Restart the demo to try the sequence again.</p><button style={styles.button} onClick={()=>{reset(); window.location.assign("/demo");}}>Reset and restart demo</button></div> : <><p style={styles.riddle}>{book.riddle}</p><p style={styles.muted}>Chapter time remaining: <strong>{fmt(left(stageNo))}</strong></p>{hintReady ? <aside style={styles.hint}>Hint unlocked: {book.hint}</aside> : <p style={styles.muted}>Demo hint unlocks after 1 minute · {fmt(Math.max(0,60000-elapsed(stageNo)))} remaining</p>}
      {stageNo < 3 ? <form onSubmit={submitCode} style={styles.form}><label>Enter helper's secret phrase<input value={code} onChange={e=>setCode(e.target.value)} style={styles.input} placeholder="Enter demo phrase" required/></label><button style={styles.button}>Verify phrase & reveal next QR</button></form> : <button style={styles.button} onClick={()=>{const s=read();s.completed=true;write(s);setState(s);setMessage("Demo completed! The final physical treasure is Twisted Hate.");}}>I found Twisted Hate</button>}</>}
      {qr && stageNo < 3 ? <section style={styles.qr}>
        <p style={styles.eyebrow}>CHAPTER {stageNo + 1} QR UNSEALED</p>
        <img src={qr} alt={`Demo QR for chapter ${stageNo + 1}`} />
        <p><a href={qr} download={`twisted-series-demo-chapter-${stageNo + 1}-qr.png`}>Save Chapter {stageNo + 1} QR</a></p>
        <a href={qrUrl(stageNo + 1)} style={styles.button}>Open Chapter {stageNo + 1} clue</a>
      </section> : null}
      {state.completed && stageNo===3 ? <p style={styles.success}>Demo complete! You reached the final treasure.</p> : null}{message&&<p style={styles.success}>{message}</p>}</article></main>;
  }

  return <main style={styles.page}><article style={styles.paper}><p style={styles.eyebrow}>TWISTED SERIES · SAFE TEST ENVIRONMENT</p><h1 style={styles.h1}>Demo Control Room</h1><p style={styles.muted}>This is a local-only simulation. It does not read or write your real Supabase hunt data.</p>
    <div style={styles.notice}><strong>Fast demo timers</strong><br/>15 minutes per chapter · hint after 1 minute. The demo does not affect the real 24-hour hunt.</div>
    <div style={styles.row}><button style={styles.button} onClick={()=>makeQr(1)}><QrCode size={16}/> Generate demo starting QR</button><button style={styles.secondary} onClick={reset}><RotateCcw size={16}/> Reset demo</button></div>
    {qr&&<section style={styles.qr}><img src={qr} alt="Demo starting QR"/><p><a href={qr} download="twisted-series-demo-qr.png">Save demo QR</a></p><a href={qrUrl(1)}>Open demo chapter 1</a></section>}
    <h2 style={styles.h2}>Test sequence</h2><ol><li>Scan/open the starting QR to read the <strong>Twisted Games</strong> riddle.</li><li>Enter <strong>Always Late and Silent</strong> to reveal the <strong>Twisted Lies</strong> QR.</li><li>Scan/open that QR, read the Twisted Lies riddle, then enter <strong>Let's Dance Together</strong> to reveal the <strong>Twisted Hate</strong> QR.</li><li>Scan/open the final QR, read the Twisted Hate riddle, then press “I found Twisted Hate”.</li><li>Wait one minute on a chapter to test hint unlock; wait fifteen minutes to test expiry.</li></ol>
    <p style={styles.muted}>Progress is stored only in this browser under a separate demo key. Resetting it never resets the real hunt.</p>{message&&<p style={styles.success}>{message}</p>}<a href="/admin" style={styles.link}>Return to Master Control Room</a></article></main>;
}
const styles: Record<string, CSSProperties> = {
 page:{minHeight:"100vh",background:"#eee0bf",padding:"28px 16px",color:"#493024",fontFamily:"Georgia,serif"},
 paper:{maxWidth:760,margin:"0 auto",padding:28,background:"#f8edcf",border:"1px solid #b99a6a",boxShadow:"0 8px 28px #6b482522"},
 eyebrow:{letterSpacing:2,fontSize:12,color:"#876344"},h1:{fontSize:"clamp(34px,6vw,52px)",fontWeight:400,margin:"12px 0 18px"},h2:{fontSize:24,fontWeight:400,borderBottom:"1px solid #c7aa7c",paddingBottom:8},
 muted:{color:"#806d5b",lineHeight:1.6},notice:{padding:16,background:"#ead9b5",border:"1px solid #c5a879",lineHeight:1.7,margin:"18px 0"},
 row:{display:"flex",gap:12,flexWrap:"wrap"},button:{display:"inline-flex",alignItems:"center",gap:8,background:"#713126",color:"#fff4dc",border:0,padding:"13px 18px",cursor:"pointer",fontSize:14},secondary:{display:"inline-flex",alignItems:"center",gap:8,background:"transparent",color:"#713126",border:"1px solid #9c7954",padding:"13px 18px",cursor:"pointer"},
 qr:{textAlign:"center",padding:20,marginTop:18,border:"1px solid #c7aa7c"},form:{display:"grid",gap:12,marginTop:24},input:{display:"block",width:"100%",padding:13,marginTop:8,boxSizing:"border-box",background:"#fff8e8",border:"1px solid #b99a6a",fontSize:16},riddle:{fontSize:22,lineHeight:1.6,whiteSpace:"pre-wrap"},hint:{padding:16,background:"#ead9b5",margin:"18px 0",lineHeight:1.6},warning:{padding:14,background:"#f3d7ca"},success:{padding:14,background:"#e0e9d6",marginTop:16},link:{display:"inline-flex",gap:6,alignItems:"center",color:"#713126",margin:"8px 0"}
};
