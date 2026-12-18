import {
  $,
  root,
  esc as e,
  api,
  bind,
  modal,
  login,
  toast,
  dialog,
  icon,
  report,
} from "./ui.js";
const stages = ["Backlog", "In progress", "Review", "Done"];
const logo = `<strong class="logo"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><path fill="#c3e2a6" d="M2 14A12 12 0 0 1 14 2h14L16 14Zm0 14V16h14L4 28Zm15-12a11 11 0 0 1 11 11H17Z"/></svg>Relay</strong>`;
let me,
  board,
  projects,
  revision = 0,
  filter = "",
  drag;
const path = () => "projects/" + board.id;
const task = (id) => board.tasks.find((t) => t.id === Number(id));
const options = (values, current) =>
  values
    .map(
      (v, i) =>
        `<option value="${i}" ${i === current ? "selected" : ""}>${v}</option>`,
    )
    .join("");
function card(t) {
  const user = board.members.find((m) => m.id === t.assignee);
  return `<button draggable="true" class="card" data-act="edit" data-id="${t.id}">
<span class="row"><small>RL-${t.id}</small><small class="${t.priority}">${icon(t.priority)}${t.priority}</small></span>
<strong>${e(t.title)}</strong>${t.label ? `<span class="tag">${e(t.label)}</span>` : ""}
<span class="row"><small>${t.due ? icon("clock") + " " + t.due : ""} ${icon("chat")} ${board.comments.filter((c) => c.task === t.id).length}</small><span class="avatar" title="${e(user?.name || "Unassigned")}">${user ? user.name.slice(0, 2).toUpperCase() : "–"}</span></span></button>`;
}
function columns() {
  $("#columns").innerHTML = stages
    .map((name, i) => {
      const tasks = board.tasks.filter(
        (t) => t.stage === i && (!filter || t.assignee === me.id),
      );
      return `<section data-stage="${i}"><div class="row"><h2>${icon(["backlog", "progress", "review", "done"][i])}${name} <small>${tasks.length}</small></h2><button data-act="add" data-stage="${i}" aria-label="Add to ${name}">${icon("plus")}</button></div>
${tasks.map(card).join("") || '<p class="empty">No tasks here</p>'}</section>`;
    })
    .join("");
}
async function refresh(id = board?.id) {
  const rev = ++revision;
  const list = await api("projects");
  const selected = list.find((p) => p.id === id) || list[0];
  const data = selected && (await api("projects/" + selected.id));
  if (rev !== revision) return;
  projects = list;
  board = data;
  if (board) me.id = board.members.find((m) => m.name === me.name).id;
  root.innerHTML = `<aside>${logo}<div class="row"><small>PROJECTS</small><button data-act="project" aria-label="New project">${icon("plus")}</button></div>
${projects.map((p) => `<button class="${p.id === board.id ? "active" : ""}" data-act="switch" data-id="${p.id}">${icon("board")}${e(p.title)}</button>`).join("")}
<div class="row account">${e(me.name)}<button data-act="logout" aria-label="Sign out">${icon("exit")}</button></div></aside>
<article>${
    board
      ? `<header class="row"><span>Workspace &nbsp; / &nbsp; Board</span><button data-act="activity">${icon("clock")} Activity</button></header>
<div class="row title"><h1>${e(board.title)}</h1><button class="primary" data-act="add">${icon("plus")} New task</button></div>
<div class="row tools"><div><button class="${!filter ? "selected" : ""}" data-act="all">All tasks</button><button class="${filter ? "selected" : ""}" data-act="mine">Assigned to me</button></div>
<button data-act="members">${icon("user")} Team · ${board.members.length}</button></div><div id="columns"></div>`
      : `<h1>Start your first board</h1><p>Organize a project and add teammates by username.</p><button class="primary" data-act="project">Create project</button>`
  }</article>`;
  if (board) columns();
}
function editor(t = {}, stage = 0) {
  modal(
    t.id ? "RL-" + t.id : "New task",
    `<form data-act="save" data-id="${t.id || ""}" data-version="${t.version || 0}">
<label>Task title<input name="title" required maxlength="120" value="${e(t.title)}"></label>
<label>Description<textarea name="description" maxlength="2000">${e(t.description)}</textarea></label>
<div class="pair"><label>Status<select name="stage">${options(stages, t.stage ?? stage)}</select></label>
<label>Priority<select name="priority">${["Low", "Normal", "High"].map((p) => `<option ${p === (t.priority || "Normal") ? "selected" : ""}>${p}</option>`).join("")}</select></label>
<label>Assignee<select name="assignee"><option value="">Unassigned</option>${board.members.map((m) => `<option value="${m.id}" ${m.id === t.assignee ? "selected" : ""}>${e(m.name)}</option>`).join("")}</select></label>
<label>Due date<input type="date" name="due" value="${e(t.due)}"></label></div>
<label>Label<input name="label" maxlength="24" value="${e(t.label)}"></label><button class="primary">Save task</button></form>
${
  t.id
    ? `<button data-act="remove" data-id="${t.id}" data-version="${t.version}">Delete task</button>
<h3>Comments</h3>${board.comments
        .filter((c) => c.task === t.id)
        .map(
          (c) =>
            `<p><b>${e(c.name)}</b> · ${c.created} UTC<br>${e(c.body)}</p>`,
        )
        .join("")}
<form data-act="comment" data-id="${t.id}"><label>New comment<input required name="body" maxlength="1000"></label><button class="primary">Comment</button></form>`
    : ""
}`,
  );
}
async function mutate(url, data, method) {
  const result = await api(url, data, method);
  dialog.close();
  await refresh(url === "projects" ? result.id : board.id);
  toast("Saved");
}
bind({
  project: () =>
    modal(
      "Create project",
      '<form data-act="create"><label>Project name<input required name="title" maxlength="60"></label><button class="primary">Create board</button></form>',
    ),
  create: (d) => mutate("projects", d),
  switch: (_, el) => {
    filter = "";
    return refresh(+el.dataset.id);
  },
  all: () => {
    filter = "";
    return refresh();
  },
  mine: () => {
    filter = "mine";
    return refresh();
  },
  members: () =>
    modal(
      "Project team",
      board.members.map((m) => `<p>${e(m.name)}</p>`).join("") +
        (board.owner
          ? '<form data-act="invite"><label>Registered username<input name="name" required></label><button class="primary">Add member</button></form>'
          : ""),
    ),
  invite: (d) => mutate(path() + "/members", d),
  activity: () =>
    modal(
      "Recent activity",
      board.events
        .map(
          (v) =>
            `<p><b>${e(v.name)}</b> ${e(v.action)}<br><small>${v.created} UTC</small></p>`,
        )
        .join("") || "<p>No changes yet.</p>",
    ),
  add: (_, el) => editor({}, Number(el.dataset.stage || 0)),
  edit: (_, el) => editor(task(el.dataset.id)),
  save: (d, { dataset: { id, version } }) =>
    mutate(
      path() + "/tasks" + (id ? "/" + id : ""),
      {
        ...d,
        stage: +d.stage,
        assignee: +d.assignee || null,
        version: +version,
      },
      id ? "PATCH" : "POST",
    ),
  remove: (_, el) => {
    if (confirm("Delete this task and its comments?"))
      return mutate(
        path() + "/tasks/" + el.dataset.id,
        { version: +el.dataset.version },
        "DELETE",
      );
  },
  comment: (d, el) =>
    mutate(path() + "/tasks/" + el.dataset.id + "/comments", d),
});
root.ondragstart = (event) => {
  drag = task(event.target.dataset.id);
  event.dataTransfer.setData("text/plain", String(drag.id));
};
root.ondragover = (event) => {
  const col = event.target.closest("section");
  if (col && drag) {
    event.preventDefault();
    $(".over")?.classList.remove("over");
    col.classList.add("over");
  }
};
root.ondragend = () => {
  drag = null;
  $(".over")?.classList.remove("over");
};
root.ondrop = (event) => {
  event.preventDefault();
  const col = event.target.closest("section");
  if (drag && col)
    mutate(
      path() + "/tasks/" + drag.id,
      { version: drag.version, stage: +col.dataset.stage },
      "PATCH",
    ).catch(report);
};
function live() {
  const socket = new WebSocket(location.origin.replace("http", "ws") + "/live");
  socket.onopen = () => refresh().catch(report);
  socket.onmessage = (event) => {
    const { by, action } = JSON.parse(event.data);
    if (by !== me.name) {
      toast(by + " " + action);
      refresh().catch(report);
    }
  };
  socket.onclose = () =>
    setTimeout(async () => {
      try {
        if ((await api("me")).name === me.name) live();
        else location.reload();
      } catch {
        setTimeout(live, 5000);
      }
    }, 3000);
}
try {
  me = await api("me");
  if (me.name) {
    await refresh();
    live();
  } else
    root.innerHTML = `<aside>${logo}</aside><article class="welcome"><small>TEAM WORKSPACE</small><h1>From backlog<br>to done.</h1><p>Plan work, assign owners and review progress together.</p><button class="primary" data-act="signup">Create account</button><button data-act="signin">Sign in</button></article>`;
} catch (error) {
  report(error);
}
