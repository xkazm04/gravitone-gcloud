// THE DESK IN THE BROWSER - inlined into desk/reel.html by pipeline/rep/desk.mts. Plain script, no build step,
// nothing fetched. Everything it knows about a stack or a card is on the element (data-*): the generator wrote
// the page, this file only records what the owner decides.
//
// A verdict is one doc: collection `rep`, id `<item>--<stage>`, { stage, verdict, note?, at, text? }. A card
// whose note or text was written before any verdict has a doc with no `verdict` key - the absent value is an
// omitted key - and taking a verdict back writes the same shape. Nothing is ever deleted from here.
(() => {
  "use strict";
  const LS = "rep-desk";
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const cards = all("article.card");
  const byId = new Map(cards.map((c) => [c.dataset.doc, c]));
  const state = new Map();
  const storeEl = document.getElementById("store");
  const copyBtn = document.getElementById("copy");
  const dumpBox = document.getElementById("dump");
  let col = null;
  let local = false;
  let decided = false;
  const waiting = new Set(); // docs written before the store was chosen
  const inFlight = new Map(); // doc id -> writes not yet answered: a snapshot must not undo them
  const chain = new Map(); // one write at a time per doc

  const docOf = (card) => state.get(card.dataset.doc) || {};
  const stackOf = (card) => card.closest("section.stack");
  const stamp = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const typing = (el) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);

  function mark(card, text, bad) {
    const el = card.querySelector(".saved");
    el.textContent = text;
    el.classList.toggle("bad", !!bad);
  }

  function paint() {
    for (const card of cards) {
      const d = docOf(card);
      for (const b of all(".verbs button", card)) b.setAttribute("aria-pressed", String(d.verdict === b.dataset.word));
      const note = card.querySelector("input.note");
      if (document.activeElement !== note) note.value = d.note || "";
      for (const f of all("[data-field][contenteditable]", card)) {
        const mine = d.text && typeof d.text[f.dataset.field] === "string" ? d.text[f.dataset.field] : undefined;
        if (document.activeElement !== f) f.textContent = mine === undefined ? f.dataset.orig : mine;
        f.classList.toggle("changed", mine !== undefined);
      }
    }
    for (const st of all("section.stack")) {
      const mine = all("article.card", st);
      const parts = [];
      let open = mine.length;
      for (const b of all(".verbs button", mine[0] || st)) {
        const n = mine.filter((c) => docOf(c).verdict === b.dataset.word).length;
        open -= n;
        if (st.dataset.cap && b.dataset.word === st.dataset.capword) parts.push(n + " of " + st.dataset.cap + " " + b.dataset.past);
        else if (n > 0) parts.push(n + " " + b.dataset.past);
      }
      if (mine.length > 0) parts.push(open + " open");
      st.querySelector(".tally").textContent = parts.join(" · ");
    }
  }

  function persist(id) {
    const card = byId.get(id);
    const doc = state.get(id);
    if (!decided) { waiting.add(id); return; }
    if (local) {
      try {
        localStorage.setItem(LS, JSON.stringify(Object.fromEntries(state)));
        mark(card, "kept " + stamp(doc.at));
      } catch {
        mark(card, "Not kept: " + ((e && e.message) || "this browser refused the write"), true);
      }
      return;
    }
    inFlight.set(id, (inFlight.get(id) || 0) + 1);
    const run = () => col.doc(id).set(doc).then(
      () => mark(card, "saved " + stamp(doc.at)),
      (e) => mark(card, "Not saved: " + ((e && e.message) || "the store did not answer"), true),
    ).then(() => { inFlight.set(id, inFlight.get(id) - 1); });
    chain.set(id, (chain.get(id) || Promise.resolve()).then(run));
  }

  /** `patch.verdict: null` takes the verdict back; an empty note or an empty text map drops its key. */
  function save(card, patch) {
    const m = Object.assign({}, docOf(card), patch);
    const doc = { stage: stackOf(card).dataset.stage };
    if (m.verdict) doc.verdict = m.verdict;
    if (m.note) doc.note = m.note;
    doc.at = new Date().toISOString();
    if (m.text && Object.keys(m.text).length > 0) doc.text = m.text;
    state.set(card.dataset.doc, doc);
    paint();
    persist(card.dataset.doc);
  }

  function give(card, word) {
    const st = stackOf(card);
    if (docOf(card).verdict === word) { save(card, { verdict: null }); return; }
    const others = all("article.card", st).filter((c) => c !== card);
    const holding = others.filter((c) => docOf(c).verdict === word);
    const cap = Number(st.dataset.cap || 0);
    if (cap > 0 && word === st.dataset.capword && holding.length >= cap) {
      mark(card, holding.length + " of " + cap + " " + card.querySelector('button[data-word="' + word + '"]').dataset.past, true);
      return;
    }
    if (st.dataset.pick === "one" && word === st.dataset.first) for (const c of holding) save(c, { verdict: null });
    save(card, { verdict: word });
  }

  // ── the focused card ──
  let cur = -1;
  function focusCard(i, move) {
    if (cards.length === 0) return;
    cur = Math.max(0, Math.min(cards.length - 1, i));
    cards.forEach((c, k) => { c.classList.toggle("focus", k === cur); c.tabIndex = k === cur ? 0 : -1; });
    const card = cards[cur];
    if (!move) return;
    card.focus({ preventScroll: true });
    // The verbs are the card's first row: bring the card's TOP into view, so they are never under the fold.
    const r = card.getBoundingClientRect();
    if (r.top < 8 || r.bottom > window.innerHeight - 8) window.scrollBy(0, r.top - 12);
  }

  for (const [i, card] of cards.entries()) {
    card.addEventListener("focusin", () => { if (cur !== i) focusCard(i, false); });
    card.addEventListener("pointerdown", () => { if (cur !== i) focusCard(i, false); });
    for (const b of all(".verbs button", card)) b.addEventListener("click", () => { give(card, b.dataset.word); card.focus({ preventScroll: true }); });

    const note = card.querySelector("input.note");
    let timer = 0;
    let dirty = false;
    const flush = () => { clearTimeout(timer); if (!dirty) return; dirty = false; save(card, { note: note.value.trim() }); };
    note.addEventListener("input", () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 1200); });
    note.addEventListener("blur", flush);
    note.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); flush(); card.focus({ preventScroll: true }); } });

    // An edited sentence is saved when the caret leaves it; emptied, or typed back to what was written, it reverts.
    for (const f of all("[data-field][contenteditable]", card)) {
      const name = f.dataset.field;
      f.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") { ev.preventDefault(); f.blur(); card.focus({ preventScroll: true }); }
        if (ev.key === "Escape") { const t = docOf(card).text; f.textContent = t && typeof t[name] === "string" ? t[name] : f.dataset.orig; }
      });
      f.addEventListener("blur", () => {
        const text = Object.assign({}, docOf(card).text || {});
        const was = typeof text[name] === "string" ? text[name] : f.dataset.orig;
        const v = f.textContent.replace(/\s+/g, " ").trim();
        if (v === was) { f.textContent = was; return; }
        if (v === "" || v === f.dataset.orig) delete text[name]; else text[name] = v;
        save(card, { text: text });
      });
    }

    // A clip that is not beside the page says which file is missing, in the clip's own place.
    for (const m of all(".clip video, .clip img", card)) {
      m.addEventListener("error", () => {
        const box = m.parentElement;
        box.classList.add("lost");
        box.textContent = (m.tagName === "VIDEO" ? "clip" : "picture") + " not found: " + m.getAttribute("src");
      });
    }
  }

  document.addEventListener("keydown", (ev) => {
    const el = document.activeElement;
    if (typing(el)) {
      if (ev.key === "Escape") { el.blur(); if (cards[cur]) cards[cur].focus({ preventScroll: true }); }
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key;
    if (k === "j" || k === "ArrowDown") { ev.preventDefault(); focusCard(cur + 1, true); return; }
    if (k === "k" || k === "ArrowUp") { ev.preventDefault(); focusCard(cur - 1, true); return; }
    const card = cards[cur];
    if (!card) return;
    if (k === "1" || k === "2" || k === "3") {
      const b = card.querySelector('.verbs button[data-key="' + k + '"]');
      if (b) { ev.preventDefault(); give(card, b.dataset.word); }
      return;
    }
    if (k === "e") { ev.preventDefault(); card.querySelector("input.note").focus(); return; }
    // A focused button or the clip's own controls already answer the space bar.
    if (k === " " && el.tagName !== "BUTTON" && el.tagName !== "VIDEO") {
      const v = card.querySelector("video");
      if (v) { ev.preventDefault(); if (v.paused) v.play().catch(() => { /* drop: a clip that cannot play has already said so in its place */ }); else v.pause(); }
    }
  });

  copyBtn.addEventListener("click", async () => {
    const text = JSON.stringify(Object.fromEntries(state), null, 1);
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied";
      setTimeout(() => { copyBtn.textContent = "Copy verdicts"; }, 1600);
    } catch {
      // The clipboard was refused (a page opened from disk without focus): the same text, selected, to copy by hand.
      dumpBox.hidden = false;
      dumpBox.value = text;
      dumpBox.focus();
      dumpBox.select();
    }
  });

  focusCard(0, false);
  paint();

  (async () => {
    // The runtime can arrive after this script first runs: wait up to 10 s for window.claude, as the reel desk
    // does. A page opened from disk is never given one, so it does not wait.
    let cl = window.claude;
    if (location.protocol !== "file:") for (let i = 0; !cl && i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); cl = window.claude; }
    let db = null;
    try { db = cl && cl.use ? await cl.use("db") : null; } catch { db = null; /* drop: no store in this view is the browser-kept case below */ }
    decided = true;
    if (!db) {
      local = true;
      try {
        const raw = JSON.parse(localStorage.getItem(LS) || "{}");
        for (const id in raw) if (!state.has(id) && raw[id] && typeof raw[id] === "object") state.set(id, raw[id]);
      } catch { /* drop: an unreadable browser copy starts empty */ }
      storeEl.textContent = "Verdicts are kept in this browser.";
      copyBtn.hidden = false;
      paint();
      for (const id of waiting) persist(id);
      return;
    }
    col = db.collection("rep");
    for (const id of waiting) persist(id);
    const slow = setTimeout(() => { storeEl.textContent = "The verdict store has not answered yet."; storeEl.classList.add("bad"); }, 10000);
    col.onSnapshot((snap) => {
      clearTimeout(slow);
      const docs = snap.docs || snap;
      for (const d of docs) {
        const v = typeof d.data === "function" ? d.data() : d.data;
        if (byId.has(d.id) && !inFlight.get(d.id)) state.set(d.id, v || {});
      }
      storeEl.classList.remove("bad");
      storeEl.textContent = "Verdicts save to this page.";
      paint();
    }, (e) => {
      clearTimeout(slow);
      storeEl.classList.add("bad");
      storeEl.textContent = "The verdict store closed: " + ((e && e.message) || "no reason given") + ". Reload to try again.";
    });
  })();
})();
