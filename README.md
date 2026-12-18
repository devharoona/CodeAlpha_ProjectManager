# Relay — shared project boards

Organize work across private boards. Assign teammates, label tasks, set priorities and due dates, discuss cards and review recent changes. Move cards by dragging or using the status selector.

![Desktop workflow](docs/1440.png)

[Mobile screenshot](docs/390.png) · [Engineering walkthrough](docs/engineering.md)

## Video lessons

Each silent, captioned animation runs for 16 seconds. Open a lesson and choose **View raw** or **Download raw file** if GitHub does not show a player.

| Lesson | What to watch for |
| --- | --- |
| [1. Frontend, backend and database](docs/lessons/1.mp4) | Follow a catalog request from the browser to SQLite and back. |
| [2. Signing in](docs/lessons/2.mp4) | See how password verification leads to a session cookie. |
| [3. REST APIs](docs/lessons/3.mp4) | Match each HTTP method to a task operation in Relay. |
| [4. Inside checkout](docs/lessons/4.mp4) | Follow a Folio order through validation and a database transaction. |
| [5. Live collaboration](docs/lessons/5.mp4) | See how a WebSocket event tells a teammate to refresh the board. |

[Animation source](docs/lessons/render.py) · [Project-specific engineering lessons](#engineering-lessons)

## Run locally

Use Node.js 26 and npm. Run these commands from the repository root.

```sh
npm ci
npm test
npm start
```

Open [localhost](http://localhost:3100). Use that hostname consistently because the server checks the browser origin. The first start creates data.sqlite. Copy .env.example to .env only for overrides. Keep .env and the database outside version control. Screenshots use isolated example accounts. 

Register in two browser profiles. In the first, create a project and use Team to add the second username. This grants access immediately. Assign a card and move it in the other window. Check Activity in the first window. The owner controls membership. All members can edit and delete tasks. Comments disappear with their task. Live notices are ephemeral. Reopen an open editor to see another person's edits.

## Architecture

Vanilla HTML, CSS and ES modules run in the browser. Express serves both assets and JSON. A single Node process owns the SQLite database. The unit of deployment is one application.

| File | Responsibility |
| --- | --- |
| server.js | Environment and listener |
| core.js | Express middleware, parameterized SQL helpers, session lifecycle |
| routes.js | Domain schema, validation and access rules |
| public/ui.js | Fetch, dialog, icons, escaping and event dispatch |
| public/app.js | Views and workflow state |
| public/base.css, style.css | Shared controls and product styling |
| app.test.js | Integration tests with temporary in-memory data |

Users have many sessions. Username uniqueness ignores case. Projects reference owners. The members join table connects users and projects. Each task references its board, and its optional assignee must belong to that board through a composite foreign key. Tasks have many comments. Project events retain the latest activity shown in the UI.

## JSON API

Prefix routes with `/api`. Send JSON, the session cookie and the configured Origin on writes, including an empty object for logout. Errors normally return an error field. Handle 400 for bad input, 401 for missing authentication, 403 for forbidden operations, 404 for missing resources, 409 for conflicts and 429 for throttling.

| Method | Path | Input or result |
| --- | --- | --- |
| POST | /register, /login | name and password, returns name and sets cookie |
| GET | /me | name or null |
| POST | /logout | Revokes the current token |
| GET, POST | /projects | List joined projects or create with title |
| GET | /projects/:id | Board, members, tasks, comments and recent events |
| POST | /projects/:id/members | Owner supplies registered name |
| POST | /projects/:id/tasks | title, optional description, priority (Low, Normal, High), stage (0–3), label, due (YYYY-MM-DD), assignee (member ID or null) |
| PATCH, DELETE | /projects/:id/tasks/:task | Current version plus changed fields for PATCH |
| POST | /projects/:id/tasks/:task/comments | body |

Connect a WebSocket to `/live` using the same origin and session. Change messages contain project, action and by. Reload the canonical board after a message or reconnect.

## Verification and deployment

Run `npm test` to exercise real HTTP handlers against an isolated database. Read app.test.js for request examples. Run `npm audit --omit=dev` before releases. Repeat the workflow above in separate browser profiles and check keyboard navigation, narrow screens, offline recovery and failed validation.

Use one Node 26 process on a host with persistent disk. Install with `npm ci --omit=dev`. Set DB to a private absolute path on that disk, PORT to the internal port and ORIGIN to the exact public HTTPS origin without a trailing slash. Keep the default loopback listener behind a local TLS reverse proxy or set HOST to 0.0.0.0 on an isolated container network. Forward WebSocket upgrades at /live. Start with `npm start`. Check /api/me, registration and logout over HTTPS. Secure cookies depend on the HTTPS origin.

Before public use, configure per-client throttling at the proxy and verify forwarded IP handling. The built-in limiter sees the proxy IP by default. Restrict database access, back up with SQLite's backup API, rehearse restores and introduce versioned migrations before changing an existing schema. Avoid ephemeral filesystems. For multiple instances, move to PostgreSQL and shared rate limits plus shared event delivery. This repository does not include hosted infrastructure, account recovery or production monitoring.

## Engineering lessons

### 1. Identity and access

Start with createApp in core.js. Middleware runs in order. Express parses bounded JSON, checks the origin on writes and resolves a cookie. The auth function stops anonymous requests. Registration uses asynchronous scrypt with a random salt. Login derives the same bytes and compares them with timingSafeEqual. Only a digest of the random session token is persisted. A logout deletes that row.

A signed stateless token can reduce reads but makes immediate revocation harder. Here a database query buys immediate revocation on the next HTTP request. HttpOnly limits script access to the cookie. It cannot prevent a malicious script from making requests, so keep escaping untrusted text in UI templates. In review, distinguish authentication (who is this?) from authorization (may this person act on this record?).

### 2. Model the business rule

Read member and save in routes.js. A user belongs to many projects. A project has many users. Two foreign keys in members express that relationship. The query SELECT 1 FROM members WHERE project=? AND user=? answers a yes/no question without loading an entire team. Bound parameters keep data separate from SQL syntax.

Follow the project guard and then the task guard. Knowing a valid task ID must never grant access through a different board. The database separately rejects a nonmember assignee. A JSON array of usernames would make both validation and renaming harder.

Two editors can read version 1. One saves version 2. The other receives 409 and must reopen the task. This works because the check and update are synchronous in a single process. With multiple writers put the version in the UPDATE predicate and check the affected row count.

### 3. Browser and transport

Open public/ui.js. bind delegates clicks and form submissions from the document, so newly rendered buttons still work. api awaits fetch and checks response.ok. A 409 resolves the fetch promise normally. Network errors reject it. Handle both. In public/app.js trace editor → save → mutate → refresh. POST creates a task, GET reads the board, PATCH updates a subset and DELETE removes it. These are CRUD operations mapped to HTTP resources. WebSockets carry change notices. HTTP still owns writes and the database owns truth. Polling would be simpler but repeatedly fetch unchanged data. For larger boards send scoped changes and paginate comments. WebRTC would serve peer media, which this app does not need.

### 4. Test like a reviewer

Run npm test and inspect app.test.js. Each account keeps its own cookie. Real HTTP and SQL catch mistakes mocked handlers miss. An in-memory database keeps runs independent but cannot prove restart persistence. Test that separately with a disposable file. Try removing the version check locally, run the suite and explain why the stale edit assertion fails. Restore the check before committing. Before shipping, test backups, browser accessibility, peak load and recovery from interrupted connections.

