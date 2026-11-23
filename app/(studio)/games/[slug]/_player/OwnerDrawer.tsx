"use client";

// THE OWNER'S DRAWER IN THE PLAYER (spark games S3 P0; the analytic half of the S2 WP6b play-through, moved here): the
// path walked as pictures, each a step to go back to, the shortest path the start flags came from, and the flag state
// on the screen in hand - editable, the owner's what-if, so a gate can be tried from both sides without replaying the
// road to it. Any player variant may mount it; it reads the one props type (./types.ts).
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";

import type { Flag, FlagValue } from "@gt/domain/game";
import type { FlagState, Walk } from "@gt/domain/gamePlay";

import type { PlayScreen } from "./playView.ts";
import type { PlayerProps } from "./types.ts";
import p from "./parts.module.css";

function FlagEdit({ flag, value, onSet }: { readonly flag: Flag; readonly value: FlagValue; readonly onSet: (v: FlagValue) => void }) {
  if (flag.type === "bool")
    return (
      <button type="button" className={p.flagToggle} aria-pressed={value === true} onClick={() => onSet(value !== true)} aria-label={`${flag.name}: ${String(value)}`}>
        {String(value)}
      </button>
    );
  if (flag.type === "enum")
    return <Select label={flag.name} options={(flag.values ?? []).map((v) => ({ value: v, label: v }))} value={String(value)} onChange={(v) => onSet(v)} />;
  return (
    <Field
      label={flag.name}
      type="number"
      step={1}
      value={String(value)}
      onChange={(v) => {
        const n = Number(v);
        if (v.trim() !== "" && Number.isInteger(n)) onSet(n);
      }}
    />
  );
}

export function FlagPanel({ flags, state, changed, onSet }: { readonly flags: readonly Flag[]; readonly state: FlagState; readonly changed: ReadonlySet<string>; readonly onSet: (name: string, v: FlagValue) => void }) {
  return (
    <section className={p.flags} aria-label="Flags">
      <span className={p.flagsHead}>
        flags <b>{flags.length}</b>
        {changed.size > 0 && <span className={p.flagsChanged}>{changed.size} changed</span>}
      </span>
      <dl className={p.flagList}>
        {flags.map((f) => {
          const v = state[f.name] ?? f.initial;
          return (
            <div key={f.name} className={p.flag} data-changed={changed.has(f.name) ? "" : undefined} data-moved={v !== f.initial ? "" : undefined}>
              <dt>{f.name}</dt>
              <dd>
                <FlagEdit flag={f} value={v} onSet={(x) => onSet(f.name, x)} />
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function PathStrip({ walk, screens, elsewhere, onJump, label }: { readonly walk: Walk; readonly screens: ReadonlyMap<string, PlayScreen>; readonly elsewhere: string; readonly onJump?: (at: number) => void; readonly label: string }) {
  return (
    <ol className={p.path} aria-label={label}>
      {walk.map((st, i) => {
        const s = screens.get(st.screen);
        const here = i === walk.length - 1;
        return (
          <li key={`${i}-${st.screen}`} className={p.step} data-here={here && onJump !== undefined ? "" : undefined}>
            <button type="button" className={p.stepBtn} disabled={here || onJump === undefined} onClick={() => onJump?.(i)} aria-label={`${i + 1}. ${s?.title ?? st.screen}${st.via === undefined ? "" : `, by ${st.via.label}`}`}>
              {s?.picture !== undefined ? <Plate src={s.picture} alt="" width={160} lazy className={p.stepPic} /> : <PlateMissing label={s?.drawn === true ? elsewhere : "not drawn"} className={p.stepPic} />}
              <span className={p.stepNo}>{i + 1}</span>
            </button>
            {st.via !== undefined && i > 0 && <span className={p.stepVia}>{st.via.label}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function OwnerDrawer({ game, screens, player, acts }: Pick<PlayerProps, "game" | "screens" | "player" | "acts">) {
  return (
    <aside className={p.drawer} aria-label="Owner">
      <PathStrip label="Path walked" walk={player.walk} screens={screens} elsewhere={game.elsewhere} onJump={acts.jump} />
      {player.reached ? (
        <span className={p.origin}>
          from {player.from} · shortest path {player.origin.length - 1} {player.origin.length === 2 ? "choice" : "choices"}
        </span>
      ) : (
        <span className={p.origin} data-unreached="">
          {player.from} · no play-through from {game.start ?? "the start"} reaches it · initial flags
        </span>
      )}
      {game.flags.length > 0 && <FlagPanel flags={game.flags} state={player.here.flags} changed={player.changed} onSet={acts.setFlag} />}
    </aside>
  );
}
