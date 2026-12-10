/* Somma live chat widget.
   The bubble is tiny and loads instantly; Firebase is loaded only when a visitor opens the chat
   (or, for returning visitors with an open conversation, a few seconds after the page loads). */
import { CONFIG, firebase, store, hasFirebase } from "/assets/app.js";

const KEY = "somma_chat";
const css = `
#sc-btn{position:fixed;right:24px;bottom:24px;z-index:9998;width:56px;height:56px;border-radius:50%;border:0;background:#155EEF;color:#fff;cursor:pointer;box-shadow:0 12px 24px -6px rgba(16,24,40,.35);display:grid;place-items:center;transition:transform .15s}
#sc-btn:hover{transform:scale(1.05)}
#sc-btn .dot{position:absolute;top:2px;right:2px;width:14px;height:14px;border-radius:50%;background:#F04438;border:2px solid #fff;display:none}
#sc-btn.unread .dot{display:block}
#sc-panel{position:fixed;right:24px;bottom:92px;z-index:9999;width:370px;max-width:calc(100vw - 32px);height:540px;max-height:calc(100vh - 120px);background:#fff;border:1px solid #EAECF0;border-radius:16px;box-shadow:0 24px 48px -12px rgba(16,24,40,.25);display:none;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#101828}
#sc-panel.open{display:flex}
#sc-panel.intro{height:auto}
.sc-head{background:#0C111D;color:#fff;padding:18px 20px;display:flex;align-items:center;gap:12px}
.sc-head img{width:36px;height:36px;border-radius:9px;flex:none}
.sc-head b{display:block;font-size:16px;font-weight:600}
.sc-head small{display:flex;align-items:center;gap:6px;color:#94969C;font-size:13px}
.sc-head small i{width:8px;height:8px;border-radius:50%;background:#17B26A;display:inline-block}
.sc-head button{margin-left:auto;background:none;border:0;color:#94969C;cursor:pointer;padding:4px;line-height:0}
.sc-head button:hover{color:#fff}
.sc-body{flex:1;overflow-y:auto;padding:18px;background:#F9FAFB;display:flex;flex-direction:column;gap:10px}
.sc-msg{max-width:82%;padding:10px 14px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}
.sc-msg.agent{background:#fff;border:1px solid #EAECF0;align-self:flex-start;border-bottom-left-radius:4px}
.sc-msg.visitor{background:#155EEF;color:#fff;align-self:flex-end;border-bottom-right-radius:4px}
.sc-msg time{display:block;font-size:11px;opacity:.65;margin-top:4px}
.sc-note{font-size:12px;color:#667085;text-align:center;margin:4px 0}
.sc-form{padding:18px;display:grid;gap:10px;background:#fff}
.sc-form p{font-size:14px;color:#475467;margin:0 0 4px}
.sc-form input,.sc-form textarea{font:inherit;font-size:14px;padding:10px 12px;border:1px solid #D0D5DD;border-radius:8px;outline:none;width:100%;box-sizing:border-box;resize:none}
.sc-form input:focus,.sc-form textarea:focus,.sc-input textarea:focus{border-color:#84ADFF;box-shadow:0 0 0 3px #D1E0FF}
.sc-form button,.sc-input button{font:inherit;font-weight:600;font-size:14px;background:#155EEF;color:#fff;border:0;border-radius:8px;padding:11px 16px;cursor:pointer}
.sc-form button:hover,.sc-input button:hover{background:#004EEB}
.sc-form button[disabled],.sc-input button[disabled]{opacity:.6;cursor:wait}
.sc-input{display:flex;gap:8px;padding:12px;border-top:1px solid #EAECF0;background:#fff}
.sc-input textarea{flex:1;font:inherit;font-size:14px;padding:10px 12px;border:1px solid #D0D5DD;border-radius:8px;outline:none;resize:none;height:42px;box-sizing:border-box}
.sc-err{font-size:13px;color:#D92D20;margin:0}
@media(max-width:480px){#sc-panel{right:8px;left:8px;width:auto;bottom:84px;height:calc(100vh - 110px)}#sc-panel.intro{height:auto}#sc-btn{right:16px;bottom:16px}}
`;
const ICON_CHAT = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/></svg>';
const ICON_X = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

let el = {}, user = null, unsub = null, lastFrom = null, opened = false, ready = false;

function build() {
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const btn = document.createElement("button");
  btn.id = "sc-btn"; btn.setAttribute("aria-label", "Chat with us"); btn.innerHTML = ICON_CHAT + '<span class="dot"></span>';
  const panel = document.createElement("div");
  panel.id = "sc-panel"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Chat with Somma");
  panel.innerHTML = `
    <div class="sc-head"><img src="/assets/logo-mark.svg" alt=""><div><b>Somma support</b><small><i></i>We usually reply within a few hours</small></div><button type="button" aria-label="Close chat">${ICON_X}</button></div>
    <div class="sc-body" id="sc-body"></div>
    <form class="sc-form" id="sc-start" novalidate>
      <p>Hi! Ask us anything about plans, setup or your account. We'll reply here and by email.</p>
      <input id="sc-name" placeholder="Your name" autocomplete="name" required>
      <input id="sc-email" type="email" placeholder="Your email" autocomplete="email" required>
      <textarea id="sc-first" rows="3" placeholder="How can we help?" required></textarea>
      <p class="sc-err" id="sc-err1"></p>
      <button type="submit">Start chat</button>
    </form>
    <form class="sc-input" id="sc-send" style="display:none"><textarea id="sc-text" placeholder="Type a message..." rows="1"></textarea><button type="submit">Send</button></form>`;
  document.body.append(btn, panel);
  el = { btn, panel, body: panel.querySelector("#sc-body"), start: panel.querySelector("#sc-start"), send: panel.querySelector("#sc-send"), text: panel.querySelector("#sc-text"), err: panel.querySelector("#sc-err1") };
  btn.addEventListener("click", toggle);
  panel.querySelector(".sc-head button").addEventListener("click", toggle);
  el.start.addEventListener("submit", startChat);
  el.send.addEventListener("submit", sendMsg);
  el.text.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); el.send.requestSubmit(); } });
}

function setMode(chatting) {
  el.panel.classList.toggle("intro", !chatting);
  el.start.style.display = chatting ? "none" : "grid";
  el.send.style.display = chatting ? "flex" : "none";
  el.body.style.display = chatting ? "flex" : "none";
}

async function toggle() {
  opened = !el.panel.classList.contains("open");
  el.panel.classList.toggle("open", opened);
  el.btn.innerHTML = (opened ? ICON_X : ICON_CHAT) + '<span class="dot"></span>';
  if (opened) {
    el.btn.classList.remove("unread");
    const s = saved();
    setMode(!!(s && s.started));
    if (s && s.started) { await connect(); el.text.focus(); }
    else {
      if (s && s.name) document.getElementById("sc-name").value = s.name;
      if (s && s.email) document.getElementById("sc-email").value = s.email;
      firebase().catch(() => {});   // warm up in the background
    }
  }
}

async function ensureUser() {
  if (user) return user;
  const f = await firebase();
  const cur = await new Promise(r => { const off = f.A.onAuthStateChanged(f.auth, u => { off(); r(u); }); });
  user = cur || (await f.A.signInAnonymously(f.auth)).user;
  return user;
}

async function connect() {
  if (ready) return;
  if (!hasFirebase()) return;
  try {
    const u = await ensureUser();
    const f = await store();
    const q = f.S.query(f.S.collection(f.db, "chats", u.uid, "messages"), f.S.orderBy("createdAt", "asc"));
    unsub = f.S.onSnapshot(q, snap => {
      el.body.innerHTML = '<p class="sc-note">Chat started. We will also reply by email if you leave.</p>';
      let last = null;
      snap.forEach(d => {
        const m = d.data(); last = m.from;
        const t = m.createdAt && m.createdAt.toDate ? m.createdAt.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
        el.body.insertAdjacentHTML("beforeend", `<div class="sc-msg ${m.from === "agent" ? "agent" : "visitor"}">${esc(m.text)}${t ? `<time>${t}</time>` : ""}</div>`);
      });
      if (last === "agent" && lastFrom !== null && lastFrom !== "agent" && !opened) el.btn.classList.add("unread");
      lastFrom = last;
      el.body.scrollTop = el.body.scrollHeight;
    }, () => {});
    ready = true;
  } catch (e) { console.warn("chat", e); }
}

async function writeMessage(text, isFirst, name, email) {
  const prev = lastFrom;
  const u = await ensureUser();
  const f = await store();
  const chatRef = f.S.doc(f.db, "chats", u.uid);
  const now = f.S.serverTimestamp();
  const base = { uid: u.uid, updatedAt: now, lastMessage: text.slice(0, 200), lastFrom: "visitor", unread: true, page: location.pathname };
  if (isFirst) Object.assign(base, { name, email, createdAt: now, status: "open" });
  await f.S.setDoc(chatRef, base, { merge: true });
  await f.S.addDoc(f.S.collection(f.db, "chats", u.uid, "messages"), { from: "visitor", text, createdAt: now });
  notify(name || (saved() || {}).name, email || (saved() || {}).email, text, isFirst, prev);
}

function notify(name, email, text, isFirst, prev) {
  if (!CONFIG.notifyEmail) return;
  if (!isFirst && prev === "visitor") return;               // one email per visitor turn, not per line
  fetch("https://formsubmit.co/ajax/" + encodeURIComponent(CONFIG.notifyEmail), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      _subject: (isFirst ? "New chat" : "New chat message") + " from " + (name || "a visitor") + " — Somma",
      name: name || "", email: email || "", message: text,
      reply_in_inbox: location.origin + "/admin.html", _template: "table", _captcha: "false"
    })
  }).catch(() => {});
}

async function startChat(e) {
  e.preventDefault();
  const name = document.getElementById("sc-name").value.trim();
  const email = document.getElementById("sc-email").value.trim();
  const text = document.getElementById("sc-first").value.trim();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !text) { el.err.textContent = "Please enter your name, a valid email and a message."; return; }
  const b = el.start.querySelector("button"); b.disabled = true; b.textContent = "Starting...";
  try {
    await writeMessage(text, true, name, email);
    save({ started: true, name, email });
    setMode(true); await connect(); el.text.focus();
  } catch (err) {
    console.warn(err);
    el.err.textContent = "Could not start the chat (" + ((err && (err.code || err.message)) || "error") + "). Please email " + CONFIG.supportEmail + ".";
    b.disabled = false; b.textContent = "Start chat";
  }
}

async function sendMsg(e) {
  e.preventDefault();
  const text = el.text.value.trim(); if (!text) return;
  el.text.value = "";
  try { await writeMessage(text, false); }
  catch (err) { el.body.insertAdjacentHTML("beforeend", '<p class="sc-note">Message not sent (' + ((err && err.code) || "error") + '). Please try again.</p>'); el.text.value = text; }
}

function init() {
  build();
  const s = saved();
  // Returning visitor with an open conversation: listen for replies after the page has loaded
  if (s && s.started) setTimeout(() => connect(), 3000);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
