"""A job Node money-stopped (state failed, event job.stopped) swept by the Python settler.

    python settle_stopped.py <store.sqlite>

Prints {"told": [...], "again": [...], "state": ..., "events": [...]}: what the producer was told,
what a second sweep settled, the job's state afterwards and its event types.
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "py"))
import kernel_store  # noqa: E402
from job import Jobs  # noqa: E402
from kernel_ledger import append  # noqa: E402

store = sys.argv[1]
kernel_store.ensure_store(store)
told = []
jobs = Jobs(store, settles={"forge": lambda job, ending: told.append(ending)})
actor = {"kind": "machine", "id": "host/1"}
jid = "job:forge:stopped"
rec = {"id": jid, "producer": "forge", "lane": "seat.text", "state": "failed", "attempt": 1, "of": {"kind": "run", "id": "r1"}}
with jobs.tx() as t:
    t.run("INSERT INTO jobs (id, lane, state, record) VALUES (?, ?, ?, ?)", jid, "seat.text", "failed", json.dumps(rec))
    append(t, actor, "job.stopped", {"kind": "job", "id": jid}, lane="seat.text", data={"by": "run-ceiling"})
swept = jobs.recover(["forge"])
again = jobs.recover(["forge"])
with jobs.tx() as t:
    state = t.get("SELECT state FROM jobs WHERE id = ?", jid)[0]
    events = [r[0] for r in t.conn.execute("SELECT type FROM events WHERE subject_id = ? ORDER BY seq", (jid,)).fetchall()]
print(json.dumps({"told": told, "swept": swept, "again": again, "state": state, "events": events}))
jobs.close()
