"use client";

// A PRODUCTION'S ROLES, as the operator edits them: name, brief, and the line a round of five designed voices reads.
import { useState } from "react";

import type { ProductionId, ProductionRole } from "@gt/domain/production";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field, TextArea } from "@gt/ui/components/field/Field.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { CastLaunchInput, ProductionEntry, ProductionsPort, ProductionsView } from "../_port/contract.ts";
import { JobLine, failedJob, inFlight } from "./castJobs.tsx";
import s from "./productions.module.css";

/** An act through the port: the view it answered with is drawn, or the sentence it was refused with comes back. */
export type Act = (run: () => Promise<ActionResult<ProductionsView>>) => Promise<string | undefined>;

type RoleDraft = { readonly id?: string; readonly name: string; readonly brief: string; readonly auditionScript: string };

const toDraft = (r: ProductionRole): RoleDraft => ({ id: r.id, name: r.name, brief: r.brief, auditionScript: r.auditionScript ?? "" });

export function RolesEditor({ entry, id, port, act, launchAsk }: { readonly entry: ProductionEntry; readonly id: ProductionId; readonly port: ProductionsPort; readonly act: Act; readonly launchAsk: (i: CastLaunchInput) => void }) {
  const roles = entry.production.roles;
  const [drafts, setDrafts] = useState<readonly RoleDraft[]>(roles.map(toDraft));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const update = (i: number, patch: Partial<RoleDraft>): void => {
    setDirty(true);
    setDrafts((cur) => cur.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  };
  const save = (): void => {
    setBusy(true);
    setError(undefined);
    const list = drafts.filter((d) => d.name.trim() !== "" || d.brief.trim() !== "").map((d) => ({ ...(d.id === undefined ? {} : { id: d.id }), name: d.name.trim(), brief: d.brief.trim(), ...(d.auditionScript.trim() === "" ? {} : { auditionScript: d.auditionScript.trim() }) }));
    void act(() => port.saveRoles({ id, roles: list })).then((m) => {
      setBusy(false);
      setError(m);
      if (m === undefined) setDirty(false);
    });
  };
  const rolesJob = entry.castJobs["roles"];
  return (
    <div className={s.block} data-roles={drafts.length}>
      <CapsHeading text="roles" variant="section" tally={{ value: drafts.length, label: drafts.length === 1 ? "role" : "roles" }} />
      {drafts.length === 0 && <Empty label="no roles yet" />}
      {drafts.map((d, i) => (
        <div className={s.round} key={d.id ?? `new-${i}`}>
          <Field label="role" value={d.name} onChange={(name) => update(i, { name })} />
          <TextArea label="brief: who they are, how they look and sound" value={d.brief} rows={2} onChange={(brief) => update(i, { brief })} />
          <TextArea label="audition line (100+ characters; one line every voice reads)" value={d.auditionScript} rows={2} onChange={(auditionScript) => update(i, { auditionScript })} />
          {d.id !== undefined && <Button label="Write this role's line" size="sm" tone="neutral" disabled={inFlight(entry.castJobs[`audition:${d.id}`])} onPress={() => launchAsk({ kind: "audition", id, roleId: d.id ?? "", mode: "live" })} />}
        </div>
      ))}
      <div className={s.row}>
        <Button label="Add a role" size="sm" tone="neutral" onPress={() => { setDirty(true); setDrafts((cur) => [...cur, { name: "", brief: "", auditionScript: "" }]); }} />
        <Button label={busy ? "Saving" : "Save roles"} size="sm" tone="cyan" disabled={busy || !dirty} onPress={save} />
        <Button label="Propose roles" size="sm" tone="neutral" disabled={roles.length > 0 || inFlight(rolesJob)} onPress={() => launchAsk({ kind: "roles", id, mode: "live" })} />
        {roles.length > 0 && <span className={s.note}>proposing is for a production with no roles yet</span>}
      </div>
      {rolesJob !== undefined && (inFlight(rolesJob) || failedJob(rolesJob)) && <JobLine label="proposing roles" job={rolesJob} />}
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}
