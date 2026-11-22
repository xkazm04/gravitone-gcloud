"use client";

// THE CONVERSATION DRIVERS (spark audio-agent-studio). Two rooms, one stage:
//   LiveRoom     stage S2, the default. A send composes a user turn (./turns.ts) and files it with
//                the `say` Server Action as an `audio.say` event; the outside agent answers with an
//                `audio.turn` event, and the page's live feed (./StudioHost.tsx) re-reads the
//                server so the answer appears with no reload. "Thinking" = the conversation's
//                newest event is the person's (or a send is on its way).
//   FixtureRoom  `&source=fixture` and the tests: the scripted session up to a cursor; a send is
//                answered only when the script's next user turn says it (./conversation.ts).
// Both hand the same Stage the shown turns, and Stage owns the one transport, the dispatch
// (`local` kinds to the transport, `agent` kinds to the room's send) and the dock.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { STUDIO_ACTION_GOES } from "@gt/domain/audio.studio.kinds";
import { Dock } from "@gt/ui/components/dock/Dock.tsx";
import { useMix } from "@gt/ui/components/audio/useMix.ts";

import { answers, NO_ANSWER, OFFLINE_LINE, openingCursor, replyCursor, THINK_MS, visibleTurn } from "./conversation.ts";
import { dockStateOf, WAITING_LINE } from "./live.ts";
import { soundOf } from "./press.ts";
import { newestVersion, sunoVersions } from "./suno.ts";
import { askOf, keptMix, mixChanges, mixText, newestStems, newTurnId, userTurn, type UserAsk } from "./turns.ts";
import type { StudioTakeFacts, StudioTasteLine, SunoDownloadQuote, TasteLean } from "@gt/domain/audio.suno";
import type { SongPage, SunoConnection } from "@gt/ui/components/suno/SunoPicker.tsx";
import type { VerdictSend } from "@gt/ui/components/suno/VerdictBar.tsx";

import type { Dispatch, ParsedTurn, RefusedTurn, StudioSource, SunoHost, VariantProps } from "./types.ts";
import { uploadTake } from "./upload.ts";
import { STUDIO_VIEW } from "./variants.ts";
import s from "./studio.module.css";

export type HostSessionData = {
  readonly id: string;
  readonly title: string;
  readonly turns: readonly ParsedTurn[];
  readonly refused?: readonly RefusedTurn[];
  readonly lastFrom?: "user" | "agent";
};

type Filed = { readonly ok: true; readonly value: { readonly session: string } } | { readonly ok: false; readonly error: { readonly error: string } };
type Answered<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: { readonly error: string } };
/** The Server Actions the live room calls (../_live/acts.ts, ../_live/sunoActs.ts), injected so the room stays testable. */
export type StudioActs = {
  readonly say: (input: { readonly session: string; readonly turn: unknown }) => Promise<Filed>;
  readonly newSession: () => Promise<Filed>;
  readonly listen: (input: { readonly takeId: string }) => Promise<Answered<StudioTakeFacts>>;
  readonly keepTaste: (input: { readonly line: string; readonly lean: TasteLean; readonly session?: string; readonly turn?: string }) => Promise<Answered<readonly StudioTasteLine[]>>;
  readonly dropTaste: (input: { readonly line: string }) => Promise<Answered<readonly StudioTasteLine[]>>;
  /** Spark suno-api (../_live/sunoActs.ts). */
  readonly pullSunoTake: (input: { readonly session: string; readonly clipId: string; readonly promptId?: string; readonly clip?: "a" | "b"; readonly confirm?: boolean }) => Promise<Answered<{ readonly facts: StudioTakeFacts; readonly readRefused?: string } | { readonly quote: SunoDownloadQuote }>>;
  readonly readSunoTake: (input: { readonly takeId: string }) => Promise<Answered<StudioTakeFacts>>;
  readonly sunoLibrary: (input: { readonly query?: string; readonly cursor?: string }) => Promise<Answered<SongPage>>;
};

/** Where Suno's sign-in starts (app/api/suno/connect/route.ts): a navigation, so the not-connected chip is a link. */
export const SUNO_CONNECT_HREF = "/api/suno/connect";

/** What a room hands the stage for Suno: facts and taste from the read, and the presses that are not a message. */
type SunoOps = Omit<SunoHost, "sendVerdict" | "connection"> & { readonly upload: (file: File, promptId?: string, clip?: "a" | "b") => Promise<{ readonly takeId: string } | string> };

type Talk = {
  readonly turns: readonly ParsedTurn[];
  readonly cursor: number;
  readonly thinking: boolean;
  readonly notice: string | null;
  readonly setNotice: (n: string | null) => void;
  /** Send the person's ask; resolves true when it went (the dock then clears its draft). */
  readonly send: (ask: UserAsk) => Promise<boolean>;
  /** Spark audio-compose-unify: file a suno.com mp3 as a take and say so in the thread; null when both went, else
   *  the refusal in words. A fresh studio has no conversation yet, so the live room names one first. */
  readonly bring: (file: File) => Promise<string | null>;
};

type RoomProps = {
  readonly session: HostSessionData;
  readonly offline: boolean;
  readonly presence: "listening" | "nobody";
  readonly renders: "ready" | "missing";
  /** Spark suno-advisor: the read's take facts and taste. */
  readonly takes: Readonly<Record<string, StudioTakeFacts>>;
  readonly taste: readonly StudioTasteLine[];
  /** Spark suno-api: whether this machine holds a Suno grant (read on the server, no network). */
  readonly connection: SunoConnection;
  /** The desk's overview (design baseline P4): drawn where the conversation would be; the dock stays. */
  readonly cover?: ReactNode;
  /** Called once a message the dock sent has gone (the overview moves into compose with it). */
  readonly afterSend?: () => void;
};

const words = (r: { readonly ok: true } | { readonly ok: false; readonly error: { readonly error: string } }): string | null => (r.ok ? null : r.error.error);

export function LiveRoom({ acts, onSession, ...room }: RoomProps & { readonly acts: StudioActs; readonly onSession: (id: string) => void }) {
  const router = useRouter();
  const { session, offline } = room;
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const turns = session.turns;
  // A send is on its way until the page's read holds it; then the conversation's own newest event says.
  const thinking = busy || (sent !== null && !turns.some((t) => t.turn.id === sent)) || session.lastFrom === "user";
  // `named`: the conversation a take was just filed under (bring, below), so the message joins it rather than
  // naming a second one.
  const send = useCallback(
    async (ask: UserAsk, named?: string): Promise<boolean> => {
      if (offline) {
        setNotice(OFFLINE_LINE);
        return false;
      }
      if (busy || ask.text.trim() === "") return false;
      setBusy(true);
      setNotice(null);
      try {
        let id = named ?? session.id;
        if (id === "") {
          const made = await acts.newSession();
          if (!made.ok) {
            setNotice(`That was not sent: ${made.error.error}`);
            return false;
          }
          id = made.value.session;
        }
        const now = Date.now();
        const turnId = newTurnId(now);
        const r = await acts.say({ session: id, turn: userTurn(ask, turnId, turns.length, new Date(now).toISOString()) });
        if (!r.ok) {
          setNotice(`That was not sent: ${r.error.error}`);
          return false;
        }
        setSent(turnId);
        if (id !== session.id) onSession(id);
        else router.refresh();
        return true;
      } finally {
        setBusy(false);
      }
    },
    [acts, busy, offline, onSession, router, session.id, turns.length],
  );
  // The take route holds a take to the conversation it came in through (../take/route.ts `session`), and a fresh
  // studio's is "" until its first send names one: so a take brought first names the conversation itself, files the
  // take under it, and the message about it goes into that same conversation.
  const bring = useCallback(
    async (file: File): Promise<string | null> => {
      if (offline) return OFFLINE_LINE;
      let id = session.id;
      if (id === "") {
        const made = await acts.newSession();
        if (!made.ok) return `the take was not filed: ${made.error.error}`;
        id = made.value.session;
      }
      const up = await uploadTake({ file, session: id });
      if (!up.ok) return up.error;
      const went = await send({ text: `I brought a Suno take: ${file.name}`, takeId: up.takeId }, id);
      return went ? null : "the take was filed but the message was not sent";
    },
    [acts, offline, send, session.id],
  );
  const talk: Talk = { turns, cursor: turns.length, thinking, notice, setNotice, send, bring };
  const suno: SunoOps = {
    takes: room.takes,
    taste: room.taste,
    listen: async (takeId) => {
      const r = await acts.listen({ takeId });
      if (r.ok) router.refresh();
      return words(r);
    },
    keepTaste: async (row, turnId) => {
      const r = await acts.keepTaste({ ...row, session: session.id, ...(turnId !== undefined ? { turn: turnId } : {}) });
      if (r.ok) router.refresh();
      return words(r);
    },
    dropTaste: async (line) => {
      const r = await acts.dropTaste({ line });
      if (r.ok) router.refresh();
      return words(r);
    },
    upload: async (file, promptId, clip) => {
      const r = await uploadTake({ file, session: session.id, ...(promptId !== undefined ? { promptId } : {}), ...(clip !== undefined ? { clip } : {}) });
      return r.ok ? { takeId: r.takeId } : r.error;
    },
    library: async (q) => {
      const r = await acts.sunoLibrary(q);
      return r.ok ? r.value : r.error.error;
    },
    pull: async (clipId, promptId, clip, confirm) => {
      const r = await acts.pullSunoTake({ session: session.id, clipId, promptId, ...(clip !== undefined ? { clip } : {}), ...(confirm === true ? { confirm } : {}) });
      if (!r.ok) return r.error.error;
      if ("quote" in r.value) return r.value.quote;
      // The take is filed either way; a read Suno refused is said, and its column's `read` asks again.
      if (r.value.readRefused !== undefined) setNotice(`Suno did not read ${r.value.facts.name}: ${r.value.readRefused}`);
      return { takeId: r.value.facts.takeId, name: r.value.facts.name };
    },
    read: async (takeId) => {
      const r = await acts.readSunoTake({ takeId });
      if (r.ok) router.refresh();
      return words(r);
    },
  };
  return <Stage {...room} source="live" talk={talk} suno={suno} />;
}

export function FixtureRoom(room: RoomProps) {
  const all = room.session.turns;
  const [cursor, setCursor] = useState(() => openingCursor(all));
  const [thinking, setThinking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const send = useCallback(
    async (ask: UserAsk): Promise<boolean> => {
      if (room.offline) {
        setNotice(OFFLINE_LINE);
        return false;
      }
      if (thinking) return false;
      const heard = ask.verdict !== undefined ? answersVerdict(all, cursor, ask.verdict.promptId) : answers(all, cursor, ask.action !== undefined ? { action: ask.action } : { text: ask.text });
      if (ask.mix !== undefined || !heard) {
        setNotice(NO_ANSWER);
        return false;
      }
      const asked = cursor + 1;
      setCursor(asked);
      setNotice(null);
      setThinking(true);
      timer.current = setTimeout(() => {
        setCursor(replyCursor(all, asked));
        setThinking(false);
      }, THINK_MS);
      return true;
    },
    [all, cursor, room.offline, thinking],
  );
  const turns = useMemo(() => all.slice(0, cursor), [all, cursor]);
  // The scripted sessions file nothing: a press that would write answers in words (WP3 may script more).
  const scripted = async (): Promise<string | null> => "the scripted session keeps nothing";
  const suno: SunoOps = {
    takes: room.takes,
    taste: room.taste,
    listen: scripted,
    keepTaste: scripted,
    dropTaste: scripted,
    read: scripted,
    upload: async () => "the scripted session takes no upload",
    library: async () => "the scripted session reads no suno library",
    pull: async () => "the scripted session pulls nothing from suno",
  };
  const bring = async (): Promise<string | null> => "the scripted session takes no upload";
  return <Stage {...room} source="fixture" talk={{ turns, cursor, thinking, notice, setNotice, send, bring }} suno={suno} />;
}

/** A scripted verdict is answered when the script's next turn is the person's verdict on the same
 *  prompt - whatever its words, chips or file (the script already holds what it says). */
function answersVerdict(turns: readonly ParsedTurn[], cursor: number, promptId: string): boolean {
  const next = turns[cursor]?.turn;
  return next !== undefined && next.from === "user" && next.verdict?.promptId === promptId;
}

function Stage({ session, offline, presence, renders, source, talk, suno, connection, cover, afterSend }: RoomProps & { readonly source: StudioSource; readonly talk: Talk; readonly suno: SunoOps }) {
  const [draft, setDraft] = useState("");
  const transport = useMix();
  const { turns, send, setNotice, bring } = talk;
  const visible = visibleTurn(turns, turns.length);

  const { toggle, setMix, mixOf } = transport;
  const dispatch = useCallback<Dispatch>(
    (a, turnId) => {
      if (STUDIO_ACTION_GOES[a.kind] === "agent") {
        void send(askOf(a));
        return;
      }
      if (a.kind === "play" || a.kind === "hear") {
        const turn = turnId === undefined ? visible?.turn : turns.find((t) => t.turn.id === turnId)?.turn;
        const sound = turn === undefined ? null : soundOf(turn, a);
        if (sound === null) setNotice("That piece has no sound to play yet.");
        else toggle(sound.key, sound.layers, { spans: sound.spans, name: sound.name });
      } else if (a.kind === "mute") setMix(a.stem, { muted: a.on });
      else if (a.kind === "solo") setMix(a.stem, { solo: a.on });
      else if (a.kind === "level") setMix(a.stem, { levelDb: a.db });
      else if (a.kind === "pan") setMix(a.stem, { pan: a.pan });
    },
    [send, setNotice, turns, visible, toggle, setMix],
  );

  const stems = useMemo(() => newestStems(turns), [turns]);
  const kept = useMemo(() => (stems === null ? null : keptMix(stems.node, mixOf)), [stems, mixOf]);
  const changes = useMemo(() => (stems === null || kept === null ? [] : mixChanges(stems.node, kept)), [stems, kept]);
  const keepMix = useCallback(() => {
    if (kept === null) setNotice("There is no mix to keep yet.");
    else void send({ text: mixText(changes), mix: kept });
  }, [kept, changes, send, setNotice]);

  const state = dockStateOf(offline, talk.thinking, source === "fixture" ? "listening" : presence);
  const waiting = source === "live" && !offline && presence === "nobody";
  // Nobody listening is the dock's pill (and its disclosure names /studio-agent); a message sent
  // into that silence is the one state the pill cannot say - it reads "thinking" - so it gets a line.
  const notice = talk.notice ?? (waiting && talk.thinking ? WAITING_LINE : null);
  const sunoHost = useMemo<SunoHost>(() => {
    const { upload, ...rest } = suno;
    return {
      ...rest,
      connection,
      sendVerdict: async ({ verdict, text, file, clip, takeId: pulled }) => {
        let takeId: string | undefined = pulled;
        if (file !== undefined && takeId === undefined) {
          const up = await upload(file, verdict.promptId, clip);
          if (typeof up === "string") {
            setNotice(up);
            return up;
          }
          takeId = up.takeId;
        }
        const went = await send({ text, verdict, ...(takeId !== undefined ? { takeId } : {}) });
        return went ? null : "the verdict was not sent";
      },
    };
  }, [suno, send, setNotice, connection]);
  // The dock's verdict row is about the newest prompt version shown (./suno.ts, the one fold).
  const prompt = useMemo(() => newestVersion(sunoVersions(turns))?.promptId ?? null, [turns]);
  // Spark audio-compose-unify: the empty Make's starts - words that go like the dock's, a take filed then said.
  const start = useMemo<VariantProps["start"]>(
    () => ({
      say: (text: string) => {
        void send({ text }).then((went) => {
          if (went) afterSend?.();
        });
      },
      // The refusal is the starter's own ErrorLine, beside the button that chose the file.
      bring: async (file: File) => {
        const refused = await bring(file);
        if (refused === null) afterSend?.();
        return refused;
      },
    }),
    [send, afterSend, bring],
  );
  const View = STUDIO_VIEW;
  const props: VariantProps = {
    session: { id: session.id, title: session.title, turns, cursor: talk.cursor, visible, source, refused: session.refused ?? [] },
    dock: { state, reply: visible?.turn.text ?? null, notice, presence: source === "fixture" ? "listening" : presence },
    dispatch,
    transport,
    dropped: visible?.dropped ?? [],
    renders,
    keepMix,
    mixChanges: changes,
    suno: sunoHost,
    start,
  };
  return (
    <>
      <div className={s.frame}>{cover ?? <View {...props} />}</div>
      <Dock
        state={state}
        reply={props.dock.reply}
        notice={notice}
        draft={draft}
        onDraft={setDraft}
        onSend={() => {
          void send({ text: draft }).then((went) => {
            if (went) {
              setDraft("");
              afterSend?.();
            }
          });
        }}
        dropped={props.dropped}
        {...(prompt !== null
          ? {
              verdict: {
                promptId: prompt,
                suno: { connection, connectHref: SUNO_CONNECT_HREF, library: sunoHost.library, pull: (clipId: string, clip?: "a" | "b", confirm?: boolean) => sunoHost.pull(clipId, prompt, clip, confirm) },
                // Every refusal is already the dock's notice: the upload's (above) and the room's send's own.
                onSend: async (v: VerdictSend) => {
                  const refused = await sunoHost.sendVerdict(v);
                  if (refused === null) setDraft("");
                  return refused;
                },
              },
            }
          : {})}
      />
    </>
  );
}
