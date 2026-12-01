import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Archive, BookOpen, Clock3, Feather, KeyRound, LogOut, RefreshCw,
  Save, ShieldCheck, Sparkles, QrCode, LockKeyhole, AlertCircle,
} from "lucide-react";
import { supabase } from "./lib/supabase";
import "./App.css";
import Demo from "./Demo";

type Stage = {
  stage_no: number;
  book_title: string;
  riddle: string;
  hint: string;
  duration_seconds: number;
  hint_after_seconds: number;
};
type Progress = {
  stage_no: number;
  started_at: string;
  deadline_at: string;
  completed_at: string | null;
};
type Dashboard = { stages: Stage[]; progress: Progress[]; qr_tokens: { stage_no: number; created_at: string; first_scanned_at: string | null; revoked_at: string | null }[]; photo_memories?: { id: string; handoff_stage_no: number; book_title: string; created_at: string; photo_url: string }[]; game_state: { overall_started_at: string | null; overall_deadline_at: string | null; updated_at: string } };

const endpoint = (name: string) => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`;

function App() {
  if (window.location.pathname === "/demo") return <Demo />;
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(false);
  const [qrImage, setQrImage] = useState("");
  const [countdown, setCountdown] = useState(Date.now());

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setCountdown(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const callMaster = async (name: string, body: object = {}) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Your session expired. Please sign in again.");
    const response = await fetch(endpoint(name), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Request failed");
    return result;
  };

  const loadDashboard = async () => {
    setBusy(true); setError("");
    try {
      const data = await callMaster("master-dashboard");
      setDashboard(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load control room"); }
    finally { setBusy(false); }
  };

  useEffect(() => { if (session) void loadDashboard(); else setDashboard(null); }, [session]);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault(); setLoginBusy(true); setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setLoginBusy(false);
  };

  const saveStage = async (stage: Stage) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await callMaster("master-save-stage", { stage_no: stage.stage_no, book_title: stage.book_title, riddle: stage.riddle, hint: stage.hint });
      setNotice(`Chapter ${stage.stage_no} saved successfully.`);
      await loadDashboard();
    } catch (e) { setError(e instanceof Error ? e.message : "Save failed"); }
    finally { setBusy(false); }
  };

  const resetTestRun = async () => {
    if (!window.confirm("Reset this test run? All active QR codes will be invalidated and chapter timers/progress will restart. Saved photos in Master Memories will be kept.")) return;
    setBusy(true); setError(""); setNotice(""); setQrImage("");
    try {
      const result = await callMaster("master-reset-test");
      setNotice(result.message || "Test run reset. Generate a fresh initial QR to begin again.");
      await loadDashboard();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset the test run.");
    } finally {
      setBusy(false);
    }
  };

  const generateInitialQr = async () => {
    setBusy(true); setError(""); setNotice(""); setQrImage("");
    try {
      const result = await callMaster("master-generate-qr");
      const url = `${window.location.origin}/?token=${encodeURIComponent(result.token)}`;
     
      setQrImage(await QRCode.toDataURL(url, { width: 420, margin: 2, color: { dark: "#38251d", light: "#f5e8c9" } }));
      setNotice(result.message || "Fresh initial QR generated. The hunt has restarted; the stage timer starts on its first scan.");
      await loadDashboard();
    } catch (e) { setError(e instanceof Error ? e.message : "QR generation failed"); }
    finally { setBusy(false); }
  };

  const remaining = (deadline: string) => {
    const ms = Math.max(0, new Date(deadline).getTime() - countdown);
    const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000);
    return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
  };

  const progressByStage = useMemo(() => new Map((dashboard?.progress || []).map(p => [p.stage_no, p])), [dashboard]);

  // Public QR entry: the token is processed by the scan endpoint; no account is required.
  const token = new URLSearchParams(window.location.search).get("token");
  if (token && !session) return <PublicScan token={token} />;
  if (window.location.pathname === "/helper") return <HelperPortal />;
  if (window.location.pathname === "/" && !token) return <PublicHome />;

  return (
    <main className="archive-shell">
      <div className="grain" />
      <header className="masthead">
        <div className="brand-mark"><Archive size={20}/><span>THE PRIVATE ARCHIVE</span></div>
        <span className="edition">TWISTED SERIES · 2026</span>
      </header>

      {!session ? (
        <section className="login-wrap">
          <div className="wax-seal"><KeyRound size={25}/></div>
          <p className="eyebrow">THE KEEPER'S CHAMBER</p>
          <h1>Master <em>Control Room</em></h1>
          <p className="muted">A private entrance reserved for the keeper of this story.</p>
          <form className="login-card" onSubmit={signIn}>
            <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/></label>
            <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/></label>
            <button className="primary" disabled={loginBusy}>{loginBusy ? "Opening the archive…" : "Enter the archive"} <KeyRound size={16}/></button>
          </form>
          <p className="small-note"><LockKeyhole size={13}/> Authorized Master account only</p>
          {error && <p className="alert"><AlertCircle size={16}/>{error}</p>}
        </section>
      ) : (
        <section className="control-room">
          <div className="control-heading">
            <div><p className="eyebrow">THE KEEPER'S CHAMBER</p><h1>Master <em>Control Room</em></h1><p className="muted">Prepare every chapter before the first scan.</p></div>
            <button className="ghost" onClick={()=>supabase.auth.signOut()}><LogOut size={16}/> Sign out</button>
          </div>
          <div className="toolbar">
            <div className="toolbar-title"><ShieldCheck size={18}/> ARCHIVE STATUS <span className="status-dot"/> <b>{dashboard?.progress?.length ? "Hunt in progress" : "Hunt not started"}</b></div>
            <button className="ghost" onClick={resetTestRun} disabled={busy}><RefreshCw size={15}/> {busy ? "Resetting…" : "Reset test & refresh"}</button>
          </div>
          {error && <p className="alert"><AlertCircle size={16}/>{error}</p>}
          {notice && <p className="success"><Sparkles size={16}/>{notice}</p>}

          {dashboard?.game_state?.overall_deadline_at && <div className="timer-line"><Clock3 size={16}/> Overall 24-hour deadline · {remaining(dashboard.game_state.overall_deadline_at)}</div>}
          <section className="qr-panel" style={{display:"block",marginTop:24}}>
            <p className="eyebrow">THE KEEPER'S MEMORY ALBUM</p><h2>Book handover photographs</h2>
            <p className="muted">Private memories captured after each helper phrase is accepted.</p>
            {!dashboard?.photo_memories?.length ? <p className="small-note">No handover photographs have been saved yet.</p> :
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:16}}>
                {dashboard.photo_memories.map(memory=><article key={memory.id} className="stage-card">
                  <img src={memory.photo_url} alt={memory.book_title+" handover memory"} style={{width:"100%",aspectRatio:"4/3",objectFit:"cover"}}/>
                  <strong>{memory.book_title} · Handover {memory.handoff_stage_no-1}</strong>
                  <small>{new Date(memory.created_at).toLocaleString()}</small>
                </article>)}
              </div>}
          </section>
          <div className="stage-grid">
            {(dashboard?.stages || []).map(stage => {
              const progress = progressByStage.get(stage.stage_no);
              return <StageEditor key={stage.stage_no} stage={stage} progress={progress} remaining={progress ? remaining(progress.deadline_at) : null} onSave={saveStage} busy={busy}/>;
            })}
          </div>

          <section className="qr-panel">
            <div className="panel-icon"><QrCode size={22}/></div>
            <div className="qr-copy"><p className="eyebrow">THE FIRST SEAL</p><h2>Initial chapter QR</h2><p>Generate the first QR when all chapter text is ready. Its three-hour timer begins on the first successful scan, not when this QR is created.</p>
              <button className="primary" onClick={generateInitialQr} disabled={busy}><QrCode size={16}/> {busy ? "Working…" : "Generate QR & Restart"}</button>
            </div>
            {qrImage && <div className="qr-output"><img src={qrImage} alt="Initial treasure hunt QR code"/><a href={qrImage} download="private-archive-initial-qr.png">Save QR image</a></div>}
          </section>
          <div className="footer-note"><Feather size={15}/> Keep the riddles secret. The story begins when you are ready.</div>
        </section>
      )}
      <footer className="page-footer">TWISTED SERIES · THREE RIDDLES · FOUR BOOKS</footer>
    </main>
  );
}

function StageEditor({stage, progress, remaining, onSave, busy}: {
  stage: Stage; progress?: Progress; remaining: string | null; 
  onSave: (stage: Stage)=>void; busy: boolean;
}) {
  const [draft,setDraft] = useState(stage);
  useEffect(()=>setDraft(stage),[stage]);
  return <article className="stage-card">
    <div className="stage-top"><span className="stage-number">CHAPTER {stage.stage_no}</span><span className="book-label"><BookOpen size={14}/>{stage.book_title}</span></div>
    <h2>{stage.book_title}</h2>
    <div className="timer-line"><Clock3 size={16}/><span>{progress ? (progress.completed_at ? "Chapter completed" : `Time remaining · ${remaining}`) : "3 hours · begins on first QR scan"}</span></div>
    <label>Book title<input value={draft.book_title} onChange={e=>setDraft({...draft,book_title:e.target.value})}/></label>
    <label>Riddle<textarea rows={5} placeholder="Write the riddle for this chapter…" value={draft.riddle} onChange={e=>setDraft({...draft,riddle:e.target.value})}/></label>
    <label>Hint <small>Unlocks automatically after 90 minutes</small><textarea rows={3} placeholder="Add your hint when ready…" value={draft.hint} onChange={e=>setDraft({...draft,hint:e.target.value})}/></label>
    <div className="stage-meta"><span><Clock3 size={13}/> 03:00:00 timer</span><span><KeyRound size={13}/>{stage.stage_no===3 ? "No helper code" : "Helper code configured"}</span></div>
    <button className="save-button" disabled={busy} onClick={()=>onSave(draft)}><Save size={15}/> Save chapter</button>
  </article>;
}


function HelperPortal() {
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [verified,setVerified]=useState(false);
  const [handoff,setHandoff]=useState<any>(null);
  const [nextQr,setNextQr]=useState("");
  const [nextStage,setNextStage]=useState<number|null>(null);
  const [checking,setChecking]=useState(false);
  const refresh=async()=>{
    try{const r=await fetch(endpoint("handoff-status"),{method:"POST",headers:{"Content-Type":"application/json","apikey":import.meta.env.VITE_SUPABASE_ANON_KEY},body:"{}"});const d=await r.json();if(r.ok){setHandoff((previous:any)=>{if(previous?.stage_no&&d.stage_no&&d.stage_no!==previous.stage_no){setVerified(false);setNextQr("");setNextStage(null);}return d;});}}catch{}
  };
  useEffect(()=>{void refresh();const timer=window.setInterval(()=>void refresh(),3000);return()=>window.clearInterval(timer);},[]);
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();setBusy(true);setError("");
    try{
      const response=await fetch(endpoint("verify-code"),{method:"POST",headers:{"Content-Type":"application/json","apikey":import.meta.env.VITE_SUPABASE_ANON_KEY},body:JSON.stringify({code})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"The phrase could not be checked.");
      if(data.status==="incorrect_code")throw new Error("That secret phrase is not correct. Please try again.");
      if(data.status==="no_active_stage")throw new Error("No chapter is currently waiting for a helper phrase. Ask the participant to scan the chapter QR first.");
      if(data.status!=="success"&&data.status!=="already_verified")throw new Error(data.status==="expired"?"The chapter timer has expired.":"Unable to verify this phrase.");
      setCode("");setVerified(true);await refresh();
    }catch(e){setError(e instanceof Error?e.message:"Unable to verify phrase.");}
    finally{setBusy(false);}
  };
  const showNextQr=async()=>{
    setChecking(true);setError("");
    try{
      const r=await fetch(endpoint("next-stage-qr"),{method:"POST",headers:{"Content-Type":"application/json","apikey":import.meta.env.VITE_SUPABASE_ANON_KEY},body:"{}"});
      const d=await r.json();if(!r.ok)throw new Error(d.error|| (d.status==="photo_not_saved"?"The participant must upload the photo first.":"Could not generate next QR."));
      if(d.status!=="success")throw new Error(d.status==="photo_not_saved"?"The participant must upload the photo first.":"Next QR is not ready.");
      const url=window.location.origin+"/?token="+encodeURIComponent(d.token);
      setNextStage(d.next_stage);setNextQr(await QRCode.toDataURL(url,{width:420,margin:2,color:{dark:"#38251d",light:"#f5e8c9"}}));
    }catch(e){setError(e instanceof Error?e.message:"Could not generate next QR.");}
    finally{setChecking(false);}
  };
  return <main className="public-page"><div className="public-book"><KeyRound size={28}/><p className="eyebrow">THE PRIVATE ARCHIVE · HELPER'S DESK</p>
    {!verified&&!handoff?.helper_verified?<><h1>Verify the <em>secret phrase</em></h1><p>Enter the phrase the participant tells you. Keep this page open; after the participant uploads the photo, you will reveal the next QR here.</p>
      <form className="helper-form" onSubmit={submit}><input value={code} onChange={e=>setCode(e.target.value)} placeholder="Enter the secret phrase" autoComplete="off" required/><button className="primary" disabled={busy}>{busy?"Checking…":"Verify secret phrase"} <KeyRound size={15}/></button></form></>:null}
    {(verified||handoff?.helper_verified)&&!nextQr?<><h1>Congratulations!</h1><p className="success">Secret phrase accepted.</p>
      {handoff?.photo_saved?<><h2>Photo uploaded successfully!</h2><p>The participant's photo is saved in the Master's Memories. Tap Next to reveal the next chapter QR on this phone.</p><button className="primary" onClick={showNextQr} disabled={checking}>{checking?"Preparing QR…":"Next"} <QrCode size={16}/></button></>:<p>Waiting for the participant to take and upload the handover photo. This page will update automatically. Once it is saved, the Next button will appear.</p>}
    </>:null}
    {nextQr?<div className="helper-result"><p className="success">Photo uploaded successfully and saved in Master's Memories.</p><p className="eyebrow">CHAPTER {nextStage} · NEXT QR</p><img src={nextQr} alt={"Chapter "+nextStage+" QR code"} style={{width:"min(100%,320px)"}}/><p>Show this QR to the participant to scan.</p></div>:null}
    {error&&<p className="alert">{error}</p>}
  </div></main>;
}
function ParticipantHandover({token,stageNo,photoSaved}:{token:string;stageNo:number;photoSaved:boolean}) {
 const [photo,setPhoto]=useState("");const [consent,setConsent]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [saved,setSaved]=useState(photoSaved);
 useEffect(()=>{if(photoSaved)setSaved(true);},[photoSaved]);
 const choose=(file?:File)=>{setError("");if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)){setError("Please take or choose a JPEG, PNG or WebP photo.");return;}if(file.size>10*1024*1024){setError("Please choose a photo smaller than 10 MB.");return;}const reader=new FileReader();reader.onload=()=>setPhoto(String(reader.result||""));reader.onerror=()=>setError("Could not read the photo.");reader.readAsDataURL(file);};
 const save=async()=>{if(!photo||!consent)return;setBusy(true);setError("");try{const r=await fetch(endpoint("save-handoff-photo"),{method:"POST",headers:{"Content-Type":"application/json","apikey":import.meta.env.VITE_SUPABASE_ANON_KEY},body:JSON.stringify({token,photo})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not save your photo.");if(d.status!=="saved")throw new Error("Photo was not saved. Please try again.");setSaved(true);}catch(e){setError(e instanceof Error?e.message:"Could not save your photo.");}finally{setBusy(false);}};
 return <section className="qr-panel" style={{display:"block",marginTop:22}}>
  <p className="eyebrow">CHAPTER {stageNo} · HANDOVER</p>
  <h2>Congratulations! You found {stageNo===1?"Twisted Games":"Twisted Lies"}!</h2>
  {saved?<><p className="success">Your photo has been uploaded successfully and saved in the Master's Memories.</p><p>Please tell the helper to tap <strong>Next</strong> on their phone. The next QR will appear on the helper's phone.</p></>:<><p>Take a photo with the person who gave you this book. Keep the book visible in the picture. The photo will be saved automatically in the Master's Memories.</p>
   <label className="helper-form" style={{display:"grid",gap:12}}><strong>Open camera and take your photo</strong><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e=>choose(e.target.files?.[0])}/></label>
   {photo&&<img src={photo} alt="Photo preview" style={{width:"100%",maxHeight:360,objectFit:"contain",marginTop:12}}/>}
   <label style={{display:"flex",gap:10,alignItems:"flex-start",textAlign:"left",margin:"16px 0"}}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Everyone in this photo agrees to save it in the Master's private Memories.</span></label>
   <button className="primary" onClick={save} disabled={busy||!photo||!consent}>{busy?"Uploading photo…":"Upload photo"} <BookOpen size={15}/></button>
  </>}
  {error&&<p className="alert">{error}</p>}
 </section>;
}
function PublicScan({token}: {token:string}) {
  const [result,setResult]=useState<any>(null);
  const [error,setError]=useState("");
  const [finishing,setFinishing]=useState(false);
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const clock=window.setInterval(()=>setNow(Date.now()),1000);return ()=>window.clearInterval(clock);},[]);
  useEffect(()=>{
    let alive=true;
    const load=()=>fetch(endpoint("scan-qr"),{method:"POST",headers:{"Content-Type":"application/json","apikey":import.meta.env.VITE_SUPABASE_ANON_KEY},body:JSON.stringify({token})})
      .then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"This QR could not be opened.");return d;})
      .then(d=>{if(alive){setResult(d);setError("");}})
      .catch(e=>{if(alive)setError(e instanceof Error?e.message:"Unable to open this QR.");});
    void load();const timer=window.setInterval(()=>{if(alive)void load();},15000);
    return ()=>{alive=false;window.clearInterval(timer);};
  },[token]);
  const completeFinal=async()=>{
    setFinishing(true);setError("");
    try{
      const response=await fetch(endpoint("complete-final-stage"),{method:"POST",headers:{"Content-Type":"application/json","apikey":import.meta.env.VITE_SUPABASE_ANON_KEY},body:JSON.stringify({token})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not complete the final chapter.");
      if(data.status==="completed")setResult((previous:any)=>({...previous,status:"completed",completed_at:data.completed_at}));
      else if(data.status==="expired")setResult((previous:any)=>({...previous,status:"expired",scope:data.scope}));
      else throw new Error(data.status==="invalid_qr"?"This is not the final chapter QR.":"The final chapter has not started yet.");
    }catch(e){setError(e instanceof Error?e.message:"Unable to complete the final chapter.");}
    finally{setFinishing(false);}
  };
  const timeLeft=(deadline?:string)=>{
    if(!deadline)return null;const ms=Math.max(0,new Date(deadline).getTime()-now);
    const h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),sec=Math.floor(ms%60000/1000);
    return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
  };
  return <main className="public-page"><div className="public-book"><BookOpen size={28}/><p className="eyebrow">TWISTED SERIES · THE PRIVATE ARCHIVE</p>
    {!result&&!error?<><h1>Opening the <em>next page…</em></h1><div className="loader"/></>:null}
    {error?<><h1>The seal remains <em>closed.</em></h1><p>{error}</p></>:null}
    {result?.status==="invalid_qr"?<><h1>This page is <em>sealed.</em></h1><p>This QR is invalid, already used, or was revoked during a test reset. Return to the Master Control Room, generate a fresh initial QR, and scan that new code.</p><a className="primary" href="/" style={{display:"inline-flex",justifyContent:"center",textDecoration:"none"}}>Return to the archive</a></>:null}
    {result&&result.status!=="invalid_qr"?(
      result.stage_no===3&&result.status==="completed"?(
        <div className="final-announcement">
          <Sparkles size={30}/>
          <p className="eyebrow">A SURPRISE MADE WITH LOVE</p>
          <h1>Congratulations, <em>My Love!</em></h1>
          <p>You found every clue, uncovered every secret, and collected all the surprises I planned just for you.</p>
          <p>Every little step of this journey was created with love, especially for our 20th anniversary. I hope these surprises remind you how special you are to me.</p>
          <p>And this is not the end of our story. I hope our love, our laughter, our adventures, and our beautiful memories continue until our very last breath.</p>
          <h2>Happy 20th Anniversary, my love.</h2>
          <p className="forever-line">Here's to forever. ❤️</p>
        </div>
      ):(
        <>
          <p className="eyebrow">CHAPTER {result.stage_no}</p><h1>{result.book_title}</h1>
          {result.status==="expired"?<p className="alert">{result.scope==="overall"?"The 24-hour treasure hunt has ended.":"This chapter's three-hour time limit has passed."} Return to the keeper of the archive.</p>:null}
          {result.riddle&&result.status!=="completed"?<div className="riddle-text">{result.riddle}</div>:null}
          {!result.riddle&&result.status!=="completed"?<p>The riddle has not yet been written. The keeper is preparing this chapter.</p>:null}
          {result.secret_phrase&&result.stage_no<3&&result.status!=="completed"?<div className="hint-box"><KeyRound size={17}/><span><strong>Your secret phrase to tell the helper:</strong><br/>{result.secret_phrase}</span></div>:null}
          {result.helper_verified&&result.stage_no<3?<ParticipantHandover token={token} stageNo={result.stage_no} photoSaved={!!result.photo_saved}/>:null}
          {result.hint?<div className="hint-box"><Feather size={17}/><span>{result.hint}</span></div>:<p className="muted">A hint will be revealed after 90 minutes.</p>}
          {result.deadline_at?<div className="timer-line"><Clock3 size={16}/> Chapter time remaining: {timeLeft(result.deadline_at)}</div>:null}
          {result.overall_deadline_at?<div className="timer-line"><Clock3 size={16}/> Overall hunt time remaining: {timeLeft(result.overall_deadline_at)}</div>:null}
          {result.stage_no===3&&result.status==="active"?<button className="primary" onClick={completeFinal} disabled={finishing||timeLeft(result.deadline_at)==="00:00:00"||timeLeft(result.overall_deadline_at)==="00:00:00"}>{finishing?"Sealing the final chapter…":"I found Twisted Hate"} <Sparkles size={16}/></button>:null}
        </>
      )
    ):null}
  </div></main>;
}

export default App;


function PublicHome() {
  return (
    <main className="archive-shell">
      <div className="grain" />
      <header className="masthead">
        <div className="brand-mark"><Archive size={20}/><span>THE PRIVATE ARCHIVE</span></div>
        <span className="edition">TWISTED SERIES · 2026</span>
      </header>
      <section className="login-wrap" style={{maxWidth:720}}>
        <div className="wax-seal"><BookOpen size={25}/></div>
        <p className="eyebrow">THREE CHAPTERS · ONE LOVE STORY</p>
        <h1>Twisted <em>Series</em></h1>
        <p className="muted">Every story leaves a clue. Every clue brings you closer to a secret kept just for you.</p>
        <div className="login-card" style={{textAlign:"center",lineHeight:1.8}}>
          <p>To begin, scan the first QR code given to you by the keeper of this story. Follow each riddle, discover the next chapter, and let the story lead you to the final surprise.</p>
          <p className="small-note"><BookOpen size={14}/> Three riddles · Two secret phrases · One final surprise</p>
          <a className="primary" href="/demo" style={{display:"inline-flex",justifyContent:"center",textDecoration:"none",marginTop:12}}>Explore the demo <QrCode size={16}/></a>
        </div>
        <p style={{marginTop:24}}><a className="ghost" href="/admin" style={{textDecoration:"none"}}><LockKeyhole size={15}/> Master Control Room</a></p>
      </section>
      <footer className="page-footer">TWISTED SERIES · THE STORY BEGINS WITH A SCAN</footer>
    </main>
  );
}
