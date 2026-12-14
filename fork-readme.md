# This fork

Changes in this fork on top of upstream Calendar CE (`sysoppl/calendar-ce`, based on 1.15.2). Each one is a separate commit.

## 1. Calendars that other users share with a login

Radicale has no sharing of its own. With a rights file, though, a login can read or write calendars that sit under another principal (for example `/family/` or `/team/`). A CalDAV client finds only the calendars in its own home, so these stayed invisible. Now the app finds them.

- **Discovery:** `CalDavClient.findSharedHomes` lists the folders next to the login's principal (one level, at most 25 candidates) and keeps those that hold calendars the login can read. 401 and network errors fail the scan; other HTTP errors skip a candidate.
- **Account:** the homes found are kept on the account as `sharedHomes`. Every sync lists the own home plus these. A shared home that answers 403 or 404 is dropped; any other error fails the sync, so no calendar is deleted locally by a bad answer.
- **When it runs:** when a CalDAV account is added, and with the new "Look for shared calendars" button (Users icon) in the account's card under Settings → Calendars. It is not repeated on each sync.
- **Rights:** read-only shared calendars show as read-only.
- **Languages:** `account.findShared` and `account.findShared.done` in all 10 languages.

Needs a `[root] R` rule in Radicale's rights file so the root lists the collections the login may read; see `tests/radicale/rights`.

### The test stack (`tests/`)

A throwaway Radicale with five logins (`alice`, `bob`, `carol`, `family`, `team`; password `calendar-test`) and a rights file that shares `family` and `team` as described in `tests/README.md`. `tests/compose.yaml` deploys as a Komodo stack with `tests/` as the run directory: config files from `./radicale` (read-only), data in the named volume `radicale-data`, port 5299. Its passwords are public: keep it on the home network.

Live test against it:

```sh
SHARED_TEST_URL=http://docker.lan:5299/ npm test -- shared.integration
```

It is skipped when the variable is not set. The same checks passed against a local Radicale 3.5.0.

## 2. Taking over from another tab

Only one tab runs the app at a time (stores are written back whole, so two copies would overwrite each other). The other tabs show "Calendar CE is open in another tab" with a "Use here" button.

New per-user setting, Settings → General → "Tabs and windows" → "Take over from another tab" (web only):

- On: a waiting tab does what "Use here" does, as soon as you use it (visible and focused). A tab opened in the background waits until you come to it.
- A tab that is taken over from while you are using it yields: it loads as a normal waiting page and does not take the app back, so two tabs never pass it back and forth. A tab taken over from in the background takes it back when you come to it.
- The default comes from the server: `CALENDAR_AUTO_TAKEOVER=true` (also `1`, `yes`, `on`) in the container's environment, injected into the page at start-up like the privacy and terms links (no rebuild). The user's own choice wins; "Reset settings" returns to the default.
- Documented in the README's variable table, `deploy/calendar.env.example` and `docker-compose.yml`.

Not tried in a real browser with two tabs: covered by lock and component tests only.

## Building

Build the image as upstream does (`Dockerfile`, with `--build-arg VITE_APP_URL=https://your.domain`), tag it yourself and use that tag in the stack. Runtime settings go in the stack's environment (`CALENDAR_PROXY_ALLOW`, `CALENDAR_TRUST_PROXY`, `CALENDAR_AUTO_TAKEOVER`).
