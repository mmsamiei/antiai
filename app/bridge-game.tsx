"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { sessionRequest } from "@/lib/client-session";
import type { BridgeNode } from "@/lib/bridge-core";
import { useBackHandler } from "./back-navigation";
import { playerName, type Player } from "./players";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
type BridgeState = { id: string; mode: "PRACTICE" | "RACE"; status: "WAITING" | "SELECTING" | "ACTIVE" | "ENDED"; version: number; threshold: number; serverNow: string; selectionDeadline: string | null; deadline: string | null; winnerUserId: string | null; endReason: string | null; me: Player; opponent: Player | null; ownWord: string | null; opponentWord: string | null; opponentSelected: boolean; selectionNotice: string | null; chain: BridgeNode[]; opponentChain: BridgeNode[]; invite: { id: string } | null };
async function request(path: string, body?: unknown) {
  const response = await fetch(base + path, sessionRequest(body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const data = await response.json(); if (!response.ok) throw new Error(data.error || "ارتباط برقرار نشد"); return data;
}
const fa = (value: number) => value.toLocaleString("fa-IR", { maximumFractionDigits: 2 });
export default function BridgeGame({ id, onExit, setError, registerLeave }: { id: string | null; onExit: () => void; setError: (error: string) => void; registerLeave: (handler: null | (() => Promise<void>)) => void }) {
  const [game, setGame] = useState<BridgeState | null>(null), [word, setWord] = useState(""), [busy, setBusy] = useState(false), [now, setNow] = useState(Date.now());
  const gameRef = useRef<BridgeState | null>(null), initial = useRef(false), actionBusy = useRef(false), sequence = useRef(0), lastApplied = useRef(0);
  const accept = useCallback((data: BridgeState, seq: number) => { if (seq < lastApplied.current) return; lastApplied.current = seq; gameRef.current = data; setGame(data); }, []);
  const refresh = useCallback(async (gameId: string) => { const seq = ++sequence.current; accept(await request(`/api/bridge?id=${encodeURIComponent(gameId)}`), seq); }, [accept]);
  const act = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    if (actionBusy.current) return;
    actionBusy.current = true; setBusy(true);
    try { const seq = ++sequence.current; const data = await request("/api/bridge", { action, ...(gameRef.current ? { id: gameRef.current.id } : {}), ...extra }); accept(data, seq); return data as BridgeState; }
    finally { actionBusy.current = false; setBusy(false); }
  }, [accept]);
  useEffect(() => {
    if (initial.current) return; initial.current = true;
    void (id ? refresh(id) : act("practice")).catch(e => setError(e instanceof Error ? e.message : "بازی آماده نشد"));
  }, [id, act, refresh, setError]);
  useEffect(() => {
    if (!game?.id || game.status === "ENDED") return;
    const tick = () => { if (document.visibilityState === "visible") void refresh(game.id).catch(() => undefined); };
    const timer = window.setInterval(tick, 1000); document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [game?.id, game?.status, refresh]);
  useEffect(() => {
    if (!game || game.mode !== "RACE" || game.status === "ENDED") return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (game.status === "WAITING" && game.invite) void request("/api/duel-invites", { action: "ready", id: game.invite.id }).catch(() => undefined);
      else if (game.status !== "WAITING") void request("/api/bridge", { action: "heartbeat", id: game.id }).catch(() => undefined);
    };
    tick(); const timer = window.setInterval(tick, 5000); return () => window.clearInterval(timer);
  }, [game?.id, game?.mode, game?.status, game?.invite?.id]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 250); return () => window.clearInterval(timer); }, []);
  const leave = useCallback(async (confirm = true) => {
    const current = gameRef.current;
    if (confirm && current?.mode === "RACE" && current.status === "ACTIVE" && !window.confirm("با خروج، مسابقه را واگذار می‌کنی. خارج می‌شوی؟")) return;
    try { if (current && current.status !== "ENDED") await act("leave"); onExit(); }
    catch (error) { setError(error instanceof Error ? error.message : "خروج انجام نشد"); }
  }, [act, onExit, setError]);
  useBackHandler(() => leave());
  useEffect(() => { registerLeave(() => leave(false)); return () => registerLeave(null); }, [registerLeave, leave]);
  const submit = async () => {
    if (!game || !word.trim()) return;
    try { await act(game.status === "SELECTING" ? "choose" : "step", { word, ...(game.status === "ACTIVE" ? { version: game.version } : {}) }); setWord(""); }
    catch (error) { setError(error instanceof Error ? error.message : "ثبت واژه انجام نشد"); void refresh(game.id).catch(() => undefined); }
  };
  const undo = async () => { if (!game) return; try { await act("undo", { version: game.version }); } catch (e) { setError(e instanceof Error ? e.message : "برگشت انجام نشد"); } };
  const newPractice = async () => { try { await act("practice"); setWord(""); } catch (e) { setError(e instanceof Error ? e.message : "تمرین آماده نشد"); } };
  const rematch = async () => { try { await act("rematch"); setError("دعوت بازی دوباره فرستاده شد."); } catch (e) { setError(e instanceof Error ? e.message : "ارسال دعوت انجام نشد"); } };
  const timerTarget = game?.status === "SELECTING" ? game.selectionDeadline : game?.status === "ACTIVE" ? game.deadline : null;
  // Use the response time as an offset anchor, not as a fixed countdown value.
  const clockOffset = useRef(0);
  useEffect(() => { if (game) clockOffset.current = Date.parse(game.serverNow) - Date.now(); }, [game?.serverNow]);
  const seconds = timerTarget ? Math.max(0, Math.ceil((Date.parse(timerTarget) - now - clockOffset.current) / 1000)) : null;
  return <section className="duel-screen bridge-screen">
    <details className="bridge-help"><summary>راهنمای بازی</summary><p>هر بار کلمه‌ای مرتبط با آخرین کلمه وارد کن تا به مقصد برسی. می‌توانی آخرین گام را حذف کنی. نزدیکی، شباهت معنایی به مقصد است و تعداد گام‌های باقی‌مانده را نشان نمی‌دهد.</p></details>
    <div className="play-heading"><button className="icon-button" aria-label="بازگشت" onClick={() => void leave()}>→</button><div><small>{game?.mode === "PRACTICE" ? "تمرین" : "رقابت دو نفره"}</small><h1>🌉 پل‌جو</h1></div>{seconds !== null && <strong role="timer">{fa(seconds)} ثانیه</strong>}</div>
    {!game ? <div className="empty-state">در حال آماده‌سازی پل‌جو…</div> : <>
      {game.status === "WAITING" && <p>منتظر آماده‌شدن هر دو بازیکن…</p>}
      {game.status === "SELECTING" && <div><p>کلمهٔ آغاز زنجیره‌ات را انتخاب کن. مقصد تو کلمهٔ انتخابی حریف است.</p>{game.selectionNotice && <p role="status">{game.selectionNotice}</p>}{game.ownWord ? <p>انتخاب تو: <b>{game.ownWord}</b>؛ منتظر حریف…</p> : <div className="search-row"><input value={word} maxLength={64} onChange={e => setWord(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void submit(); }} aria-label="کلمهٔ آغاز" placeholder="کلمهٔ تو"/><button className="primary" disabled={busy || !word.trim()} onClick={() => void submit()}>تأیید</button></div>}<p>{game.opponentSelected ? "حریف انتخاب کرده است." : "حریف هنوز انتخاب نکرده است."}</p></div>}
      {(game.status === "ACTIVE" || game.status === "ENDED") && game.chain.length > 0 && <>
        <div className="bridge-route" aria-label="مسیر بازی"><div><small>مبدأ</small><strong>{game.chain[0].word}</strong></div><span aria-hidden="true">←</span><div><small>مقصد</small><strong>{game.opponentWord}</strong></div></div>
        <p className="bridge-caption">با کلمه‌های مرتبط از مبدأ به مقصد برس.</p>
        {[{ title: game.mode === "RACE" ? `مسیر ${playerName(game.me)}` : "مسیر تو", chain: game.chain, target: game.opponentWord }, ...(game.mode === "RACE" ? [{ title: `مسیر ${game.opponent ? playerName(game.opponent) : "حریف"}`, chain: game.opponentChain, target: game.ownWord }] : [])].map(({ title, chain, target }) => {
          const last = chain.at(-1);
          const reached = Boolean(last && target && last.word === target);
          return <div key={title} className="bridge-chain"><div className="bridge-chain-heading"><h2>{title}</h2><small>{fa(Math.max(0, chain.length - 1))} گام</small></div>
            <ol className="bridge-path">{chain.map((node, index) => {
              const current = index === chain.length - 1;
              return <li key={index} className={`bridge-path-step ${current ? "is-current" : ""} ${current && reached ? "is-reached" : ""}`}><span className="bridge-path-dot" aria-hidden="true"/><div className="bridge-path-content"><div className="bridge-path-word"><b>{node.word}</b><small>{current && reached ? "🏁 رسیدی" : current ? "اینجایی" : index === 0 ? "مبدأ" : ""}</small></div>{current && <div className="bridge-proximity"><span>نزدیکی به مقصد: <b>{fa(node.targetScore)}</b> از ۱۰۰</span><div className="bridge-proximity-track" role="progressbar" aria-label="نزدیکی معنایی به مقصد" aria-valuemin={0} aria-valuemax={100} aria-valuenow={node.targetScore}><span style={{ width: `${Math.max(0, Math.min(100, node.targetScore))}%` }}/></div></div>}</div></li>;
            })}{!reached && <li className="bridge-path-destination"><span className="bridge-path-dot" aria-hidden="true"/><div><small>🏁 مقصد</small><b>{target || "—"}</b></div></li>}</ol>
          </div>;
        })}
        {game.status === "ACTIVE" && <><div className="search-row"><input value={word} maxLength={64} onChange={e => setWord(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void submit(); }} aria-label="کلمهٔ بعدی" placeholder="کلمهٔ بعدی"/><button className="primary" disabled={busy || !word.trim()} onClick={() => void submit()}>{busy ? "در حال ثبت…" : "ثبت"}</button></div><button className="secondary" disabled={busy || game.chain.length <= 1} onClick={() => void undo()}>حذف آخرین کلمه</button></>}
      </>}
      {game.status === "ENDED" && <div className="empty-state"><b>{game.endReason === "FOUND" ? game.winnerUserId === game.me?.id ? "به مقصد رسیدی!" : "حریف به مقصد رسید" : game.endReason === "SELECTION_TIMEOUT" ? "انتخاب کلمه به‌موقع کامل نشد" : game.winnerUserId === null ? "مسابقه مساوی شد" : game.winnerUserId === game.me?.id ? "برنده شدی" : "حریف برنده شد"}</b></div>}
      {game.mode === "PRACTICE" && <button className="secondary" disabled={busy} onClick={() => void newPractice()}>تمرین تازه</button>}
      {game.mode === "RACE" && game.status === "ENDED" && <button className="secondary" disabled={busy} onClick={() => void rematch()}>دعوت به بازی دوباره</button>}
    </>}
  </section>;
}
