import { WebSocketServer } from "ws";
export default function routes({
  app,
  server,
  origin,
  session,
  db,
  run,
  one,
  all,
  transaction,
  check,
  field,
  auth,
}) {
  db.exec(`
CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY,title TEXT,owner INTEGER REFERENCES users);
CREATE TABLE IF NOT EXISTS members(project INTEGER REFERENCES projects,user INTEGER REFERENCES users,PRIMARY KEY(project,user));
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,project INTEGER REFERENCES projects,title TEXT,description TEXT,stage INTEGER CHECK(stage BETWEEN 0 AND 3),priority TEXT,label TEXT,due TEXT,assignee INTEGER,version INTEGER DEFAULT 1,FOREIGN KEY(project,assignee) REFERENCES members);
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,task INTEGER REFERENCES tasks ON DELETE CASCADE,author INTEGER REFERENCES users,body TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,project INTEGER REFERENCES projects,actor INTEGER REFERENCES users,action TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
`);
  const member = (project, user) =>
    one("SELECT 1 FROM members WHERE project=? AND user=?", project, user);
  const sockets = new WebSocketServer({
    server,
    path: "/live",
    maxPayload: 256,
    verifyClient: ({ req }) => req.headers.origin === origin && !!session(req),
  });
  sockets.on("connection", (socket, req) => {
    socket.req = req;
    socket.on("error", () => socket.terminate());
  });
  function record(req, action) {
    const project = req.project.id;
    run(
      "INSERT INTO events(project,actor,action) VALUES(?,?,?)",
      project,
      req.user.id,
      action,
    );
    for (const socket of sockets.clients) {
      const viewer = session(socket.req);
      if (!viewer) socket.close();
      else if (member(project, viewer.id) && socket.readyState === 1)
        socket.send(JSON.stringify({ project, action, by: req.user.name }));
    }
  }
  app.use("/api/projects", auth);
  app.get("/api/projects", (req, res) =>
    res.json(
      all(
        "SELECT id,title FROM projects JOIN members ON project=id WHERE user=? ORDER BY id DESC",
        req.user.id,
      ),
    ),
  );
  app.post("/api/projects", (req, res) => {
    const id = transaction(() => {
      const id = run(
        "INSERT INTO projects(title,owner) VALUES(?,?)",
        field(req.body.title, 60),
        req.user.id,
      ).lastInsertRowid;
      run("INSERT INTO members VALUES(?,?)", id, req.user.id);
      return id;
    });
    res.status(201).json({ id });
  });
  const base = "/api/projects/:project";
  app.use(base, (req, res, next) => {
    req.project = one("SELECT * FROM projects WHERE id=?", req.params.project);
    check(
      req.project && member(req.project.id, req.user.id),
      "Board unavailable",
      404,
    );
    next();
  });
  app.get(base, (req, res) => {
    const { id, title, owner } = req.project;
    res.json({
      id,
      title,
      owner: owner === req.user.id,
      members: all(
        "SELECT id,name FROM users JOIN members ON id=user WHERE project=?",
        id,
      ),
      tasks: all("SELECT * FROM tasks WHERE project=? ORDER BY id DESC", id),
      comments: all(
        "SELECT c.*,name FROM comments c JOIN tasks t ON task=t.id JOIN users u ON author=u.id WHERE t.project=? ORDER BY c.id",
        id,
      ),
      events: all(
        "SELECT action,name,created FROM events JOIN users ON actor=users.id WHERE project=? ORDER BY events.id DESC LIMIT 60",
        id,
      ),
    });
  });
  app.post(base + "/members", (req, res) => {
    check(
      req.project.owner === req.user.id,
      "Only the owner can add members",
      403,
    );
    const user = one(
      "SELECT id,name FROM users WHERE name=?",
      field(req.body.name, 24),
    );
    check(user, "Ask your teammate to register first", 404);
    check(
      run("INSERT OR IGNORE INTO members VALUES(?,?)", req.project.id, user.id)
        .changes,
      "Already a member",
      409,
    );
    record(req, "added @" + user.name);
    res.json({});
  });
  const path = base + "/tasks";
  app.use(path + "/:task", (req, res, next) => {
    req.task = one(
      "SELECT * FROM tasks WHERE id=? AND project=?",
      req.params.task,
      req.project.id,
    );
    check(req.task, "Task unavailable", 404);
    next();
  });
  function save(req, res) {
    const {
      title,
      description = "",
      priority = "Normal",
      stage = 0,
      due = "",
      label = "",
      assignee = null,
      version,
    } = { ...req.task, ...req.body };
    check(
      Number.isInteger(stage) &&
        stage >= 0 &&
        stage <= 3 &&
        ["Low", "Normal", "High"].includes(priority),
    );
    check(
      typeof description === "string" &&
        description.length <= 2000 &&
        typeof label === "string" &&
        label.length <= 24,
    );
    check(
      due === "" ||
        (typeof due === "string" &&
          /^\d{4}-\d\d-\d\d$/.test(due) &&
          Number.isFinite(Date.parse(due)) &&
          new Date(due).toISOString().startsWith(due)),
      "Invalid deadline",
    );
    check(
      assignee === null ||
        (Number.isInteger(assignee) && member(req.project.id, assignee)),
      "Choose a project member",
    );
    const args = [
      field(title, 120),
      description,
      priority,
      stage,
      due,
      label,
      assignee,
    ];
    let id = req.task?.id;
    if (id) {
      check(
        req.body.version === req.task.version,
        "Another edit was saved. Reopen this task.",
        409,
      );
      run(
        "UPDATE tasks SET title=?,description=?,priority=?,stage=?,due=?,label=?,assignee=?,version=version+1 WHERE id=?",
        ...args,
        id,
      );
    } else
      id = run(
        "INSERT INTO tasks(title,description,priority,stage,due,label,assignee,project) VALUES(?,?,?,?,?,?,?,?)",
        ...args,
        req.project.id,
      ).lastInsertRowid;
    record(
      req,
      (req.task ? "updated " : "created ") +
        title +
        " · " +
        ["Backlog", "In progress", "Review", "Done"][stage],
    );
    res.json({ id });
  }
  app.post(path, save);
  app.patch(path + "/:task", save);
  app.delete(path + "/:task", (req, res) => {
    check(
      req.task.version === req.body.version,
      "Task changed. Reopen it.",
      409,
    );
    run("DELETE FROM tasks WHERE id=?", req.task.id);
    record(req, "deleted " + req.task.title);
    res.json({});
  });
  app.post(path + "/:task/comments", (req, res) => {
    run(
      "INSERT INTO comments(task,author,body) VALUES(?,?,?)",
      req.task.id,
      req.user.id,
      field(req.body.body, 1000),
    );
    record(req, "commented on " + req.task.title);
    res.json({});
  });
}
