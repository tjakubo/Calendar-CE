# A test Radicale for shared calendars

A throwaway Radicale with five test logins, to check that the app finds the
calendars other users share with a login (`findSharedHomes`, "Look for shared
calendars"). It is for testing only: its passwords are public.

| Login    | Password        | What it is                                    |
| -------- | --------------- | --------------------------------------------- |
| `alice`  | `calendar-test` | reads and writes `family` and `team`          |
| `bob`    | `calendar-test` | reads and writes `family`, only reads `team`  |
| `carol`  | `calendar-test` | shares nothing and is shown nothing           |
| `family` | `calendar-test` | the account that holds the shared calendars   |
| `team`   | `calendar-test` | the same, a second one                        |

The rights are in `radicale/rights`.

## Deploy (Komodo)

Create a stack from this folder: `compose.yaml` with `tests/` as the run
directory, so `./radicale` is found. It publishes port `5299` (set
`RADICALE_PORT` in the stack's environment to change it).

- The files in `radicale/` must be readable by everyone (`644`): the server
  runs as an unprivileged user inside the container.
- The data is in the named volume `radicale-data`, not in a host folder. Remove
  it by destroying the stack with its volumes (or `docker compose down -v`).
- Keep the port on your home network. Anyone who reaches it can sign in.

## Run the test

```sh
SHARED_TEST_URL=http://docker.lan:5299/ npm test -- shared.integration
```

The test creates calendars named `... (itest)` under `family` and `team`, and
removes them again.
