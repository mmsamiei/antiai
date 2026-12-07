"use client";
import type { ItemPhoto } from "@/lib/item-photo";
import { ItemImage, AnimalPortrait, AnimalPhotoCreditsLink } from "./item-image";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { geoRaceConfig, type GeoRaceType } from "@/lib/geo-race-config";
import { useGeographySearch } from "@/lib/use-geography-search";
import CountryRace from "./country-race";
import BridgeGame from "./bridge-game";
import CountryChallenge from "./country-challenge";
import { CountryMatchBanner, useCountryMatchmaking, type MatchState } from "./country-matchmaking";
import LetterDuelPractice, { LetterDuelMode } from "./letter-duel-practice";
import { matchGameConfig } from "@/lib/match-game-config";
import LetterDuel from "./letter-duel";
import WordWeaver from "./word-weaver";
import Feedback from "./feedback";
import OnlineAvatar from "./online-avatar";
import Players, { playerName, inviteGameName, type InviteGame } from "./players";
import { useDuelInvitations, InvitationBanner } from "./duel-invitation-manager";
import { avatarImageUrl } from "@/lib/avatar-url";
import { BackHandlersContext, useBackHandler, useBrowserBack } from "./back-navigation";
import { sessionRequest, setClientSessionToken } from "@/lib/client-session";
import CodeLogin from "./code-login";
import { authenticateGame } from "@/lib/code-login-client";
import { TelegramLoginError } from "@/lib/telegram-client";
import { useOnlineUsers } from "@/lib/use-online-users";
import { hiddenPhraseGuesses, mergePhraseGuess, normalizePersian, orderPhraseGuesses } from "@/lib/phrase-hunt-view";

type GameType =
  | "IRAN_CITY"
  | "COUNTRY"
  | "ANIMAL"
  | "PHRASE_HUNT"
  | "ADJECTIVE"
  | "ADJECTIVE_RAIN"
  | "SEMANTRIS"
  | "LETTER_DUEL";
type LeaderboardGameType = GameType | "BRIDGE";
type PublicItem = { id: string; name: string; emoji?: string; photo?: ItemPhoto; detail?: string; provinceName?: string; description?: string };
type Guess = PublicItem & { rank: number; distance?: number; createdAt: string };
type PhraseGuess = { id: string; name: string; score: number; createdAt: string };
type Game = {
  id: string;
  type: GameType;
  status: "ACTIVE" | "WON" | "SURRENDERED";
  guessesCount: number;
  totalItems: number;
  guesses: Guess[];
  phraseGuesses?: PhraseGuess[];
  bestScore?: number;
  challenge?: { id: string; startsAt: string; endsAt: string; timeZone: string; serverNow: string } | null;
  target: PublicItem | null;
  startedAt: string;
  prompt?: {
    id: string;
    name: string;
    emoji: string;
    examples: string[];
    partOfSpeech?: string;
  } | null;
  acceptedCount?: number;
  semantris?: {
    words: string[];
    targetWord: string;
    score: number;
    cleared: number;
    moves: number;
    combo: number;
    gameOver: boolean;
    lastDropAt: string;
    correctHits: number;
    clues: {
      word: string;
      targetWord: string;
      targetRank: number;
      removed: number;
      createdAt: string;
    }[];
  };
};
type LeaderChallenge = { id: string; startsAt: string; endsAt: string; ended: boolean; target?: string | null };
type LeaderRow = {
  rating?: number;
  challengeTotal?: boolean;
  guessCount?: number;
  bestGuess?: string;
  rank: number;
  userId: string;
  displayName: string;
  photoUrl?: string;
  wins: number;
  averageGuesses: number;
  bestGame: number;
  games?: number;
  totalScore?: number;
  bestScore?: number;
  rounds?: number;
  losses?: number;
  draws?: number;
  winRate?: number;
  isMe: boolean;
  challengeSolved?: boolean;
  scoreType?: "animal-distance";
};
type PublicProfile = {
  user: {
    id: string;
    displayName: string;
    username: string | null;
    photoUrl: string | null;
    acceptsGameInvites?: boolean;
    showUsername?: boolean;
    announcementsEnabled?: boolean;
    isMe: boolean;
  };
  stats: {
    geography: Record<"IRAN_CITY" | "COUNTRY" | "ANIMAL", {
      total: number;
      wins: number;
      surrendered: number;
      averageGuesses: number | null;
      bestGame: number | null;
    }>;
    semantris: { games: number; totalScore: number; bestScore: number | null };
    phraseHunt: { games: number; wins: number; surrendered: number; bestScore: number | null };
    letterDuel: {
      rounds: number;
      wins: number;
      losses: number;
      draws: number;
      winRate: number | null;
    };
  };
};
type Screen = "bridge-mode" | "bridge-game" | "feedback" | "duel-mode" | "duel-practice" | "country-race" | "country-mode" | "country-challenge" | "home" | "play" | "duel" | "word-weaver" | "leaderboard" | "players";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
const TELEGRAM_BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "";
function formatAnimalDistance(distance?: number) {
  return distance === undefined ? "—" : distance.toLocaleString("fa-IR", { maximumFractionDigits: 2 });
}

const gameMeta: Record<
  GameType,
  { title: string; icon: string; description: string; hint: string }
> = {
  IRAN_CITY: {
    title: "شهرجو",
    icon: "🇮🇷",
    description: "شهر پنهان ایران را پیدا کن",
    hint: "نام یک شهر ایران را بنویس…",
  },
  ANIMAL: { title: "حیوان‌جو", icon: "🐾", description: "حیوان پنهان را با خویشاوندی جانوران پیدا کن", hint: "نام یک حیوان را جست‌وجو کن…" },
  COUNTRY: {
    title: "کشورجو",
    icon: "🌍",
    description: "کشور پنهان را با فاصلهٔ پایتخت‌ها پیدا کن",
    hint: "نام یک کشور را بنویس…",
  },
  PHRASE_HUNT: {
    title: "معناجو",
    icon: "💭",
    description: "چالش مشترک؛ هر روز ساعت ۱۰ شب",
    hint: "یک واژه یا عبارت بنویس…",
  },
  ADJECTIVE: {
    title: "واژه‌جو قدیمی",
    icon: "✦",
    description: "نسخهٔ قدیمی",
    hint: "یک واژهٔ فارسی بنویس…",
  },
  ADJECTIVE_RAIN: {
    title: "واژه‌جو",
    icon: "✦",
    description: "برای یک واژه، هم‌معنی پیدا کن",
    hint: "یک هم‌معنی فارسی بنویس…",
  },
  LETTER_DUEL: {
    title: "دوحرف",
    icon: "ح‌ح",
    description: "تمرین یا رقابت؛ از دو حرف، واژهٔ حداقل سه‌حرفی بساز",
    hint: "یک واژهٔ فارسی بنویس…",
  },
  SEMANTRIS: {
    title: "معناتریس",
    icon: "▦",
    description: "با سرنخ‌های معنایی واژه‌ها را پایین بیاور",
    hint: "یک سرنخ مرتبط بنویس…",
  },
};
const playableTypes: GameType[] = [
  "COUNTRY",
  "IRAN_CITY",
  "ANIMAL",
  "PHRASE_HUNT",
  "SEMANTRIS",
  "LETTER_DUEL",
];

function telegram() {
  return (globalThis as typeof globalThis & { Telegram?: { WebApp?: any } })
    .Telegram?.WebApp;
}

function rankColor(rank: number, total: number) {
  const ratio = rank / total;
  if (rank === 0) return "perfect";
  if (ratio <= 0.05) return "hot";
  if (ratio <= 0.2) return "warm";
  if (ratio <= 0.5) return "mild";
  return "cold";
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(
    url.startsWith("/") ? BASE_PATH + url : url,
    sessionRequest(init),
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "ارتباط با سرور برقرار نشد");
  return data;
}

export default function AntiAiGamesApp() {
  const [geographyType, setGeographyType] = useState<GeoRaceType>("COUNTRY");
  const [screen, setScreen] = useState<Screen>("home");
  const [user, setUser] = useState<any>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginAttempt, setLoginAttempt] = useState(0);
  const [codeSessionExpiresAt, setCodeSessionExpiresAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [randomDuelWaiting, setRandomDuelWaiting] = useState(false);
  const [phraseOnboardingRequired, setPhraseOnboardingRequired] = useState(false);
  const [leaderboardType, setLeaderboardType] = useState<LeaderboardGameType>("IRAN_CITY");
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [directDuelId, setDirectDuelId] = useState<string | null>(null);
  const [raceId, setRaceId] = useState<string | null>(null);
  const [bridgeId, setBridgeId] = useState<string | null>(null);
  const presenceClientId = useRef("");
  const [inviteRecipient, setInviteRecipient] = useState<string | null>(null);
  const [inviteGameChoice, setInviteGameChoice] = useState<InviteGame | null>(null);
  useBackHandler(() => setInviteRecipient(null), Boolean(inviteRecipient), 50);
  const multiplayerLeave = useRef<null | (() => Promise<void>)>(null);
  const countryMatch = useCountryMatchmaking({ userId: user ? String(user.id) : null, onError: setError, onMatch: (roomId, gameKind) => {
    if (gameKind === "BRIDGE_RACE") {
      if (bridgeId === roomId && screen === "bridge-game") return;
      setBridgeId(roomId); setProfileUserId(null); setInviteRecipient(null); previousScreens.current = []; setScreen("bridge-game"); return;
    }
    if (gameKind === "LETTER_DUEL") {
      if (directDuelId === roomId && screen === "duel") return;
      setDirectDuelId(roomId); setProfileUserId(null); setInviteRecipient(null); previousScreens.current = []; setScreen("duel"); return;
    }
    if (raceId === roomId && screen === "country-race") return;
    setRaceId(roomId); setProfileUserId(null); setInviteRecipient(null);
    try { sessionStorage.setItem(`antiai-country-race:${user.id}`, roomId); } catch {}
    previousScreens.current = []; setScreen("country-race");
  } });
  const invitations = useDuelInvitations({
    userId: user ? String(user.id) : null,
    onError: setError,
    beforeAccept: async (invite) => {
      if ((game?.status === "ACTIVE" || screen === "duel" || screen === "duel-practice" || screen === "country-challenge" || screen === "country-race" || screen === "word-weaver" || screen === "bridge-game") && !window.confirm(`رفتن به ${inviteGameName(invite.gameKind)} با ${playerName(invite.sender)}؟ از صفحهٔ بازی فعلی خارج می‌شوی.`)) return false;
      if (multiplayerLeave.current) await multiplayerLeave.current();
      return true;
    },
    onJoin: async (connectionId, _inviteId, gameKind) => {
      if (gameKind === "BRIDGE_RACE") { setBridgeId(connectionId); setProfileUserId(null); setInviteRecipient(null); previousScreens.current = []; setScreen("bridge-game"); return; }
      if (raceId === connectionId && screen === "country-race" || directDuelId === connectionId && screen === "duel") return;
      if (multiplayerLeave.current && screen !== "duel" && screen !== "country-race") await multiplayerLeave.current();
      // Readiness is acknowledged by the mounted duel screen, not by the notification.
      if ((gameKind === "COUNTRY_RACE" || gameKind === "CITY_RACE" || gameKind === "ANIMAL_RACE")) {
        setRaceId(connectionId);
        try { sessionStorage.setItem(`antiai-country-race:${user.id}`, connectionId); } catch {}
      } else setDirectDuelId(connectionId);
      setProfileUserId(null);
      setInviteRecipient(null);
      previousScreens.current = [];
      setScreen((gameKind === "COUNTRY_RACE" || gameKind === "CITY_RACE" || gameKind === "ANIMAL_RACE") ? "country-race" : "duel");
    },
  });
  const sendDirectInvite = async (recipientId: string, gameKind: InviteGame) => {
    try {
    if (screen === "duel" || screen === "country-race" || screen === "bridge-game") {
      if (!window.confirm("از مسابقهٔ فعلی خارج شوی و دعوت تازه بفرستی؟")) return;
      if (multiplayerLeave.current) await multiplayerLeave.current();
    }
    await invitations.action("send", { recipientId, gameKind });
    setInviteRecipient(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ارسال دعوت انجام نشد"); }
  };
  const previousScreens = useRef<Screen[]>([]);
  const scrollPositions = useRef<Partial<Record<Screen, number>>>({});
  const backHandlers = useRef(new Map<symbol, { priority: number; run: () => void | Promise<void> }>());
  const navigate = (next: Screen) => {
    if (next === screen) return;
    scrollPositions.current[screen] = window.scrollY;
    previousScreens.current.push(screen);
    setScreen(next);
  };
  useEffect(() => {
    if (!user) return;
    try {
      const saved = sessionStorage.getItem(`antiai-country-race:${user.id}`);
      if (saved) { setRaceId(saved); setScreen("country-race"); }
    } catch {}
  }, [user?.id]);
  const exitGame = () => {
    if (user) { try { sessionStorage.removeItem(`antiai-country-race:${user.id}`); } catch {} }
    setRaceId(null);
    setDirectDuelId(null);
    previousScreens.current = [];
    scrollPositions.current = {};
    setProfileUserId(null);
    setScreen("home");
    setGame(null);
  };
  const back = useBrowserBack(screen !== "home" || profileUserId !== null, async () => {
    if (inviteRecipient) { setInviteRecipient(null); return; }
    if (profileUserId) { setProfileUserId(null); return; }
    const handler = [...backHandlers.current.values()].sort((a, b) => b.priority - a.priority)[0];
    if (handler) { await handler.run(); return; }
    const previous = previousScreens.current.pop() || "home";
    scrollPositions.current[screen] = window.scrollY;
    setScreen(previous);
    if (previous === "home") setGame(null);
  });

  useLayoutEffect(() => {
    window.scrollTo(0, scrollPositions.current[screen] || 0);
  }, [screen]);

  useEffect(() => {
    const button = telegram()?.BackButton;
    if (!button) return;
    if (screen !== "home" || profileUserId) button.show();
    else button.hide();
    button.onClick(back);
    return () => button.offClick(back);
  }, [screen, profileUserId, back]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    authenticateGame(controller.signal)
      .then(data => {
        const { user, session } = data;
        setCodeSessionExpiresAt("expiresAt" in data ? data.expiresAt as number : null);
        if (controller.signal.aborted) return;
        setClientSessionToken(session);
        setUser(user);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        console.warn("telegram_login_failed", cause instanceof TelegramLoginError ? cause.code : "UNEXPECTED_ERROR");
        setError(cause instanceof TelegramLoginError ? cause.message : "ورود به بازی انجام نشد. دوباره تلاش کن.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loginAttempt]);

  useEffect(() => {
    if (!codeSessionExpiresAt) return;
    const expire = () => {
      if (Date.now() < codeSessionExpiresAt) return;
      setClientSessionToken(""); setUser(null); setCodeSessionExpiresAt(null);
      setGame(null); setScreen("home"); setProfileUserId(null); setRaceId(null); setDirectDuelId(null);
      setError("مهلت ۱۲ ساعتهٔ ورود تمام شد؛ دوباره از بات کد بگیر.");
    };
    const timer = setTimeout(expire, Math.max(0, codeSessionExpiresAt - Date.now()));
    window.addEventListener("focus", expire);
    return () => { clearTimeout(timer); window.removeEventListener("focus", expire); };
  }, [codeSessionExpiresAt]);


  useEffect(() => {
    if (!user) return;
    const isPlaying = screen === "play" && game?.status === "ACTIVE";
    if (!presenceClientId.current) presenceClientId.current = window.crypto.randomUUID();
    const context = isPlaying || screen === "duel-practice" || screen === "country-challenge" || screen === "duel" || screen === "country-race" || screen === "bridge-game" || screen === "word-weaver" ? "GAME" : "MENU";
    const heartbeat = () => {
      if (document.visibilityState !== "visible") return;
      jsonFetch<{ onlineCount: number; randomDuelWaiting: boolean }>("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: presenceClientId.current, context, isPlaying }),
      })
        .then(({ onlineCount, randomDuelWaiting }) => { setOnlineCount(onlineCount); setRandomDuelWaiting(randomDuelWaiting); })
        .catch(() => setRandomDuelWaiting(false));
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 10_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") heartbeat();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [user, screen, game?.status]);

  const startGame = async (type: GameType) => {
    setBusy(true);
    setError("");
    try {
      const data = await jsonFetch<{ game: Game; onboardingRequired?: boolean }>("/api/game/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      setGame(data.game);
      setPhraseOnboardingRequired(Boolean(data.onboardingRequired));
      navigate("play");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "بازی شروع نشد");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (user && (new URLSearchParams(location.search).get("game") === "phrase_hunt" ||
      telegram()?.initDataUnsafe?.start_param === "phrase_hunt")) {
      void startGame("PHRASE_HUNT");
      return;
    }
    if (
      user &&
      (new URLSearchParams(location.search).get("duel") ||
        telegram()?.initDataUnsafe?.start_param?.startsWith("duel_"))
    )
      navigate("duel");
  }, [user]);

  if (loading)
    return (
      <div className="loading-screen">
        <div className="brand-mark">A</div>
        <strong>ANTI AI GAMES</strong>
        <span>داریم مغزت را گرم می‌کنیم…</span>
      </div>
    );

  if (!user)
    return (
      <div className="loading-screen">
        <div className="brand-mark">!</div>
        <strong>ورود به بازی کامل نشد</strong>
        <span>{error || "ورود به بازی انجام نشد. دوباره تلاش کن."}</span>
        <button className="primary" onClick={() => setLoginAttempt(attempt => attempt + 1)}>تلاش دوباره</button>
        <CodeLogin onLogin={({ user, session, expiresAt }) => { setClientSessionToken(session); setUser(user); setCodeSessionExpiresAt(expiresAt); setError(""); }} />
      </div>
    );

  return (
    <BackHandlersContext.Provider value={backHandlers}>
    <main className="shell">
      {screen !== "duel-practice" && screen !== "play" && screen !== "duel" && screen !== "country-race" && screen !== "country-challenge" && screen !== "word-weaver" && screen !== "bridge-game" && (
        <Header
          user={user}
          onHome={exitGame}
          onProfile={() => setProfileUserId(String(user.id))}
        />
      )}
      {user && <div className="invitation-notifications"><InvitationBanner me={String(user.id)} state={invitations.state} busy={invitations.busy} action={invitations.action} /><CountryMatchBanner state={countryMatch.state} busy={countryMatch.busy} action={countryMatch.action} /></div>}
      {error && (
        <div className="toast" onClick={() => setError("")}>
          {error}
          <button>×</button>
        </div>
      )}
      {screen === "home" && (
        <Home
          onlineCount={onlineCount}
          randomDuelWaiting={randomDuelWaiting}
          busy={busy}
          onStart={startGame}
          onDuel={() => { setDirectDuelId(null); navigate("duel-mode"); }}
          onCountryMode={type => { setGeographyType(type); navigate("country-mode"); }}
          onWordWeaver={() => navigate("word-weaver")}
          onBridge={() => navigate("bridge-mode")}
          onFeedback={() => navigate("feedback")}
        />
      )}
      {screen === "feedback" && <Feedback userId={String(user.id)} onBack={back} onOpenProfile={setProfileUserId} setError={setError} />}
      {screen === "bridge-mode" && <section className="country-mode-screen bridge-mode-screen">
        <div className="section-heading"><button className="icon-button" onClick={back} aria-label="بازگشت">→</button><div><small>پل‌جو</small><h1>یک حالت انتخاب کن</h1></div><span>🌉</span></div>
        <button className="game-card bridge-card country-mode-card" onClick={() => { setBridgeId(null); navigate("bridge-game"); }}><span className="game-icon">🧭</span><span className="game-copy"><b>تمرین آزاد</b><small>بدون محدودیت زمان، بین دو کلمه پل بساز</small></span><span className="game-arrow">←</span></button>
        <section className="country-mode-duel"><div className="country-mode-duel-heading"><span className="game-icon">⚔️</span><div className="game-copy"><b>رقابت دونفره</b><small>با کلمه‌های مرتبط زودتر به مقصد برس</small></div></div>{countryMatch.state?.search?.status === "ACTIVE" ? <div className="country-mode-searching"><span>در حال پیدا کردن حریف…</span><button className="secondary" disabled={countryMatch.busy} onClick={() => void countryMatch.action("cancel")}>لغو جست‌وجو</button></div> : <div className="country-mode-actions"><button className="primary" disabled={countryMatch.busy} onClick={() => void countryMatch.action("start", undefined, "BRIDGE")}>پیدا کردن حریف</button><button className="secondary" onClick={() => { setInviteGameChoice("BRIDGE_RACE"); navigate("players"); }}>دعوت از بازیکن آنلاین</button></div>}</section>
        <button className="game-card bridge-card" onClick={() => { setLeaderboardType("BRIDGE"); navigate("leaderboard"); }}><span className="game-icon">🏆</span><span className="game-copy"><b>جدول رقابتی</b><small>رتبهٔ بازیکن‌های پل‌جو</small></span><span className="game-arrow">←</span></button>
      </section>}
      {screen === "bridge-game" && <BridgeGame key={bridgeId || "practice"} id={bridgeId} onExit={() => { setBridgeId(null); setScreen("bridge-mode"); }} setError={setError} registerLeave={handler => { multiplayerLeave.current = handler; }} />}
      {screen === "duel-mode" && <LetterDuelMode state={countryMatch.state} busy={countryMatch.busy} onBack={back} onPractice={() => navigate("duel-practice")} onFind={() => void countryMatch.action("start", undefined, "LETTER_DUEL")} onCancel={() => void countryMatch.action("cancel")} onInvite={() => { setInviteGameChoice("LETTER_DUEL"); navigate("players"); }} />}
      {screen === "duel-practice" && <LetterDuelPractice onBack={back} setError={setError} />}
      {screen === "country-mode" && <CountryModePicker key={geographyType} gameType={geographyType} matchState={countryMatch.state} matchBusy={countryMatch.busy} onBack={back} onChallenge={() => navigate("country-challenge")} onPractice={() => void startGame(geographyType)} onFind={() => void countryMatch.action("start", undefined, geographyType)} onCancel={() => void countryMatch.action("cancel")} onInvite={() => { setInviteGameChoice(geoRaceConfig[geographyType].inviteKind); navigate("players"); }} />}
      {screen === "country-challenge" && <CountryChallenge key={geographyType} gameType={geographyType} onBack={back} onLeaderboard={() => { setLeaderboardType(geographyType); navigate("leaderboard"); }} setError={setError} />}
      {screen === "players" && <Players me={String(user.id)} state={invitations.state} busy={invitations.busy} onAction={invitations.action} onSend={id => { const kind = inviteGameChoice; setInviteGameChoice(null); if (kind) void sendDirectInvite(id, kind); else setInviteRecipient(id); }} onProfile={setProfileUserId} onBack={back} />}
      {screen === "country-race" && raceId && <CountryRace key={raceId} id={raceId} onExit={() => { exitGame(); setScreen("players"); }} setError={setError} onProfile={setProfileUserId} registerLeave={handler => { multiplayerLeave.current = handler; }} />}
      {inviteRecipient && <div className="game-invite-backdrop" onClick={() => setInviteRecipient(null)}><section className="game-invite-picker" role="dialog" aria-modal="true" aria-label="انتخاب بازی" onKeyDown={e => { if (e.key === "Escape") setInviteRecipient(null); }} onClick={e => e.stopPropagation()}>
        <h2>به کدام بازی دعوت می‌کنی؟</h2>
        <button autoFocus className="primary" disabled={invitations.busy} onClick={() => void sendDirectInvite(inviteRecipient, "LETTER_DUEL")}>دوحرف</button>
        <button className="primary" disabled={invitations.busy} onClick={() => void sendDirectInvite(inviteRecipient, "BRIDGE_RACE")}>پل‌جو</button>
        <button className="primary" disabled={invitations.busy} onClick={() => void sendDirectInvite(inviteRecipient, "ANIMAL_RACE")}>حیوان‌جوی رقابتی</button>
        <button className="primary" disabled={invitations.busy} onClick={() => void sendDirectInvite(inviteRecipient, "COUNTRY_RACE")}>کشورجوی سرعتی</button>
        <button className="primary" disabled={invitations.busy} onClick={() => void sendDirectInvite(inviteRecipient, "CITY_RACE")}>شهرجوی سرعتی</button>
        <p>یک کشور مشترک، حداکثر ۲۰۰ ثانیه؛ بهترین جایگاه نزدیکی حریفت را می‌بینی.</p>
        <button className="secondary" onClick={() => setInviteRecipient(null)}>انصراف</button>
      </section></div>}
      {screen === "duel" && (
        <LetterDuel
          connectionId={directDuelId}
          registerLeave={handler => { multiplayerLeave.current = handler; }}
          onExit={exitGame}
          setError={setError}
          onOpenProfile={setProfileUserId}
        />
      )}
      {screen === "word-weaver" && (
        <WordWeaver registerLeave={handler => { multiplayerLeave.current = handler; }} user={user} onExit={exitGame} onOpenProfile={setProfileUserId} setError={setError} />
      )}
      {game && (screen === "play" || (screen === "leaderboard" && previousScreens.current.includes("play"))) && (
        <div hidden={screen !== "play"}>
        <Play
          key={game.id}
          active={screen === "play"}
          onboardingRequired={phraseOnboardingRequired}
          onOnboardingDone={() => setPhraseOnboardingRequired(false)}
          onLeaderboard={() => { setLeaderboardType("PHRASE_HUNT"); navigate("leaderboard"); }}
          game={game}
          setGame={setGame}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onNew={() => startGame(game.type)}
          onExit={back}
        />
        </div>
      )}
      {screen === "leaderboard" && (
        <Leaderboard initialType={leaderboardType} initialChallenge={previousScreens.current[previousScreens.current.length - 1] === "country-challenge"} onOpenProfile={setProfileUserId} onBack={back} />
      )}
      {profileUserId && (
        <PublicProfileOverlay
          key={profileUserId}
          userId={profileUserId}
          inviteBusy={invitations.busy}
          onInvite={setInviteRecipient}
          onClose={back}
        />
      )}
      {screen !== "duel-practice" && screen !== "play" && screen !== "duel" && screen !== "country-race" && screen !== "country-challenge" && screen !== "word-weaver" && screen !== "bridge-game" && (
        <BottomNav invitationCount={invitations.state?.invites.filter(i => i.recipientId === String(user.id) && i.status === "PENDING").length || 0} active={screen} onChange={(next) => next === "home" ? exitGame() : navigate(next)} />
      )}
    </main>
    </BackHandlersContext.Provider>
  );
}

function Header({
  user,
  onHome,
  onProfile,
}: {
  user: any;
  onHome: () => void;
  onProfile: () => void;
}) {
  const photo = user?.photo_url || user?.photoUrl;
  const onlineIds = useOnlineUsers([user?.id ? String(user.id) : null]);
  return (
    <header className="topbar">
      <button className="brand" onClick={onHome} aria-label="خانه">
        <span className="brand-mark">A</span>
        <span>
          <small>مغزت را پس بگیر</small>
          <b>ANTI AI GAMES</b>
        </span>
      </button>
      <button
        className="profile-avatar-trigger"
        onClick={onProfile}
        aria-label="نمایش پروفایل من"
      >
        <OnlineAvatar online={onlineIds.has(String(user?.id))}>
          {photo ? <img className="avatar" src={avatarImageUrl(user.id, photo) || ""} alt="" /> : <span className="avatar avatar-fallback">👤</span>}
        </OnlineAvatar>
      </button>
    </header>
  );
}

function Home({
  onlineCount,
  randomDuelWaiting,
  busy,
  onStart,
  onDuel,
  onCountryMode,
  onWordWeaver,
  onBridge,
  onFeedback,
}: {
  onlineCount: number | null;
  randomDuelWaiting: boolean;
  busy: boolean;
  onStart: (type: GameType) => void;
  onDuel: () => void;
  onCountryMode: (type: GeoRaceType) => void;
  onWordWeaver: () => void;
  onBridge: () => void;
  onFeedback: () => void;
}) {
  const [otherGamesOpen, setOtherGamesOpen] = useState(false);
  const mainGameTypes = playableTypes.filter((type) => type !== "SEMANTRIS" && type !== "ANIMAL");

  return (
    <>
      <section className="hero">
        <span className="hero-chip">بدون کمک AI</span>
        <h1>هنوز خودت فکر می‌کنی؟</h1>
        <p>
          یکی از بازی‌ها را انتخاب کن و نقشه‌ای را که در ذهنت ساخته‌ای به چالش
          بکش.
        </p>
        <div className="live-count">
          <i />
          {onlineCount === null ? (
            "در حال شمارش بازیکن‌ها…"
          ) : (
            <>
              <b>{onlineCount.toLocaleString("fa-IR")}</b> نفر همین حالا در حال
              بازی‌اند
            </>
          )}
        </div>
      </section>
      <section className="game-grid">
        {mainGameTypes.map((type) => (
          <button
            className={`game-card ${type === "IRAN_CITY" ? "iran" : type === "COUNTRY" ? "world" : type === "LETTER_DUEL" ? "duel" : type === "PHRASE_HUNT" ? "phrase-hunt" : "words"}`}
            key={type}
            disabled={busy}
            onClick={() => (type === "LETTER_DUEL" ? onDuel() : (type === "COUNTRY" || type === "IRAN_CITY") ? onCountryMode(type) : onStart(type))}
          >
            <span className="game-icon">{gameMeta[type].icon}</span>
            <span className="game-copy">
              <b>{gameMeta[type].title}</b>
              <small>{gameMeta[type].description}</small>
            {type === "LETTER_DUEL" && randomDuelWaiting && <small className="duel-waiting">حریف تصادفی منتظر است</small>}
            </span>
            <span className="game-arrow">←</span>
          </button>
        ))}
        <button className="game-card bridge-card" disabled={busy} onClick={onBridge}><span className="game-icon">🌉</span><span className="game-copy"><b>پل‌جو</b><small>با کلمه‌ها از یک واژه به واژهٔ دیگر پل بزن</small></span><span className="game-arrow">←</span></button>
        <button className="game-card feedback-card" onClick={onFeedback}><span className="game-icon">💡</span><span className="game-copy"><b>نظرجو</b><small>پیشنهاد بده، باگ گزارش کن و در بهترشدن بازی سهیم شو</small></span><span className="game-arrow">←</span></button>
      </section>
      <section className={`other-games ${otherGamesOpen ? "is-open" : ""}`}>
        <button
          className="other-games-toggle"
          type="button"
          aria-expanded={otherGamesOpen}
          aria-controls="other-games-list"
          onClick={() => setOtherGamesOpen((open) => !open)}
        >
          <span className="other-games-mark" aria-hidden="true">✦</span>
          <span className="other-games-heading">
            <b>بازی‌های دیگر</b>
            <small>در حال توسعهٔ آزمایشی</small>
          </span>
          <span className="other-games-count">۳ بازی</span>
          <span className="other-games-chevron" aria-hidden="true">⌄</span>
        </button>
        {otherGamesOpen && (
          <div className="other-games-list" id="other-games-list">
            <button className="game-card animal" onClick={() => onCountryMode("ANIMAL")} disabled={busy}>
              <span className="game-icon">{gameMeta.ANIMAL.icon}</span>
              <span className="game-copy">
                <b>{gameMeta.ANIMAL.title}</b>
                <small>{gameMeta.ANIMAL.description}</small>
              </span>
              <span className="game-arrow">←</span>
            </button>
            <button className="game-card semantris" onClick={() => onStart("SEMANTRIS")} disabled={busy}>
              <span className="game-icon">{gameMeta.SEMANTRIS.icon}</span>
              <span className="game-copy">
                <b>{gameMeta.SEMANTRIS.title}</b>
                <small>{gameMeta.SEMANTRIS.description}</small>
              </span>
              <span className="game-arrow">←</span>
            </button>
            <button className="game-card word-weaver-game" onClick={onWordWeaver}>
              <span className="game-icon">✍️</span>
              <span className="game-copy">
                <b>واژه‌باف</b>
                <small>تمرین‌های کوتاه واژگانی و تصویرسازی؛ با بقیه رقابت کن</small>
              </span>
              <span className="game-arrow">←</span>
            </button>
          </div>
        )}
      </section>
      <p className="manifesto">همه‌چیز را نده AI انجام بده.</p>
    </>
  );
}

function CountryModePicker({ gameType, matchState, matchBusy, onBack, onChallenge, onPractice, onFind, onCancel, onInvite }: {
  gameType: GeoRaceType; matchState: MatchState | null; matchBusy: boolean; onBack: () => void; onChallenge: () => void;
  onPractice: () => void; onFind: () => void; onCancel: () => void; onInvite: () => void;
}) {
  const config = geoRaceConfig[gameType], name = config.title;
  const [daily, setDaily] = useState<{ entry: null | { status: string; guessCount: number }; challenge: { endsAt: string; serverNow: string; ended: boolean } } | null>(null);
  const [clockNow, setClockNow] = useState(Date.now());
  const [dailyServerOffset, setDailyServerOffset] = useState(0);
  useEffect(() => {
    let active = true;
    void jsonFetch<NonNullable<typeof daily>>("/api/country-challenge?type=" + gameType).then(value => { if (active) { setDaily(value); setDailyServerOffset(Date.parse(value.challenge.serverNow) - Date.now()); } }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  useEffect(() => { const timer = window.setInterval(() => setClockNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const running = matchState?.search?.status === "ACTIVE";
  const remaining = daily ? Math.max(0, Math.ceil((Date.parse(daily.challenge.endsAt) - clockNow - dailyServerOffset) / 1000)) : 0;
  const countdown = `${Math.floor(remaining / 3600).toLocaleString("fa-IR", { minimumIntegerDigits: 2 })}:${Math.floor(remaining / 60 % 60).toLocaleString("fa-IR", { minimumIntegerDigits: 2 })}:${(remaining % 60).toLocaleString("fa-IR", { minimumIntegerDigits: 2 })}`;
  const dailyLabel = daily?.entry?.status === "WON" ? `نتیجهٔ تو · ${daily.entry.guessCount.toLocaleString("fa-IR")} حدس`
    : daily?.entry?.status === "SURRENDERED" ? "دیدن نتیجهٔ تو"
    : daily?.entry?.status === "ACTIVE" ? `ادامهٔ چالش · ${daily.entry.guessCount.toLocaleString("fa-IR")} حدس`
    : daily?.challenge.ended ? "دیدن نتیجهٔ چالش قبلی" : `یک ${config.noun} مشترک برای همه`;
  return <section className="country-mode-screen">
    <div className="section-heading"><button className="icon-button" onClick={onBack} aria-label="بازگشت">→</button><div><small>{name}</small><h1>یک حالت انتخاب کن</h1></div><span>{config.icon}</span></div>
    {gameType === "ANIMAL" && <p className="players-hint">فقط نام حیوان‌ها را از پیشنهادها انتخاب کن. فاصلهٔ خویشاوندی کمتر یعنی نزدیکی بیشتر در درخت جانوران؛ چند حیوان ممکن است فاصلهٔ برابر داشته باشند.</p>}
    <button className="game-card world country-mode-card daily" onClick={onChallenge}>
      <span className="game-icon">📅</span><span className="game-copy"><b>چالش روزانه</b><small>{dailyLabel}</small>{daily && !daily.challenge.ended && <small className="country-mode-countdown">تا چالش بعدی <span dir="ltr">{countdown}</span></small>}</span><span className="game-arrow">←</span>
    </button>
    <button className="game-card iran country-mode-card practice" onClick={onPractice}>
      <span className="game-icon">🧭</span><span className="game-copy"><b>تمرین آزاد</b><small>با هدف تصادفی تمرین کن؛ بازی قبلی‌ات هم محفوظ است</small></span><span className="game-arrow">←</span>
    </button>
    <section className="country-mode-duel">
      <div className="country-mode-duel-heading"><span className="game-icon">⚔️</span><div className="game-copy"><b>رقابت دونفره</b><small>{gameType === "ANIMAL" ? "۲۰ ثانیه انتخاب حیوان برای حریف؛ سپس ۲۰۰ ثانیه رقابت" : `یک ${config.noun} مشترک، حداکثر ${config.durationText}`}</small></div></div>
      {running ? <div className="country-mode-searching"><span>در حال پیدا کردن حریف {matchGameConfig[matchState?.search?.gameType || "COUNTRY"].name}…</span><button className="secondary" disabled={matchBusy} onClick={onCancel}>لغو جست‌وجو</button></div> : <div className="country-mode-actions"><button className="primary" disabled={matchBusy} onClick={onFind}>پیدا کردن حریف</button><button className="secondary" onClick={onInvite}>دعوت از بازیکن آنلاین</button></div>}
    </section>
  </section>;
}

function Play({
  active,
  onboardingRequired, onOnboardingDone, onLeaderboard,
  game,
  setGame,
  busy,
  setBusy,
  setError,
  onNew,
  onExit,
}: {
  active: boolean;
  onboardingRequired: boolean;
  onOnboardingDone: () => void;
  onLeaderboard: () => void;
  game: Game;
  setGame: (game: Game) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setError: (error: string) => void;
  onNew: () => void;
  onExit: () => void;
}) {
  const meta = gameMeta[game.type];
  const isAdjectiveRain = game.type === "ADJECTIVE_RAIN";
  const isSemantris = game.type === "SEMANTRIS";
  const isPhraseHunt = game.type === "PHRASE_HUNT";
  const [query, setQuery] = useState("");
  const [phraseOrder, setPhraseOrder] = useState<"score" | "recent">("score");
  const [hiddenPhraseIds, setHiddenPhraseIds] = useState<Set<string>>(() => new Set());
  const [phraseResult, setPhraseResult] = useState<{ guess: PhraseGuess; repeated: boolean; sequence: number } | null>(null);
  const phraseResultSequence = useRef(0);
  useEffect(() => {
    setHiddenPhraseIds(new Set());
    setPhraseResult(null);
  }, [game.id]);
  useEffect(() => {
    if (!phraseResult) return;
    const timer = window.setTimeout(() => setPhraseResult(null), 3000);
    return () => window.clearTimeout(timer);
  }, [phraseResult]);
  const showPhraseResult = (guess: PhraseGuess, repeated: boolean) => {
    setPhraseResult({ guess, repeated, sequence: ++phraseResultSequence.current });
    setHiddenPhraseIds(previous => {
      const next = new Set(previous);
      next.delete(guess.id);
      return next;
    });
  };
  const [suggestions, setSuggestions] = useState<PublicItem[]>([]);
  const [selected, setSelected] = useState<PublicItem | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [dropSeconds, setDropSeconds] = useState(10);
  const [showHelp, setShowHelp] = useState(onboardingRequired);
  const [helpSaving, setHelpSaving] = useState(false);
  const [challengeSeconds, setChallengeSeconds] = useState(() => game.challenge ? Math.max(0, Math.ceil((Date.parse(game.challenge.endsAt) - Date.parse(game.challenge.serverNow)) / 1000)) : 0);
  const challengeClock = useMemo(() => ({ serverTime: Date.parse(game.challenge?.serverNow || ""), receivedAt: Date.now() }), [game.challenge?.serverNow]);
  const [semantrisPreview, setSemantrisPreview] = useState<{
    words: string[];
    targetWord: string;
    removeStartIndex: number | null;
    removeEndIndex: number | null;
    phase: "sorting" | "removing";
  } | null>(null);
  const expirySent = useRef<string | null>(null);
  const lastTickSent = useRef<string | null>(null);
  const clueInputRef = useRef<HTMLInputElement | null>(null);
  const sortedGuesses = useMemo(
    () => [...game.guesses].sort((a, b) => a.rank - b.rank),
    [game.guesses],
  );

  const sortedPhraseGuesses = useMemo(
    () => orderPhraseGuesses(game.phraseGuesses || [], phraseOrder).filter(guess => !hiddenPhraseIds.has(guess.id)),
    [game.phraseGuesses, phraseOrder, hiddenPhraseIds],
  );

  const closeHelp = async () => {
    if (helpSaving) return;
    if (isPhraseHunt && onboardingRequired) {
      setHelpSaving(true);
      try {
        await jsonFetch("/api/phrase-hunt/onboarding", { method: "POST" });
        onOnboardingDone();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "دوباره تلاش کن");
        setHelpSaving(false);
        return;
      }
      setHelpSaving(false);
    }
    setShowHelp(false);
  };
  useBackHandler(closeHelp, active && showHelp, 30);

  useEffect(() => {
    if (!isPhraseHunt || !game.challenge) return;
    let active = true, inFlight = false, lastAttempt = 0;
    const duration = Date.parse(game.challenge.endsAt) - challengeClock.serverTime;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((duration - (Date.now() - challengeClock.receivedAt)) / 1000));
      setChallengeSeconds(remaining);
      if (remaining || busy || inFlight || document.visibilityState !== "visible" || Date.now() - lastAttempt < 10000) return;
      lastAttempt = Date.now(); inFlight = true;
      jsonFetch<{ game: Game }>("/api/game?type=PHRASE_HUNT")
        .then(data => { if (active) setGame(data.game); })
        .catch(cause => { if (active) setError(cause.message); })
        .finally(() => { inFlight = false; });
    };
    update();
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [isPhraseHunt, game.challenge?.endsAt, challengeClock, busy, setGame, setError]);

  useEffect(() => {
    const state = game.semantris;
    if (!isSemantris || game.status !== "ACTIVE" || !state) return;
    const update = () => {
      const remaining = Math.max(
        0,
        10_000 - (Date.now() - new Date(state.lastDropAt).getTime()),
      );
      setDropSeconds(Math.ceil(remaining / 1000));
      if (
        remaining > 0 ||
        busy ||
        document.visibilityState !== "visible" ||
        lastTickSent.current === state.lastDropAt
      )
        return;
      lastTickSent.current = state.lastDropAt;
      jsonFetch<{ game: Game }>("/api/game/semantris/tick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: game.id }),
      })
        .then(({ game: updated }) => {
          setGame(updated);
          telegram()?.HapticFeedback?.impactOccurred?.("light");
        })
        .catch((cause) =>
          setError(
            cause instanceof Error ? cause.message : "واژهٔ تازه اضافه نشد",
          ),
        );
    };
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [
    busy,
    game.id,
    game.semantris,
    game.status,
    isSemantris,
    setError,
    setGame,
  ]);

  useGeographySearch({ type: game.type, query, selected: selected?.name === query,
    enabled: game.status === "ACTIVE" && (game.type === "COUNTRY" || game.type === "IRAN_CITY" || game.type === "ANIMAL"),
    onResults: items => setSuggestions(items.filter(item => !game.guesses.some(guess => guess.id === item.id))),
  });

  const submitGuess = async () => {
    if (
      (!isAdjectiveRain && !isSemantris && !isPhraseHunt && !selected) ||
      ((isAdjectiveRain || isSemantris || isPhraseHunt) && !query.trim()) ||
      (isPhraseHunt && Boolean(game.challenge) && challengeSeconds <= 0) ||
      busy
    )
      return;
    if (isPhraseHunt) {
      const repeated = game.phraseGuesses?.find(guess => normalizePersian(guess.name) === normalizePersian(query));
      if (repeated) {
        setError("");
        setQuery("");
        showPhraseResult(repeated, true);
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      const data = await jsonFetch<{
        game: Game;
        guess?: PhraseGuess;
        semantris?: {
          hit: boolean;
          removed: number;
          targetRank: number;
          rankedWords: string[];
          targetWord: string;
          removeStartIndex: number | null;
          removeEndIndex: number | null;
        };
      }>(isPhraseHunt ? "/api/phrase-hunt/guess" : "/api/game/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isPhraseHunt
            ? { gameId: game.id, phrase: query, responseMode: "delta" }
            : isSemantris
            ? { gameId: game.id, clue: query }
            : isAdjectiveRain
              ? { gameId: game.id, word: query }
              : { gameId: game.id, itemId: selected!.id },
        ),
      });
      setQuery("");
      setSelected(null);
      setSuggestions([]);
      if (isPhraseHunt) {
        if (data.guess) {
          data.game = { ...game, ...data.game,
            ...mergePhraseGuess(game.phraseGuesses || [], data.guess, game.bestScore),
          };
          // Another tab/device may have saved guesses missing from this page.
          if (data.game.guessesCount !== data.game.phraseGuesses!.length) {
            const refreshed = await jsonFetch<{ game: Game }>("/api/game?type=PHRASE_HUNT").catch(() => null);
            if (refreshed?.game.id === game.id) data.game = refreshed.game;
          }
        }
        const submitted = data.guess ?? data.game.phraseGuesses?.find(guess => normalizePersian(guess.name) === normalizePersian(query));
        if (submitted) showPhraseResult(submitted, false);
      }
      if (isSemantris && data.semantris) {
        setSemantrisPreview({
          words: data.semantris.rankedWords,
          targetWord: data.semantris.targetWord,
          removeStartIndex: null,
          removeEndIndex: null,
          phase: "sorting",
        });
        await new Promise((resolve) => window.setTimeout(resolve, 850));
        if (
          data.semantris.removeStartIndex !== null &&
          data.semantris.removeEndIndex !== null
        ) {
          setSemantrisPreview({
            words: data.semantris.rankedWords,
            targetWord: data.semantris.targetWord,
            removeStartIndex: data.semantris.removeStartIndex,
            removeEndIndex: data.semantris.removeEndIndex,
            phase: "removing",
          });
          telegram()?.HapticFeedback?.notificationOccurred("success");
          await new Promise((resolve) => window.setTimeout(resolve, 650));
        } else telegram()?.HapticFeedback?.notificationOccurred("warning");
        setGame(data.game);
        setSemantrisPreview(null);
        window.requestAnimationFrame(() => clueInputRef.current?.focus());
      } else {
        setGame(data.game);
        telegram()?.HapticFeedback?.notificationOccurred(
          data.game.status === "WON" ? "success" : "warning",
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدس ثبت نشد");
    } finally {
      setBusy(false);
    }
  };

  const surrender = async (expired = false) => {
    if (!expired) {
      const confirmed = globalThis.confirm(
        "تسلیم می‌شوی؟ پاسخ نمایش داده می‌شود و بازی تمام خواهد شد.",
      );
      if (!confirmed) return;
    }
    setBusy(true);
    try {
      const data = await jsonFetch<{ game: Game }>("/api/game/surrender", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: game.id }),
      });
      setGame(data.game);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "عملیات انجام نشد");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!isAdjectiveRain || game.status !== "ACTIVE") return;
    const update = () =>
      setSecondsLeft(
        Math.max(
          0,
          30 -
            Math.floor(
              (Date.now() - new Date(game.startedAt).getTime()) / 1000,
            ),
        ),
      );
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [game.id, game.startedAt, game.status, isAdjectiveRain]);

  useEffect(() => {
    if (
      !isAdjectiveRain ||
      game.status !== "ACTIVE" ||
      Date.now() - new Date(game.startedAt).getTime() < 30_000 ||
      busy ||
      expirySent.current === game.id
    )
      return;
    expirySent.current = game.id;
    surrender(true);
  }, [busy, game.id, game.status, isAdjectiveRain, secondsLeft]);

  const share = () => {
    const botUsername = TELEGRAM_BOT_USERNAME.replace(/^@/, "");
    if (!botUsername) {
      setError("لینک مینی‌اپ تلگرام تنظیم نشده است.");
      return;
    }
    const blocks = isPhraseHunt
      ? sortedPhraseGuesses.map((guess) => `${guess.score === 100 ? "🎯" : guess.score >= 70 ? "🟩" : guess.score >= 40 ? "🟨" : "🟥"} ${guess.name} (${guess.score.toLocaleString("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`)
      : game.guesses
      .map((guess) =>
        guess.rank === 0
          ? "🎯"
          : guess.rank / game.totalItems < 0.05
            ? "🟩"
            : guess.rank / game.totalItems < 0.2
              ? "🟨"
              : guess.rank / game.totalItems < 0.5
                ? "🟧"
                : "🟥",
      )
      .map((mark, index) => {
        const guess = game.guesses[index];
        const location = game.type === "IRAN_CITY" && guess.provinceName ? `، ${guess.provinceName}` : "";
        const score = game.type === "ANIMAL"
          ? guess.rank ? ` (فاصلهٔ خویشاوندی ${formatAnimalDistance(guess.distance)})` : " (پاسخ درست)"
          : guess.rank ? ` (جایگاه نزدیکی ${guess.rank.toLocaleString("fa-IR")})` : " (پاسخ درست)";
        return `${mark} ${guess.name}${location}${score}`;
      });
    const targetName = game.type === "IRAN_CITY" && game.target?.provinceName ? `${game.target.name}، ${game.target.provinceName}` : game.target?.name;
    const text = `${meta.title} در Anti AI Games\n${game.guessesCount.toLocaleString("fa-IR")} حدس\n${blocks.join("\n")}\n\nپاسخ نهایی: ${game.target?.emoji || ""} ${targetName || ""}`;
    const miniAppLink = `https://t.me/${botUsername}?startapp`;
    const url = `https://t.me/share/url?url=${encodeURIComponent(miniAppLink)}&text=${encodeURIComponent(text)}`;
    telegram()?.openTelegramLink
      ? telegram().openTelegramLink(url)
      : window.open(url, "_blank");
  };
  const help = isPhraseHunt
    ? {
        title: "راهنمای معناجو",
        steps: [
          "برای همه یک عبارت پنهان مشترک انتخاب شده؛ هر واژه یا عبارت کوتاهی را که به ذهنت می‌رسد بنویس.",
          "چالش هر روز ساعت ۱۰ شب به وقت تهران عوض می‌شود. تا آن زمان می‌توانی حدس‌هایت را ادامه بدهی.",
          "امتیاز نزدیکی از صفر تا صد است؛ هم‌معنی و بازگویی نزدیک امتیاز بیشتری می‌گیرد.",
          "امتیاز فقط راهنماست؛ با نوشتن خود عبارت یا معادل ثبت‌شده برنده می‌شوی و ۱۰۰ می‌گیری.",
          "فقط بهترین امتیاز هر چالش در مجموع هفتگی و کلی تو حساب می‌شود. برای دیدن پاسخ باید خود عبارت یا معادل ثبت‌شده را پیدا کنی.",
        ],
      }
    : isSemantris
    ? {
        title: "راهنمای معناتریس",
        steps: [
          "واژهٔ آبی، هدف این دور است؛ یک سرنخ مرتبط با آن بنویس.",
          "JEV همهٔ واژه‌ها را بر اساس ارتباط با سرنخ مرتب می‌کند؛ مرتبط‌ترین‌ها پایین می‌روند.",
          "هدف را وارد چهار ردیف پایین کن تا خودش و واژه‌های زیرش پاک شوند؛ نگذار فهرست به بالا برسد.",
          "واژه‌ای که روی بورد است یا قبلاً به‌عنوان سرنخ نوشته‌ای، پذیرفته نمی‌شود.",
        ],
      }
    : isAdjectiveRain
      ? {
          title: "راهنمای واژه‌جو",
          steps: [
            "واژهٔ نمایش‌داده‌شده را ببین.",
            "تا ۳۰ ثانیه، ۳ هم‌معنیِ دقیق برایش بنویس.",
            "واژه‌های پذیرفته‌شده سبز یا زرد می‌شوند؛ واژه‌های نامرتبط پذیرفته نمی‌شوند.",
          ],
        }
      : game.type === "ANIMAL"
        ? { title: "راهنمای حیوان‌جو", steps: ["نام یک حیوان را تایپ و از پیشنهادها انتخاب کن.", "عدد نمایش‌داده‌شده فاصلهٔ خویشاوندی در درخت جانوران است؛ عدد کمتر یعنی خویشاوندی نزدیک‌تر و شباهت ظاهری ملاک نیست.", "این فاصله لگاریتم اندازهٔ شاخهٔ مشترک است، نه تعداد گام‌های تکاملی؛ فقط ✓ یعنی جواب دقیق را پیدا کرده‌ای."] }
      : game.type === "IRAN_CITY"
        ? {
            title: "راهنمای شهرجو",
            steps: [
              "نام یک شهر ایران را تایپ و از پیشنهادها انتخاب کن.",
              "هر حدس یک جایگاه نزدیکی دارد؛ هرچه این عدد کمتر باشد، به شهر پنهان نزدیک‌تری.",
              "جایگاه نزدیکی ۲ نزدیک‌ترین شهرِ دیگر است؛ فقط علامت ✓ یعنی پاسخ را پیدا کرده‌ای.",
            ],
          }
        : {
            title: "راهنمای کشورجو",
            steps: [
              "نام یک کشور را تایپ و از پیشنهادها انتخاب کن.",
              "هر حدس یک جایگاه نزدیکی دارد؛ هرچه این عدد کمتر باشد، به کشور پنهان نزدیک‌تری.",
              "جایگاه نزدیکی ۲ نزدیک‌ترین کشورِ دیگر است؛ فقط علامت ✓ یعنی پاسخ را پیدا کرده‌ای.",
            ],
          };

  return (
    <section className={`play-screen ${isSemantris ? "semantris-mode" : ""}`}>
      <div className="play-heading">
        <button className="icon-button" onClick={onExit} aria-label="بازگشت">
          →
        </button>
        <div>
          <h1>
            <span aria-hidden="true">{meta.icon}</span> {meta.title}
          </h1>
        </div>
        <div className="play-actions">
          <button
            className="help-button"
            onClick={() => setShowHelp(true)}
            aria-label={`راهنمای ${meta.title}`}
          >
            ?
          </button>
          {isSemantris && (
            <button
              className="semantris-surrender"
              onClick={() => surrender()}
              disabled={busy}
            >
              تسلیم
            </button>
          )}
          <span
            className={`guess-count ${isAdjectiveRain && secondsLeft <= 10 ? "urgent" : ""}`}
          >
            {isAdjectiveRain
              ? `${secondsLeft.toLocaleString("fa-IR")} ثانیه`
              : `${game.guessesCount.toLocaleString("fa-IR")} حدس`}
          </span>
        </div>
      </div>
      {showHelp && (
        <div className="help-backdrop" onClick={closeHelp}>
          <div
            className="help-modal"
            role="dialog"
            aria-modal="true"
            aria-label={help.title}
            onClick={(event) => event.stopPropagation()}
          >
            <button className="help-close" disabled={helpSaving} onClick={closeHelp}>
              ×
            </button>
            <span>{meta.icon}</span>
            <h2>{help.title}</h2>
            <ol>
              {help.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <button
              className="primary help-done"
              onClick={closeHelp}
              disabled={helpSaving}
              autoFocus
            >
              {helpSaving ? "…" : isPhraseHunt && onboardingRequired ? "شروع کنیم" : "فهمیدم"}
            </button>
          </div>
        </div>
      )}
      {isPhraseHunt && game.challenge && (
        <div className="phrase-challenge-info">
          <div><b>چالش مشترک معناجو</b><span>{game.challenge.endsAt === "2026-10-18T19:30:00.000Z" ? "چالش بعدی امشب ساعت ۲۳:۰۰ · به وقت تهران" : "تعویض عبارت: ۱۰ شب · به وقت تهران"}</span></div>
          <strong dir="ltr">{[Math.floor(challengeSeconds / 3600), Math.floor(challengeSeconds / 60) % 60, challengeSeconds % 60].map(value => value.toLocaleString("fa-IR", { minimumIntegerDigits: 2 })).join(":")}</strong>
          <small>تا چالش بعدی</small>
          <button className="secondary" onClick={onLeaderboard}>جدول رتبه‌بندی</button>
        </div>
      )}
      {isPhraseHunt && (
        <div className="phrase-hunt-score">
          <span>بهترین امتیاز نزدیکی</span>
          <strong>{(game.bestScore || 0).toLocaleString("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} از ۱۰۰</strong>
        </div>
      )}
      {isAdjectiveRain && game.prompt && (
        <div className="adjective-prompt">
          <span>{game.prompt.emoji}</span>
          <small>
            {game.prompt.partOfSpeech || "صفت"} · تا تمام‌شدن زمان، ۳ هم‌معنی
            دقیق بنویس
          </small>
          <strong>{game.prompt.name}</strong>
          <p>فقط هم‌معنی یا نزدیک‌معنی واقعی پذیرفته می‌شود.</p>
        </div>
      )}
      {isSemantris && game.semantris && (
        <SemantrisBoard
          dropSeconds={dropSeconds}
          state={
            semantrisPreview
              ? {
                  ...game.semantris,
                  words: semantrisPreview.words,
                  targetWord: semantrisPreview.targetWord,
                }
              : game.semantris
          }
          removingRange={
            semantrisPreview?.phase === "removing" &&
            semantrisPreview.removeStartIndex !== null &&
            semantrisPreview.removeEndIndex !== null
              ? [
                  semantrisPreview.removeStartIndex,
                  semantrisPreview.removeEndIndex,
                ]
              : null
          }
        />
      )}
      {game.status === "ACTIVE" ? (
        <div className={`search-box ${isSemantris ? "semantris-input" : ""}`}>
          <div className="search-row">
            <input
              ref={isSemantris ? clueInputRef : undefined}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  submitGuess();
                }
              }}
              placeholder={meta.hint}
              autoComplete="off"
            />
            <button
              disabled={
                (!isAdjectiveRain && !isSemantris && !isPhraseHunt && !selected) ||
                ((isAdjectiveRain || isSemantris || isPhraseHunt) && !query.trim()) ||
                busy || (isPhraseHunt && Boolean(game.challenge) && challengeSeconds <= 0)
              }
              onClick={submitGuess}
            >
              {busy
                ? "…"
                : isSemantris
                  ? "بزن"
                  : isAdjectiveRain
                    ? "ثبت"
                    : "حدس"}
            </button>
          </div>
          {suggestions.length > 0 && (
            <div className="suggestions">
              {suggestions.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setSelected(item);
                    setQuery(item.name);
                    setSuggestions([]);
                  }}
                >
                  <span className="item-with-photo">
                    <ItemImage item={item} /> {item.name}
                  </span>
                  {(item.provinceName || item.detail) && <small>{item.provinceName || item.detail}</small>}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          className={`finish-card ${game.status === "WON" ? "won" : "gave-up"}`}
        >
          <span className="finish-icon">
            {game.status === "WON" ? "🎯" : "🏳️"}
          </span>
          <h2>
            {isSemantris
              ? "فهرست به بالای صفحه رسید"
              : game.status === "WON"
                ? isAdjectiveRain
                  ? "سه هم‌معنی پیدا کردی!"
                  : "پیداش کردی!"
                : isAdjectiveRain
                  ? "هم‌معنی‌های دیگر:"
                  : isPhraseHunt
                    ? "عبارت پنهان:"
                  : "پاسخ این بود:"}
          </h2>
          <strong>
            {isSemantris ? (
              `${game.semantris?.score.toLocaleString("fa-IR")} امتیاز`
            ) : isAdjectiveRain ? (
              game.prompt?.examples.join(" · ")
            ) : isPhraseHunt ? (
              game.target?.name
            ) : (
              <>
                {game.target?.emoji} {game.target?.name}
                {game.type === "IRAN_CITY" && game.target?.provinceName && <small> — {game.target.provinceName}</small>}
              </>
            )}
          </strong>
          {game.type === "ANIMAL" && <AnimalPortrait item={game.target} />}
          {game.type === "COUNTRY" && game.target?.description && (
            <p className="country-description">{game.target.description}</p>
          )}
          <p>
            {game.status === "WON"
              ? isAdjectiveRain
                ? `با ${game.guessesCount.toLocaleString("fa-IR")} تلاش به هدف رسیدی.`
                : `با ${game.guessesCount.toLocaleString("fa-IR")} حدس به جواب رسیدی.`
              : isPhraseHunt ? "بهترین امتیازت برای این چالش ثبت شد؛ منتظر چالش بعدی باش." : "بازی بعدی را از نو شروع کن."}
          </p>
          <div className="finish-actions">
            <button className="primary" onClick={onNew} disabled={isPhraseHunt && challengeSeconds > 0}>
              {isPhraseHunt ? "چالش بعدی" : "بازی بعدی"}
            </button>
            {game.status === "WON" && (
              <button className="secondary" onClick={share}>
                اشتراک نتیجه
              </button>
            )}
          </div>
        </div>
      )}
      <div className={`guess-head ${isSemantris ? "semantris-extra" : ""}`}>
        <b>
          {isSemantris
            ? "سرنخ‌های اخیر"
            : isAdjectiveRain
              ? "واژه‌های تو"
              : "حدس‌ها"}
        </b>
        {game.status === "ACTIVE" && !isPhraseHunt && (
          <button onClick={() => surrender()} disabled={busy}>
            تسلیم می‌شوم
          </button>
        )}
      </div>
      {isPhraseHunt && (
        <>
          <div className="phrase-result-notice" role="status" aria-live="polite" aria-atomic="true">
            {phraseResult && (
              <div className="phrase-result-card" key={phraseResult.sequence}>
                <div className="phrase-result-heading"><span className="phrase-result-symbol" aria-hidden="true">⌁</span><span>{phraseResult.repeated ? "قبلاً حدس زده‌ای" : "نتیجهٔ حدس تو"}</span></div>
                <div className="phrase-result-content">
                  <b>{phraseResult.guess.name}</b>
                  <div className="phrase-result-score"><strong>{phraseResult.guess.score.toLocaleString("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong><small>از ۱۰۰</small></div>
                </div>
                <div className="phrase-result-meter" aria-hidden="true"><i style={{ width: `${phraseResult.guess.score}%` }} /></div>
                <small className="phrase-result-caption">امتیاز نزدیکی به پاسخ</small>
              </div>
            )}
          </div>
          {!!game.phraseGuesses?.length && (
            <div className="phrase-history-controls">
              <label>ترتیب نمایش
                <select value={phraseOrder} onChange={event => setPhraseOrder(event.target.value as "score" | "recent")}>
                  <option value="score">بیشترین امتیاز</option>
                  <option value="recent">تازه‌ترین</option>
                </select>
              </label>
              <button className="secondary" disabled={busy || game.phraseGuesses.length <= 3} onClick={() => setHiddenPhraseIds(hiddenPhraseGuesses(game.phraseGuesses || []))}>خلوت‌کردن صفحه</button>
              {hiddenPhraseIds.size > 0 && <button className="secondary" onClick={() => setHiddenPhraseIds(new Set())}>نمایش همهٔ حدس‌ها</button>}
              {hiddenPhraseIds.size > 0 && <small>{hiddenPhraseIds.size.toLocaleString("fa-IR")} حدس پنهان است؛ تاریخچه و امتیازها حفظ شده‌اند.</small>}
            </div>
          )}
        </>
      )}
      {isPhraseHunt ? (
        (game.phraseGuesses || []).length ? (
          <div className="guess-list phrase-hunt-history">
            {sortedPhraseGuesses.map((guess) => (
              <div className={`guess-row ${rankColor(100 - guess.score, 100)}`} key={guess.id}>
                <div className="guess-name"><b>{guess.name}</b></div>
                <div className="rank-copy">
                  <small>امتیاز نزدیکی</small>
                  <strong>{guess.score.toLocaleString("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  <span>از ۱۰۰</span>
                </div>
                <div className="rank-bar"><i style={{ width: `${guess.score}%` }} /></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state"><span>⌁</span><p>اولین عبارت را حدس بزن؛ امتیاز نزدیکی راهنمایت می‌شود.</p></div>
        )
      ) : isSemantris && game.semantris ? (
        <div className="semantris-history semantris-extra">
          {game.semantris.clues.length ? (
            game.semantris.clues
              .slice()
              .reverse()
              .map((item) => (
                <div key={item.createdAt}>
                  <b>{item.word}</b>
                  <span>
                    هدف «{item.targetWord}» · رتبهٔ{" "}
                    {item.targetRank.toLocaleString("fa-IR")}{" "}
                    {item.removed
                      ? `· ${item.removed.toLocaleString("fa-IR")} پاک شد`
                      : ""}
                  </span>
                </div>
              ))
          ) : (
            <div className="empty-state">
              برای واژهٔ آبی یک سرنخ بنویس؛ JEV کل فهرست را مرتب می‌کند.
            </div>
          )}
        </div>
      ) : sortedGuesses.length === 0 ? (
        <div className="empty-state">
          <span>⌁</span>
          <p>
            {isAdjectiveRain
              ? "اولین هم‌معنی‌ای را که به ذهنت می‌رسد بنویس."
              : "اولین حدس را بزن."}
          </p>
        </div>
      ) : isAdjectiveRain ? (
        <div className="guess-list">
          {game.guesses.map((guess) => (
            <div
              className={`word-row ${guess.rank > 1 ? "direct" : guess.rank > 0 ? "accepted" : "rejected"}`}
              key={guess.id}
            >
              <b>{guess.name}{game.type === "IRAN_CITY" && guess.provinceName ? `، ${guess.provinceName}` : ""}</b>
              <span>
                {guess.rank > 1
                  ? "عالی"
                  : guess.rank > 0
                    ? "پذیرفته شد"
                    : "هم‌معنی نیست"}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="guess-list">
          {sortedGuesses.map((guess) => (
            <div
              className={`guess-row ${rankColor(guess.rank, game.totalItems)}`}
              key={guess.id}
            >
              <div className="guess-name">
                <ItemImage item={guess} />
                <b>{guess.name}</b>
              </div>
              <div className="rank-copy">
                <small>{game.type === "ANIMAL" ? "فاصلهٔ خویشاوندی" : "جایگاه نزدیکی"}</small>
                <strong>
                  {guess.rank === 0 ? "✓" : game.type === "ANIMAL" ? formatAnimalDistance(guess.distance) : guess.rank.toLocaleString("fa-IR")}
                </strong>
                <span>
                  {guess.rank === 0
                    ? "پاسخ درست"
                    : game.type === "ANIMAL" ? "کمتر یعنی نزدیک‌تر" : `از ${(game.totalItems).toLocaleString("fa-IR")}`}
                </span>
              </div>
              <div className="rank-bar">
                <i
                  style={{
                    width: `${guess.rank === 0 ? 100 : Math.max(4, 100 - ((guess.rank - 2) / Math.max(1, game.totalItems - 2)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {game.type === "ANIMAL" && <AnimalPhotoCreditsLink />}
    </section>
  );
}

function SemantrisBoard({
  state,
  removingRange,
  dropSeconds,
}: {
  state: NonNullable<Game["semantris"]>;
  removingRange: [number, number] | null;
  dropSeconds: number;
}) {
  const onboardingRemaining = Math.max(0, 3 - state.correctHits);
  const dangerStart = Math.max(0, state.words.length - 4);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const previousRects = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const current = new Map<string, DOMRect>();
    refs.current.forEach((element, word) =>
      current.set(word, element.getBoundingClientRect()),
    );
    current.forEach((rect, word) => {
      const previous = previousRects.current.get(word);
      const element = refs.current.get(word);
      if (previous && element) {
        const dy = previous.top - rect.top;
        if (Math.abs(dy) > 1)
          element.animate(
            [
              { transform: `translateY(${dy}px)` },
              { transform: "translateY(0)" },
            ],
            { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" },
          );
      }
    });
    previousRects.current = current;
  }, [state.words.join("|")]);
  return (
    <div className="semantris-board">
      <div className="semantris-score">
        <span>
          امتیاز <b>{state.score.toLocaleString("fa-IR")}</b>
        </span>
        <span className="semantris-drop">
          {onboardingRemaining ? (
            <>
              ورود خودکار پس از{" "}
              <b>{onboardingRemaining.toLocaleString("fa-IR")}</b> موفقیت
            </>
          ) : (
            <>
              واژهٔ بعدی <b>{dropSeconds.toLocaleString("fa-IR")}</b> ثانیه
            </>
          )}
        </span>
        <span>{state.cleared.toLocaleString("fa-IR")} پاک‌شده</span>
      </div>
      <div className="semantris-playfield">
        <div className="semantris-list">
          {state.words.map((word, index) => (
            <div
              ref={(element) => {
                if (element) refs.current.set(word, element);
                else refs.current.delete(word);
              }}
              key={word}
              className={`semantris-word ${word === state.targetWord ? "target" : ""} ${index >= dangerStart ? "danger" : ""} ${index === dangerStart ? "danger-start" : ""} ${removingRange !== null && index >= removingRange[0] && index <= removingRange[1] ? "removing" : ""}`}
            >
              <i>{word === state.targetWord ? "▶" : ""}</i>
              <span>{word}</span>
              {index === dangerStart && <small>ناحیهٔ حذف</small>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Leaderboard({
  initialType,
  initialChallenge = false,
  onOpenProfile,
  onBack,
}: {
  initialType: LeaderboardGameType;
  initialChallenge?: boolean;
  onOpenProfile: (userId: string) => void;
  onBack: () => void;
}) {
  const [period, setPeriod] = useState<"challenge" | "week" | "all">(initialChallenge || initialType === "PHRASE_HUNT" ? "challenge" : "week"),
    [mode, setMode] = useState<"effort" | "skill">("effort"),
    [type, setType] = useState<LeaderboardGameType>(initialType);
  const [board, setBoard] = useState<"practice" | "challenge" | "competitive">(initialType === "LETTER_DUEL" || initialType === "BRIDGE" ? "competitive" : initialChallenge || initialType === "PHRASE_HUNT" ? "challenge" : "practice");
  const [rows, setRows] = useState<LeaderRow[]>([]),
    [me, setMe] = useState<LeaderRow | null>(null),
    [loading, setLoading] = useState(true);
  const [challengeId, setChallengeId] = useState("");
  const [challenges, setChallenges] = useState<LeaderChallenge[]>([]);
  const [challenge, setChallenge] = useState<LeaderChallenge | null>(null);
  const [boardError, setBoardError] = useState(false);
  const requestId = useRef(0);
  const isPhraseHunt = type === "PHRASE_HUNT";
  const isCountryChallenge = (type === "COUNTRY" || type === "IRAN_CITY" || type === "ANIMAL") && board === "challenge" && period === "challenge";
  const hasChallenges = isPhraseHunt || type === "COUNTRY" || type === "IRAN_CITY" || type === "ANIMAL";
  const isSemantris = type === "SEMANTRIS",
    isDuel = type === "LETTER_DUEL", isBridge = type === "BRIDGE";
  const onlineIds = useOnlineUsers([...rows.map((row) => row.userId), me?.userId]);
  useEffect(() => {
    let active = true;
    const load = () => {
      const id = ++requestId.current;
      jsonFetch<{ rows: LeaderRow[]; me: LeaderRow | null; challenges?: LeaderChallenge[]; challenge?: LeaderChallenge }>(
        `/api/leaderboard?board=${board}&period=${board !== "challenge" && period === "challenge" ? "week" : period}&type=${type}&mode=${mode}${board === "challenge" && period === "challenge" && challengeId ? `&challengeId=${encodeURIComponent(challengeId)}` : ""}`,
      )
        .then((data) => {
          if (!active || id !== requestId.current) return;
          setRows(data.rows);
          setMe(data.me);
          setChallenges(data.challenges || []);
          setChallenge(data.challenge || null);
          setBoardError(false);
        })
        .catch(() => { if (active && id === requestId.current) setBoardError(true); })
        .finally(() => { if (active && id === requestId.current) setLoading(false); });
    };
    setLoading(true);
    setBoardError(false);
    setChallenge(null);
    load();
    const timer = (type === "SEMANTRIS" || type === "PHRASE_HUNT" || isCountryChallenge) ? window.setInterval(load, 20_000) : null;
    const onVisibility = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [board, period, type, mode, challengeId, isCountryChallenge]);
  return (
    <section>
      <div className="section-heading leaderboard-heading">
        <button className="icon-button" onClick={onBack} aria-label="بازگشت">→</button>
        <div>
          <small>رقابت واقعی</small>
          <h1>لیدربورد</h1>
        </div>
        <span>🏆</span>
      </div>
      <div className="leader-controls">
        <div className="leader-filter-group">
          <span className="leader-filter-label">بازی</span>
          <div className="leader-games">
            <button
              className={type === "IRAN_CITY" ? "active" : ""}
              onClick={() => { setType("IRAN_CITY"); setChallengeId(""); }}
            >
              شهرجو
            </button>
            <button
              className={type === "COUNTRY" ? "active" : ""}
              onClick={() => { setType("COUNTRY"); setChallengeId(""); }}
            >
              کشورجو
            </button>
            <button className={type === "ANIMAL" ? "active" : ""} onClick={() => { setType("ANIMAL"); setChallengeId(""); }}>حیوان‌جو</button>
            <button
              className={type === "PHRASE_HUNT" ? "active" : ""}
              onClick={() => { setType("PHRASE_HUNT"); setBoard("challenge"); setPeriod("challenge"); setChallengeId(""); }}
            >
              معناجو
            </button>
            <button
              className={isSemantris ? "active" : ""}
              onClick={() => { setType("SEMANTRIS"); setBoard("practice"); setChallengeId(""); if (period === "challenge") setPeriod("week"); }}
            >
              معناتریس
            </button>
            <button className={isBridge ? "active" : ""} onClick={() => { setType("BRIDGE"); setBoard("competitive"); setChallengeId(""); if (period === "challenge") setPeriod("week"); }}>پل‌جو</button>
            <button
              className={isDuel ? "active" : ""}
              onClick={() => { setType("LETTER_DUEL"); setBoard("competitive"); setChallengeId(""); if (period === "challenge") setPeriod("week"); }}
            >
              دوحرف
            </button>
          </div>
        </div>
        <div className="leader-filter-group">
          <span className="leader-filter-label">حالت</span>
          <div className="leader-toggle leader-mode-toggle">
            {!isPhraseHunt && !isDuel && !isBridge && <button className={board === "practice" ? "active" : ""} onClick={() => { setBoard("practice"); setPeriod("week"); }}>تمرین</button>}
            {hasChallenges && <button className={board === "challenge" ? "active" : ""} onClick={() => { setBoard("challenge"); setPeriod("challenge"); }}>چالش</button>}
            {(type === "COUNTRY" || type === "IRAN_CITY" || type === "ANIMAL" || isDuel || isBridge) && <button className={board === "competitive" ? "active" : ""} onClick={() => setBoard("competitive")}>رقابتی</button>}
          </div>
        </div>
        {board === "practice" && (
        <div className="leader-filter-group">
          <span className="leader-filter-label">رتبه‌بندی</span>
          <div className="leader-toggle">
            <button
              className={mode === "effort" ? "active" : ""}
              onClick={() => setMode("effort")}
            >
              {isSemantris ? "پرامتیازترین‌ها" : "پرتلاش‌ترین‌ها"}
            </button>
            <button
              className={mode === "skill" ? "active" : ""}
              onClick={() => setMode("skill")}
            >
              ماهرترین‌ها
            </button>
          </div>
        </div>
        )}
        {board !== "competitive" && <div className="leader-filter-group">
          <span className="leader-filter-label">{board === "challenge" ? "نمایش نتایج" : "بازهٔ زمانی"}</span>
          <div className={board === "challenge" ? "leader-toggle leader-three-tabs" : "leader-toggle"}>
            {board === "challenge" && <button className={period === "challenge" ? "active" : ""} onClick={() => setPeriod("challenge")}>انتخاب چالش</button>}

            <button
              className={period === "week" ? "active" : ""}
              onClick={() => setPeriod("week")}
            >
              این هفته
            </button>
            <button
              className={period === "all" ? "active" : ""}
              onClick={() => setPeriod("all")}
            >
              همهٔ دوران
            </button>
          </div>
        </div>}
      </div>
      {hasChallenges && board === "challenge" && period === "challenge" && <div className="leader-challenge-picker">
        <label htmlFor="leader-challenge">انتخاب چالش</label>
        <select id="leader-challenge" value={challengeId || challenge?.id || ""} onChange={e => setChallengeId(e.target.value)}>
          {challenges.map(c => <option key={c.id} value={c.id}>{new Date(c.startsAt).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} · {c.ended ? "پایان‌یافته" : "در حال برگزاری"}</option>)}
        </select>
        {challenge && <p>{challenge.ended ? `${isCountryChallenge ? type === "ANIMAL" ? "حیوان هدف" : type === "IRAN_CITY" ? "شهر هدف" : "کشور هدف" : "عبارت هدف"}: ${challenge.target || "—"}` : isCountryChallenge ? type === "ANIMAL" ? "فاصلهٔ خویشاوندی و تعداد حدس‌ها نمایش داده می‌شوند؛ نام حدس‌ها پس از پایان چالش آشکار می‌شود." : "جایگاه نزدیکی و تعداد حدس‌ها نمایش داده می‌شوند؛ نام حدس‌ها پس از پایان چالش آشکار می‌شود." : "بهترین حدس‌ها پس از پایان چالش آشکار می‌شوند."}</p>}
        <small>{isCountryChallenge ? type === "ANIMAL" ? "حل‌کنندگان با حدس کمتر و سپس زمان حل؛ بقیه با فاصلهٔ خویشاوندی کمتر و سپس زمان رسیدن به آن" : "حل‌کنندگان با حدس کمتر و سپس زمان حل؛ بقیه با جایگاه نزدیکی کمتر و سپس زمان رسیدن به آن" : "امتیاز بیشتر؛ در امتیاز برابر، زمان زودترِ رسیدن به آن امتیاز"}</small>
      </div>}
      {isPhraseHunt && period !== "challenge" && <p className="board-note">مجموع بهترین امتیاز هر چالش · امتیاز چالش جاری هم حساب می‌شود · هفته از شنبه به وقت تهران</p>}
      {board === "practice" && !isPhraseHunt && mode === "skill" && (
        <p className="board-note">
          {isDuel
            ? "نرخ برد = دورهای برده ÷ همهٔ دورها · حداقل ۱۰ دور"
            : isSemantris
              ? "امتیاز مهارت = بالاترین امتیاز ثبت‌شده در یک بازی."
              : "امتیاز مهارت = مجموع حدس‌های بازی‌های تمام‌شده ÷ تعداد بردها · حداقل ۳ برد"}
        </p>
      )}
      {board === "challenge" && !isPhraseHunt && period !== "challenge" && <p className="board-note">تعداد چالش‌های حل‌شده؛ سپس میانگین حدس کمتر در حل‌ها و میانگین {type === "ANIMAL" ? "بهترین فاصلهٔ خویشاوندی کمتر" : "بهترین جایگاه نزدیکی کمتر"} · هفته از شنبه به وقت تهران</p>}
      {board === "competitive" && <p className="board-note">امتیاز Elo · شروع از ۱۰۰۰ · همهٔ مسابقه‌های دونفره امتیازدارند</p>}
      {boardError ? <div className="empty-state">دریافت جدول ممکن نشد؛ دوباره تلاش کن.</div> : loading ? (
        <div className="empty-state">در حال محاسبه رتبه‌ها…</div>
      ) : rows.length === 0 ? (
        <div className="empty-state">
          {board === "practice" && isDuel && mode === "skill"
            ? "هنوز کسی در این بازه به ۱۰ دور نرسیده."
            : "هنوز نتیجه‌ای برای این جدول ثبت نشده."}
        </div>
      ) : (
        <div className="leader-list">
          {rows.map((row) => (
            <LeaderRowView
              key={row.userId}
              row={row}
              mode={mode}
              phraseHunt={isPhraseHunt}
              semantris={isSemantris}
              duel={isDuel}
              countryChallenge={isCountryChallenge}
              online={onlineIds.has(row.userId)}
              onOpenProfile={onOpenProfile}
            />
          ))}
        </div>
      )}
      {me && me.rank > 50 && (
        <div className="my-rank">
          <small>جایگاه تو</small>
          <LeaderRowView
            row={me}
            mode={mode}
            phraseHunt={isPhraseHunt}
            semantris={isSemantris}
            duel={isDuel}
            countryChallenge={isCountryChallenge}
            online={onlineIds.has(me.userId)}
            onOpenProfile={onOpenProfile}
          />
        </div>
      )}
    </section>
  );
}
function LeaderRowView({
  row,
  mode = "effort",
  phraseHunt = false,
  semantris = false,
  duel = false,
  countryChallenge = false,
  online = false,
  onOpenProfile,
}: {
  row: LeaderRow;
  mode?: "effort" | "skill";
  phraseHunt?: boolean;
  semantris?: boolean;
  duel?: boolean;
  countryChallenge?: boolean;
  online?: boolean;
  onOpenProfile: (userId: string) => void;
}) {
  const score = duel
    ? mode === "effort"
      ? row.rounds || 0
      : (row.winRate || 0) * 100
    : countryChallenge
      ? row.challengeSolved ? row.guessCount || 0 : row.bestScore ?? Number.MAX_SAFE_INTEGER
    : mode === "effort"
      ? (row.totalScore ?? row.averageGuesses)
      : (row.bestScore ?? row.averageGuesses);
  const detail = row.challengeTotal ? `${(row.games || 0).toLocaleString("fa-IR")} چالش · ${row.wins ? `میانگین ${row.averageGuesses.toLocaleString("fa-IR")} حدس در حل‌ها` : "هنوز چالشی حل نشده"}` : row.rating !== undefined ? `${(row.games || 0).toLocaleString("fa-IR")} مسابقه · ${row.wins.toLocaleString("fa-IR")} برد · ${(row.losses || 0).toLocaleString("fa-IR")} باخت · ${(row.draws || 0).toLocaleString("fa-IR")} مساوی` : countryChallenge ? row.challengeSolved ? `${(row.guessCount || 0).toLocaleString("fa-IR")} حدس تا حل` : row.bestScore == null ? "هنوز حدسی ثبت نکرده" : `${row.scoreType === "animal-distance" ? "بهترین فاصلهٔ خویشاوندی" : "بهترین جایگاه نزدیکی"} ${row.bestScore.toLocaleString("fa-IR", { maximumFractionDigits: row.scoreType === "animal-distance" ? 2 : 0 })} · ${(row.guessCount || 0).toLocaleString("fa-IR")} حدس` : phraseHunt ? row.guessCount !== undefined ? `${row.guessCount.toLocaleString("fa-IR")} حدس` : `${(row.games || 0).toLocaleString("fa-IR")} چالش` : duel
    ? `${row.wins.toLocaleString("fa-IR")} برد · ${(row.losses || 0).toLocaleString("fa-IR")} باخت · ${(row.draws || 0).toLocaleString("fa-IR")} مساوی`
    : semantris
      ? mode === "effort"
        ? row.wins.toLocaleString("fa-IR") + " بازی"
        : "مجموع " + (row.totalScore || 0).toLocaleString("fa-IR") + " امتیاز"
      : mode === "skill"
        ? row.wins.toLocaleString("fa-IR") + " برد"
        : "میانگین " + row.averageGuesses.toLocaleString("fa-IR") + " حدس";
  const value = row.challengeTotal ? row.wins.toLocaleString("fa-IR") : row.rating !== undefined ? row.rating.toLocaleString("fa-IR") : countryChallenge ? row.challengeSolved ? (row.guessCount || 0).toLocaleString("fa-IR") : row.bestScore == null ? "—" : row.bestScore.toLocaleString("fa-IR", { maximumFractionDigits: row.scoreType === "animal-distance" ? 2 : 0 }) : phraseHunt ? (row.totalScore || 0).toLocaleString("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : duel
    ? mode === "skill"
      ? score.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) + "٪"
      : score.toLocaleString("fa-IR")
    : semantris
      ? score.toLocaleString("fa-IR")
      : mode === "skill"
        ? row.averageGuesses.toLocaleString("fa-IR")
        : row.wins.toLocaleString("fa-IR");
  return (
    <div className={`leader-row ${row.isMe ? "me" : ""}`}>
      <span className="leader-rank">
        {row.rank <= 3
          ? ["🥇", "🥈", "🥉"][row.rank - 1]
          : row.rank.toLocaleString("fa-IR")}
      </span>
      <div className="leader-name">
        <div className="leader-person">
          <button
            className="leader-avatar-button"
            onClick={() => onOpenProfile(row.userId)}
            aria-label={`نمایش پروفایل ${row.displayName}`}
          >
            <OnlineAvatar online={online}>
              {row.photoUrl ? <img src={avatarImageUrl(row.userId, row.photoUrl) || ""} alt="" /> : <span className="mini-avatar">👤</span>}
            </OnlineAvatar>
          </button>
          <button
            className="leader-name-button"
            onClick={() => onOpenProfile(row.userId)}
          >
            {row.displayName}
          </button>
        </div>
        <small>{detail}</small>
        {row.bestGuess && <p className="leader-best-guess">{row.bestGuess}</p>}
      </div>
      <div className="leader-wins">
        <strong>{value}</strong>
        <small>
          {row.challengeTotal ? "چالش حل‌شده" : row.rating !== undefined ? "Elo" : countryChallenge ? row.challengeSolved ? "حدس" : row.scoreType === "animal-distance" ? "فاصله" : "جایگاه نزدیکی" : phraseHunt ? row.guessCount !== undefined ? "امتیاز" : "مجموع امتیاز" : duel
            ? mode === "skill"
              ? "نرخ برد"
              : "دور"
            : semantris
              ? "امتیاز"
              : mode === "skill"
                ? "میانگین حدس"
                : "برد"}
        </small>
      </div>
    </div>
  );
}

function PublicProfileOverlay({
  userId,
  onInvite,
  inviteBusy,
  onClose,
}: {
  userId: string;
  onInvite: (id: string) => void;
  inviteBusy: boolean;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const onlineIds = useOnlineUsers([userId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setProfile(null);
    fetch(`${BASE_PATH}/api/users/${encodeURIComponent(userId)}/profile`,
      sessionRequest({ signal: controller.signal }),
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "نمایش پروفایل ممکن نشد");
        return data as PublicProfile;
      })
      .then((data) => setProfile(data))
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : "ارتباط با سرور برقرار نشد");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, userId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const message = () => {
    const username = profile?.user.username?.replace(/^@/, "");
    if (!username) return;
    const link = `https://t.me/${encodeURIComponent(username)}`;
    const tg = telegram();
    if (tg?.openTelegramLink) tg.openTelegramLink(link);
    else window.open(link, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="profile-overlay" role="dialog" aria-modal="true" aria-label="پروفایل بازیکن">
      <section className="profile-panel">
        <div className="play-heading profile-heading">
          <button className="icon-button" onClick={onClose} aria-label="بازگشت">→</button>
          <div><small>بازیکن Anti AI Games</small><h1>پروفایل</h1></div>
        </div>
        {loading ? (
          <div className="empty-state">در حال دریافت پروفایل…</div>
        ) : error ? (
          <div className="profile-error">
            <p>{error}</p>
            <button className="secondary" onClick={() => setAttempt((value) => value + 1)}>تلاش دوباره</button>
          </div>
        ) : profile ? (
          <>
            <div className="profile-identity">
              <OnlineAvatar online={onlineIds.has(profile.user.id)} className="profile-online-avatar">
                {profile.user.photoUrl ? <img src={avatarImageUrl(profile.user.id, profile.user.photoUrl) || ""} alt="" /> : <span className="profile-avatar-fallback">👤</span>}
              </OnlineAvatar>
              <h2>{profile.user.displayName}</h2>
              <span>{profile.user.username ? `@${profile.user.username.replace(/^@/, "")}` : "نام کاربری نمایش داده نمی‌شود"}</span>
              {!profile.user.isMe && <button className="secondary" disabled={inviteBusy || profile.user.acceptsGameInvites === false || !onlineIds.has(profile.user.id)} onClick={() => onInvite(profile.user.id)}>{!onlineIds.has(profile.user.id) ? "آفلاین" : profile.user.acceptsGameInvites === false ? "دعوت غیرفعال" : "دعوت به بازی"}</button>}
              {!profile.user.isMe && (
                profile.user.username ? (
                  <button className="primary profile-message-button" onClick={message}>پیام دادن در تلگرام</button>
                ) : (
                  <button className="secondary profile-message-button" disabled>نام کاربری تلگرام نمایش داده نمی‌شود</button>
                )
              )}
            </div>
            {profile.user.isMe && <section className="profile-privacy">
              <label className="invite-preference"><input type="checkbox" checked={profile.user.announcementsEnabled ?? false} disabled={privacyBusy} onChange={async event => {
                const announcementsEnabled = event.target.checked;
                setPrivacyBusy(true);
                try {
                  await jsonFetch("/api/account/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ announcementsEnabled }) });
                  setAttempt(value => value + 1);
                } catch (error) { setError(error instanceof Error ? error.message : "ذخیره تنظیمات انجام نشد"); }
                finally { setPrivacyBusy(false); }
              }} />دریافت اعلان چالش‌ها و خبرهای بازی در بات</label>
              <p>با خاموش‌کردن این گزینه، اعلان‌های عمومی قطع می‌شوند. پاسخ دستورهای خودت و پیام‌های مسابقه‌ای که واردش شده‌ای همچنان فعال‌اند.</p>

              <label className="invite-preference"><input type="checkbox" checked={profile.user.showUsername ?? true} disabled={privacyBusy} onChange={async event => {
                const showUsername = event.target.checked;
                setPrivacyBusy(true);
                try {
                  await jsonFetch("/api/account/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showUsername }) });
                  setAttempt(value => value + 1);
                } catch { setError("ذخیرهٔ تنظیم انجام نشد؛ دوباره تلاش کن"); }
                finally { setPrivacyBusy(false); }
              }} />نمایش نام کاربری تلگرام به دیگران</label>
              <p>اگر خاموش باشد، نام کاربری‌ات در پروفایل، بازی‌ها، رتبه‌ها، جست‌وجوی نام کاربری و پیام‌های بعدی اعلام نتایج بات نمایش داده نمی‌شود؛ به‌جایش نامت را نشان می‌دهیم.</p>
              <small>نام و عکس فعلی‌ات همچنان دیده می‌شوند و دعوت به بازی فعال می‌ماند. پیام‌های قبلاً ارسال‌شده تغییر نمی‌کنند.</small>
            </section>}
            <h2 className="profile-section-title">آمار بازی‌ها</h2>
            <div className="profile-stats-grid">
              <ProfileStatCard title="🇮🇷 شهرجو">
                <ProfileStat label="بازی تمام‌شده" value={profile.stats.geography.IRAN_CITY.total} />
                <ProfileStat label="برد" value={profile.stats.geography.IRAN_CITY.wins} />
                <ProfileStat label="تسلیم" value={profile.stats.geography.IRAN_CITY.surrendered} />
                <ProfileStat label="میانگین حدس در برد" value={profile.stats.geography.IRAN_CITY.averageGuesses} />
                <ProfileStat label="کمترین حدس برای برد" value={profile.stats.geography.IRAN_CITY.bestGame} />
              </ProfileStatCard>
              <ProfileStatCard title="🌍 کشورجو">
                <ProfileStat label="بازی تمام‌شده" value={profile.stats.geography.COUNTRY.total} />
                <ProfileStat label="برد" value={profile.stats.geography.COUNTRY.wins} />
                <ProfileStat label="تسلیم" value={profile.stats.geography.COUNTRY.surrendered} />
                <ProfileStat label="میانگین حدس در برد" value={profile.stats.geography.COUNTRY.averageGuesses} />
                <ProfileStat label="کمترین حدس برای برد" value={profile.stats.geography.COUNTRY.bestGame} />
              </ProfileStatCard>
              <ProfileStatCard title="🐾 حیوان‌جو">
                <ProfileStat label="بازی تمام‌شده" value={profile.stats.geography.ANIMAL.total} />
                <ProfileStat label="برد" value={profile.stats.geography.ANIMAL.wins} />
                <ProfileStat label="تسلیم" value={profile.stats.geography.ANIMAL.surrendered} />
                <ProfileStat label="میانگین حدس در برد" value={profile.stats.geography.ANIMAL.averageGuesses} />
                <ProfileStat label="کمترین حدس برای برد" value={profile.stats.geography.ANIMAL.bestGame} />
              </ProfileStatCard>
              <ProfileStatCard title="▦ معناتریس">
                <ProfileStat label="بازی‌ها" value={profile.stats.semantris.games} />
                <ProfileStat label="مجموع امتیاز" value={profile.stats.semantris.totalScore} />
                <ProfileStat label="بهترین امتیاز" value={profile.stats.semantris.bestScore} />
              </ProfileStatCard>
              <ProfileStatCard title="💭 معناجو">
                <ProfileStat label="بازی تمام‌شده" value={profile.stats.phraseHunt.games} />
                <ProfileStat label="برد" value={profile.stats.phraseHunt.wins} />
                <ProfileStat label="بهترین امتیاز نزدیکی" value={profile.stats.phraseHunt.bestScore === null ? null : profile.stats.phraseHunt.bestScore.toLocaleString("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} />
              </ProfileStatCard>
              <ProfileStatCard title="🔤 دوحرف">
                <ProfileStat label="دورهای تمام‌شده" value={profile.stats.letterDuel.rounds} />
                <ProfileStat label="برد" value={profile.stats.letterDuel.wins} />
                <ProfileStat label="باخت" value={profile.stats.letterDuel.losses} />
                <ProfileStat label="مساوی" value={profile.stats.letterDuel.draws} />
                <ProfileStat label="درصد برد" value={profile.stats.letterDuel.winRate === null ? null : `${(profile.stats.letterDuel.winRate * 100).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪`} />
              </ProfileStatCard>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}

function ProfileStatCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return <section className="profile-stat-card"><h3>{title}</h3><div>{children}</div></section>;
}

function ProfileStat({ label, value }: { label: string; value: number | string | null }) {
  return <div className="profile-stat-row"><span>{label}</span><b>{value === null ? "—" : typeof value === "number" ? value.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) : value}</b></div>;
}
function BottomNav({
  invitationCount,
  active,
  onChange,
}: {
  invitationCount: number;
  active: Screen;
  onChange: (screen: Screen) => void;
}) {
  return (
    <nav className="bottom-nav">
      <button
        className={active === "home" ? "active" : ""}
        onClick={() => onChange("home")}
      >
        <span>⌂</span>بازی‌ها
      </button>
      <button
        className={active === "leaderboard" ? "active" : ""}
        onClick={() => onChange("leaderboard")}
      >
        <span>♛</span>رتبه‌ها
      </button>
      <button className={active === "players" ? "active" : ""} onClick={() => onChange("players")}><span>♙</span>بازیکن‌ها {invitationCount > 0 && <b className="invite-badge">{invitationCount.toLocaleString("fa-IR")}</b>}</button>
    </nav>
  );
}
