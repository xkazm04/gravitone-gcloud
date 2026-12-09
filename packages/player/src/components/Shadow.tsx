"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

// A PART OF THE PLAYER BEHIND A SHADOW ROOT (spark game-engine WP-B2): its sheets reach nothing outside it and nothing outside
// reaches in, so a game's own stylesheet can say what it likes and the studio around it, or the page of a web build, stays
// as it was. The sheets go in the order given.

const WHOLE: CSSProperties = { position: "absolute", inset: 0 };

export function Shadow({ sheets, children, style = WHOLE, inert = false }: { readonly sheets: readonly string[]; readonly children: ReactNode; readonly style?: CSSProperties; readonly inert?: boolean }) {
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  return (
    <div style={style} inert={inert} ref={(el) => setRoot(el === null ? null : (el.shadowRoot ?? el.attachShadow({ mode: "open" })))}>
      {root !== null &&
        createPortal(
          <>
            {sheets.map((css, i) => (
              <style key={i}>{css}</style>
            ))}
            {children}
          </>,
          root,
        )}
    </div>
  );
}
