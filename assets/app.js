/* ================== SETTINGS — fill these in ================== */
export const CONFIG = {
  // Firebase project settings (Firebase console > Project settings > Your apps > Web app)
  firebase: {
    apiKey: "AIzaSyBXfQqB-aw_OlOFUV3g6Va9ouS0rG69fuQ",
    authDomain: "thesommaco.firebaseapp.com",
    projectId: "thesommaco",
    storageBucket: "thesommaco.firebasestorage.app",
    messagingSenderId: "401532332844",
    appId: "1:401532332844:web:803bd5515e8d58d0cc9a89"
  },
  // Card payment link for each plan (Gumroad monthly memberships)
  checkout: {
    Basic: "https://nasirhaider.gumroad.com/l/uitzic",
    Standard: "https://nasirhaider.gumroad.com/l/ukvak",
    Premium: "https://nasirhaider.gumroad.com/l/zwambd"
  },
  // "request": customer sends a request form, we email payment details. "checkout": Paddle/Gumroad card payment.
  paymentMode: "request",
  // Paddle (card form inside our own site). When token + price IDs are set, Paddle is used instead of the links above.
  paddle: {
    token: "live_72a50e4fb74dda6df4c58f2fc97",
    prices: {
      Basic: "pri_01m9hhbfe2p8s7cvmxn6k3vdrh",
      Standard: "pri_01m9hhyhjqz347k2e4kd6z619c",
      Premium: "pri_01m9hj291gvgpkkkkavwrbf7af"
    }
  },
  // GoHighLevel white-label login, e.g. https://app.thesommaco.com
  ghlLogin: "",
  supportEmail: "support@thesommaco.com",
  // Live chat: who can open /admin.html, and where new-chat alerts are emailed
  adminEmails: ["support@thesommaco.com"],
  web3formsKey: "4bfeeca3-18ec-4345-bbcf-ca1dd08e0943",   // Web3Forms access key for support@thesommaco.com (preferred)
  notifyEmail: "0f38f50d4fc3f7b3119cd47732bc949f"   // FormSubmit alias for support@thesommaco.com
};
/* ============================================================== */

export const PLANS = {
  Basic:    { price: 5,  desc: "CRM, pipelines, calendar, forms and SMS & email inbox." },
  Standard: { price: 15, desc: "Adds funnels, websites, email marketing, automation and payments." },
  Premium:  { price: 50, desc: "Every tool, including Voice AI, Conversation AI, WhatsApp and courses." }
};

const FB_VER = "13.5.0";
export const hasFirebase = () => !!CONFIG.firebase.apiKey;
let fb = null;

export async function firebase() {
  if (!hasFirebase()) return null;
  if (fb) return fb;
  const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
  const [app, auth] = await Promise.all([
    import(base + "firebase-app.js"),
    import(base + "firebase-auth.js")
  ]);
  const a = app.initializeApp(CONFIG.firebase);
  fb = { app: a, auth: auth.getAuth(a), A: auth, db: null, S: null };
  return fb;
}

/* Firestore (database) is loaded only when it is actually needed */
export async function store() {
  const f = await firebase();
  if (!f.S) {
    f.S = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-firestore.js`);
    f.db = f.S.getFirestore(f.app);
  }
  return f;
}

/* ---------- Session helpers (used before Firebase is connected) ---------- */
const KEY = "somma_user";
const local = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(u) { try { localStorage.setItem(KEY, JSON.stringify(u)); } catch {} },
  clear() { try { localStorage.removeItem(KEY); } catch {} }
};

export function cleanPlan(p) { return PLANS[p] ? p : "Standard"; }
export function qs(name) { return new URLSearchParams(location.search).get(name); }

/* ---------- Auth actions ---------- */
export async function signUp({ first, last, email, password, plan }) {
  const f = await firebase();
  if (!f) { local.set({ first, last, email, plan }); return; }
  const cred = await f.A.createUserWithEmailAndPassword(f.auth, email, password);
  await f.A.updateProfile(cred.user, { displayName: `${first} ${last}`.trim() });
  await saveProfile(cred.user, { firstName: first, lastName: last, plan });
  notifyAdmin("New sign-up: " + first + " " + last, { name: first + " " + last, email, plan: plan || "" , method: "Email" });
}

export async function logIn(email, password) {
  const f = await firebase();
  if (!f) throw new Error("not-configured");
  await f.A.signInWithEmailAndPassword(f.auth, email, password);
}

/* Load Firebase as soon as the page opens, so the Google window opens
   directly from the click (browsers block pop-ups opened after a delay). */
export function preload() { firebase().catch(() => {}); }

export function google(plan) {
  if (!hasFirebase()) return Promise.reject(new Error("not-configured"));
  if (fb) return googleNow(plan);            // opens the window immediately
  return firebase().then(() => googleNow(plan));
}

async function googleNow(plan) {
  const f = fb;
  const res = await f.A.signInWithPopup(f.auth, new f.A.GoogleAuthProvider());
  const [first, ...rest] = (res.user.displayName || "").split(" ");
  const isNew = await saveProfile(res.user, { firstName: first || "", lastName: rest.join(" "), ...(plan ? { plan } : {}) });
  if (isNew) notifyAdmin("New sign-up: " + (res.user.displayName || res.user.email), { name: res.user.displayName || "", email: res.user.email, plan: plan || "", method: "Google" });
}

export async function resetPassword(email) {
  const f = await firebase();
  if (!f) throw new Error("not-configured");
  await f.A.sendPasswordResetEmail(f.auth, email);
}

export async function logOut() {
  const f = await firebase();
  local.clear();
  if (f) await f.A.signOut(f.auth);
}

async function saveProfile(user, data) {
  try { return await writeProfile(user, data); }
  catch (e) { console.warn("Profile not saved:", e && (e.code || e.message)); return false; }
}

/* Email the admin about new sign-ups and checkout attempts (via FormSubmit) */
/* Email alert to our support inbox. Uses Web3Forms when a key is set, otherwise FormSubmit. */
export function sendMail(subject, fields) {
  try {
    if (CONFIG.web3formsKey) {
      const clean = {};
      for (const [k, v] of Object.entries(fields || {})) if (!k.startsWith("_")) clean[k] = v;
      return fetch("https://api.web3forms.com/submit", {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ access_key: CONFIG.web3formsKey, subject: subject + " — Somma", from_name: "Somma website",
          ...(fields && (fields._replyto || fields.email) ? { replyto: fields._replyto || fields.email } : {}), ...clean })
      }).catch(() => {});
    }
    if (!CONFIG.notifyEmail) return;
    return fetch("https://formsubmit.co/ajax/" + encodeURIComponent(CONFIG.notifyEmail), {
      method: "POST", keepalive: true,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ _subject: subject + " — Somma", _template: "table", _captcha: "false", ...fields })
    }).catch(() => {});
  } catch {}
}

export function notifyAdmin(subject, fields) {
  return sendMail(subject, { ...fields, admin: location.origin + "/admin.html" });
}

async function writeProfile(user, data) {
  const f = await store();
  const ref = f.S.doc(f.db, "users", user.uid);
  const snap = await f.S.getDoc(ref);
  await f.S.setDoc(ref, {
    ...data,
    email: user.email,
    ...(snap.exists() ? {} : { createdAt: f.S.serverTimestamp() }),
    updatedAt: f.S.serverTimestamp()
  }, { merge: true });
  return !snap.exists();
}

/* Returns {uid, first, last, email, plan} or null */
export async function currentUser() {
  const f = await firebase();
  if (!f) {
    const u = local.get();
    return u ? { uid: null, ...u } : null;
  }
  const user = await new Promise(r => { const off = f.A.onAuthStateChanged(f.auth, u => { off(); r(u); }); });
  if (!user) return null;
  let p = {};
  try { const g = await store(); const s = await g.S.getDoc(g.S.doc(g.db, "users", user.uid)); if (s.exists()) p = s.data(); } catch {}
  const [dn1, ...dn2] = (user.displayName || "").split(" ");
  return { uid: user.uid, email: user.email, first: p.firstName || dn1 || "", last: p.lastName || dn2.join(" "), plan: p.plan || null };
}

export async function choosePlan(user, plan) {
  notifyAdmin("Checkout started: " + plan + " plan", { name: ((user.first || "") + " " + (user.last || "")).trim(), email: user.email || "", plan, price: "$" + (PLANS[plan] ? PLANS[plan].price : "") + "/month", note: "Customer clicked Continue to payment. If no payment arrives, follow up by email." });
  if (!hasFirebase()) { local.set({ ...local.get(), plan }); return; }
  const f = await store();
  try { await f.S.setDoc(f.S.doc(f.db, "users", user.uid), { plan, checkoutStartedAt: f.S.serverTimestamp(), checkoutAttempts: f.S.increment(1) }, { merge: true }); }
  catch (e) { console.warn("Plan not saved:", e && (e.code || e.message)); }
}

/* Customer clicked "I've completed payment" (Payoneer does not send them back automatically) */
export async function markPaid(user, plan, via) {
  if (via === "paddle") {
    notifyAdmin("NEW PAYMENT: " + plan + " plan", { name: ((user.first || "") + " " + (user.last || "")).trim(), email: user.email || "", plan, price: "$" + (PLANS[plan] ? PLANS[plan].price : "") + "/month", note: "Paid by card on thesommaco.com (Paddle). Send their GoHighLevel login to this email." });
    if (!hasFirebase()) return;
    const f = await store();
    try { await f.S.setDoc(f.S.doc(f.db, "users", user.uid), { plan, paidClaimedAt: f.S.serverTimestamp(), paidVia: "paddle" }, { merge: true }); } catch {}
    return;
  }
  notifyAdmin("PAID? " + plan + " plan: check Gumroad Sales", { name: ((user.first || "") + " " + (user.last || "")).trim(), email: user.email || "", plan, price: "$" + (PLANS[plan] ? PLANS[plan].price : "") + "/month", note: "Customer says they paid. Check Gumroad > Sales for this email, then send their GoHighLevel login to this email." });
  if (!hasFirebase()) return;
  const f = await store();
  try { await f.S.setDoc(f.S.doc(f.db, "users", user.uid), { plan, paidClaimedAt: f.S.serverTimestamp() }, { merge: true }); }
  catch (e) { console.warn("Not saved:", e && (e.code || e.message)); }
}

/* Plan request (no payment on the site): saves to the customer record and emails us + the customer */
export async function submitRequest(user, plan, d) {
  const price = "$" + (PLANS[plan] ? PLANS[plan].price : "") + "/month";
  const name = (d.first + " " + d.last).trim();
  notifyAdmin("NEW REQUEST: " + plan + " plan, " + name, {
    name, email: user.email || d.email, plan, price,
    "payment method": d.method, "whatsapp / phone": d.phone || "-", business: d.business || "-",
    "website / page": d.website || "-", "about the business": d.about,
    _replyto: user.email || d.email,
    _autoresponse: "Hi " + d.first + ", thank you for choosing Somma. We have received your request for the " + plan + " plan (" + price + "). We will email you within 24 hours with the payment details for " + d.method + " and the next steps to set up your GoHighLevel account. If you have any questions, just reply to this email. - Somma Support (support@thesommaco.com)"
  });
  if (!hasFirebase()) return;
  const f = await store();
  await f.S.setDoc(f.S.doc(f.db, "users", user.uid), {
    firstName: d.first, lastName: d.last, plan,
    request: { plan, method: d.method, phone: d.phone || "", business: d.business || "", website: d.website || "", about: d.about },
    requestedAt: f.S.serverTimestamp(), requestCount: f.S.increment(1), updatedAt: f.S.serverTimestamp()
  }, { merge: true });
}

/* Paddle inline checkout */
export const paddleReady = () => !!(CONFIG.paddle && CONFIG.paddle.token && Object.values(CONFIG.paddle.prices).every(Boolean));
let paddleLoading = null;
export function loadPaddle(onEvent) {
  if (paddleLoading) return paddleLoading;
  paddleLoading = new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    sc.onload = () => {
      try { window.Paddle.Initialize({ token: CONFIG.paddle.token, eventCallback: ev => onEvent && onEvent(ev) }); resolve(window.Paddle); }
      catch (e) { reject(e); }
    };
    sc.onerror = () => reject(new Error("Could not load the payment form. Please check your connection and try again."));
    document.head.appendChild(sc);
  });
  return paddleLoading;
}

export function checkoutUrl(plan, user) {
  const base = CONFIG.checkout[plan];
  if (!base) return null;
  if (/payoneer\.com/i.test(base)) return base;   // Payoneer links are used exactly as created
  if (/gumroad\.com/i.test(base)) return base + (base.includes("?") ? "&" : "?") + "wanted=true";   // opens Gumroad checkout directly
  const q = new URLSearchParams({
    prefilled_email: user.email || "",
    client_reference_id: user.uid || "",
    email: user.email || "",
    first_name: user.first || "",
    last_name: user.last || ""
  });
  return base + (base.includes("?") ? "&" : "?") + q.toString();
}

/* Friendly error text */
export function errText(e) {
  const c = (e && (e.code || e.message)) || "";
  if (c.includes("not-configured")) return "This sign-in option is not available yet. Please contact " + CONFIG.supportEmail + ".";
  if (c.includes("email-already-in-use")) return "An account with this email already exists. Please log in instead.";
  if (c.includes("invalid-email")) return "Please enter a valid email address.";
  if (c.includes("weak-password")) return "Your password must be at least 8 characters.";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Incorrect email or password.";
  if (c.includes("popup-closed")) return "The Google window was closed before signing in.";
  if (c.includes("too-many-requests")) return "Too many attempts. Please wait a moment and try again.";
  if (c.includes("network")) return "Network error. Please check your connection and try again.";
  if (c.includes("unauthorized-domain")) return "This website is not yet approved for sign-in. Please try again later. (unauthorized-domain)";
  if (c.includes("operation-not-allowed")) return "This sign-in method is not enabled yet. (operation-not-allowed)";
  if (c.includes("popup-blocked")) return "Your browser blocked the Google window. Please allow pop-ups for this site and try again.";
  if (c.includes("cancelled-popup-request")) return "Please finish the Google sign-in window that is already open.";
  return "Something went wrong. Please try again." + (c ? " (" + String(c).slice(0, 80) + ")" : "");
}

export function showAlert(el, msg, type = "err") {
  el.className = "alert show " + type;
  el.textContent = msg;
}

export function busy(btn, on, label) {
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.textContent = label || "Please wait..."; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

/* Admin (email + password) */
export async function adminLogin(email, password) {
  const f = await firebase();
  const cred = await f.A.signInWithEmailAndPassword(f.auth, email, password);
  return cred.user;
}
export async function adminCreate(email, password) {
  const f = await firebase();
  const cred = await f.A.createUserWithEmailAndPassword(f.auth, email, password);
  await f.A.sendEmailVerification(cred.user);
  return cred.user;
}
export async function resendVerification() {
  const f = await firebase();
  if (f.auth.currentUser) await f.A.sendEmailVerification(f.auth.currentUser);
}

export async function sendReset(email) {
  const f = await firebase();
  await f.A.sendPasswordResetEmail(f.auth, email);
}

/* Show / hide password: adds an eye button inside every password box */
function addEyes() {
  const eye = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOff = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24M1 1l22 22"/></svg>';
  document.querySelectorAll('input[type="password"]:not([data-eye])').forEach(inp => {
    inp.dataset.eye = "1";
    const wrap = document.createElement("div");
    wrap.className = "pw-wrap";
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "pw-eye";
    btn.setAttribute("aria-label", "Show password"); btn.title = "Show password";
    btn.innerHTML = eye;
    btn.addEventListener("click", () => {
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.innerHTML = show ? eyeOff : eye;
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.title = show ? "Hide password" : "Show password";
      inp.focus({ preventScroll: true });
    });
    wrap.appendChild(btn);
  });
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addEyes); else addEyes();
}
