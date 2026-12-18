import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./core.js";
import { once } from "node:events";
import WebSocket from "ws";
test("multi-account workflow", async (t) => {
  const origin = "http://localhost:8123";
  const { server, db } = createApp(origin, ":memory:");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  t.after(() => {
    server.close();
    db.close();
  });
  const cookies = {};
  async function call(
    name,
    path,
    data,
    status = 200,
    method = data ? "POST" : "GET",
    source = origin,
  ) {
    const res = await fetch(url + "/api/" + path, {
      method,
      headers: {
        cookie: cookies[name] || "",
        origin: source,
        "Content-Type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const body = await res.json();
    assert.equal(res.status, status, path + " " + JSON.stringify(body));
    if (res.headers.has("set-cookie") && path !== "logout")
      cookies[name] = res.headers.get("set-cookie").split(";")[0];
    return body;
  }
  const password = "long-test-password";
  await call("amy", "register", { name: "amy", password: "short" }, 400);
  await call(
    "amy",
    "register",
    { name: "amy", password },
    403,
    "POST",
    "https://invalid.example",
  );
  for (const name of ["amy", "bob", "eve"])
    await call(name, "register", { name, password });
  await call("amy", "logout", {});
  assert.equal((await call("amy", "me")).name, null);
  await call("amy", "login", { name: "amy", password: password + "x" }, 401);
  await call("amy", "login", { name: "amy", password });
  await call("anon", "projects", null, 401);
  const { id } = await call("amy", "projects", { title: "Engineering" }, 201);
  const base = "projects/" + id;
  await call("eve", base, null, 404);
  await call("amy", base + "/members", { name: "bob" });
  await call("bob", base + "/members", { name: "eve" }, 403);
  const ws = new WebSocket(url.replace("http", "ws") + "/live", {
    origin,
    headers: { cookie: cookies.bob },
  });
  await once(ws, "open");
  t.after(() => ws.terminate());
  const message = once(ws, "message");
  const path = base + "/tasks";
  await call("amy", path, { title: "Test", assignee: 3 }, 400);
  const created = await call("amy", path, { title: "Test", assignee: 2 });
  assert.equal(JSON.parse((await message)[0]).by, "amy");
  const task = path + "/" + created.id;
  await call("bob", task, { stage: 2, version: 1 }, 200, "PATCH");
  await call("amy", task, { stage: 0, version: 1 }, 409, "PATCH");
  await call("eve", task + "/comments", { body: "x" }, 404);
  await call("bob", task + "/comments", { body: "Ready" });
  assert.equal((await call("amy", base)).comments[0].body, "Ready");
  await call("amy", task, { version: 2 }, 200, "DELETE");
  assert.equal((await call("amy", base)).comments.length, 0);
});
