# Follow a request through Relay

## 1. Identity and access

Start with createApp in core.js. Middleware runs in order. Express parses bounded JSON, checks the origin on writes and resolves a cookie. The auth function stops anonymous requests. Registration uses asynchronous scrypt with a random salt. Login derives the same bytes and compares them with timingSafeEqual. Only a digest of the random session token is persisted. A logout deletes that row.

A signed stateless token can reduce reads but makes immediate revocation harder. Here a database query buys immediate revocation on the next HTTP request. HttpOnly limits script access to the cookie. It cannot prevent a malicious script from making requests, so keep escaping untrusted text in UI templates. In review, distinguish authentication (who is this?) from authorization (may this person act on this record?).

## 2. Model the business rule

Read member and save in routes.js. A user belongs to many projects. A project has many users. Two foreign keys in members express that relationship. The query SELECT 1 FROM members WHERE project=? AND user=? answers a yes/no question without loading an entire team. Bound parameters keep data separate from SQL syntax.

Follow the project guard and then the task guard. Knowing a valid task ID must never grant access through a different board. The database separately rejects a nonmember assignee. A JSON array of usernames would make both validation and renaming harder.

Two editors can read version 1. One saves version 2. The other receives 409 and must reopen the task. This works because the check and update are synchronous in a single process. With multiple writers put the version in the UPDATE predicate and check the affected row count.

## 3. Browser and transport

Open public/ui.js. bind delegates clicks and form submissions from the document, so newly rendered buttons still work. api awaits fetch and checks response.ok. A 409 resolves the fetch promise normally. Network errors reject it. Handle both. In public/app.js trace editor → save → mutate → refresh. POST creates a task, GET reads the board, PATCH updates a subset and DELETE removes it. These are CRUD operations mapped to HTTP resources. WebSockets carry change notices. HTTP still owns writes and the database owns truth. Polling would be simpler but repeatedly fetch unchanged data. For larger boards send scoped changes and paginate comments. WebRTC would serve peer media, which this app does not need.

## 4. Test like a reviewer

Run npm test and inspect app.test.js. Each account keeps its own cookie. Real HTTP and SQL catch mistakes mocked handlers miss. An in-memory database keeps runs independent but cannot prove restart persistence. Test that separately with a disposable file. Try removing the version check locally, run the suite and explain why the stale edit assertion fails. Restore the check before committing. Before shipping, test backups, browser accessibility, peak load and recovery from interrupted connections.
