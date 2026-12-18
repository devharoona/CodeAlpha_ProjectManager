export const $ = (s) => document.querySelector(s),
  root = $("#app"),
  dialog = $("dialog");
export const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const paths = {
  plus: "M5 12h14M12 5v14",
  close: "M6 6l12 12M18 6 6 18",
  exit: "M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7m3-12 4 4-4 4m-6-4h10",
  board:
    "M6 3.5h12A2.5 2.5 0 0 1 20.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5ZM8 8v8m4-8v4m4-4v6",
  chat: "M8 19H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-5l-5 3v-3ZM8 9h8m-8 5h5",
  clock: "M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18Zm0 4v5l3 2",
  user: "M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7ZM2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1m0-16a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 4 5v1",
  backlog: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z",
  progress: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18ZM12 6v12a6 6 0 0 0 0-12Z",
  review: "M2 12Q12-3 22 12 12 27 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  done: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18ZM8 12l3 3 5-6",
  Low: "M6 17v-4",
  Normal: "M6 17v-4m6 4V9",
  High: "M6 17v-4m6 4V9m6 8V5",
};
export const icon = (name) =>
  `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
let timer,
  pending = 0;
export function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (el.hidden = true), 4000);
}
export async function api(path, data, method = data ? "POST" : "GET") {
  if (++pending === 1) document.body.classList.add("busy");
  try {
    const response = await fetch("/api/" + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (response.status === 429)
      throw Error("Too many requests. Try again later.");
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    return result;
  } finally {
    if (!--pending) document.body.classList.remove("busy");
  }
}
export function modal(title, html) {
  dialog.innerHTML = `<div class="row"><h2 id="heading">${esc(title)}</h2><button aria-label="Close" data-act="close">${icon("close")}</button></div>${html}<p role="alert"></p>`;
  if (!dialog.open) dialog.showModal();
}
export function login(register = false) {
  modal(
    register ? "Create account" : "Sign in",
    `<form data-act="${register ? "register" : "login"}">
<label>Username<input autofocus name="name" autocomplete="username" required maxlength="24"></label>
<label>Password · 10 characters minimum<input name="password" type="password" autocomplete="${register ? "new" : "current"}-password" minlength="10" required></label>
<button class="primary">${register ? "Create account" : "Sign in"}</button></form>
<button data-act="${register ? "signin" : "signup"}">${register ? "Already registered? Sign in" : "New here? Create account"}</button>`,
  );
}
export function report(error) {
  if (dialog.open) $("dialog [role=alert]").textContent = error.message;
  else toast(error.message);
}
export function bind(actions) {
  Object.assign(actions, {
    close: () => dialog.close(),
    signup: () => login(true),
    signin: () => login(),
    logout: () => api("logout", {}).then(() => location.reload()),
  });
  for (const key of ["register", "login"])
    actions[key] = async (data) => {
      await api(key, data);
      location.reload();
    };
  async function dispatch(el, data) {
    if (!el || el.inert) return;
    el.inert = true;
    try {
      await actions[el.dataset.act](data, el);
    } catch (error) {
      report(error);
    } finally {
      el.inert = false;
    }
  }
  document.addEventListener("click", (e) =>
    dispatch(e.target.closest("button[data-act]")),
  );
  document.addEventListener("submit", (e) => {
    e.preventDefault();
    dispatch(e.target, Object.fromEntries(new FormData(e.target)));
  });
}
