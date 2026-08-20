# Lessons

Patterns learned from corrections during this project. Reviewed at the start of each
session working on whatifcalc.

## Verify third-party API error shapes empirically, not from memory or a plan doc

When a plan (even one backed by a subagent's live curl testing) states an external API's
error response shape (e.g. "not-found returns HTTP 200 with a null result"), re-verify
that specific claim with a real request during implementation, not just at planning time —
it can vary by ticker/endpoint/moment. Yahoo Finance's `chart` API returns its
`chart.result: null` "not found" body under **HTTP 404**, not 200, for at least some
inputs. Code that branches on `res.ok` before parsing the body will misclassify a
perfectly informative 404 as a generic upstream failure.

**Why**: caught this by actually running `wrangler pages dev` and curling the not-found
path end-to-end during Phase 6 verification, rather than trusting the Phase-2 plan's
stated response shape. The plan's own live testing had used a different invalid ticker
whose response may have differed, or the assumption was simply wrong from the start.

**How to apply**: for any external API integration, verification must include actually
exercising every documented error path against the live endpoint, not just the happy
path — and status-code branching should never skip body parsing when the body might
contain the actual error detail (many JSON APIs put structured errors in 4xx bodies).

## Cloudflare Pages: account_id belongs in an env var, not wrangler.toml

`account_id` in `wrangler.toml` is valid for Workers (`wrangler deploy`) but Pages
config validation rejects it outright ("Configuration file for Pages projects does not
support 'account_id'"). Use `CLOUDFLARE_ACCOUNT_ID` as an environment variable at
deploy time instead — it's not persisted in the repo, which is arguably better anyway
since it's an environment-specific detail, not project source.

**Why**: hit this directly — added it to wrangler.toml first (reasonable-looking fix
for wrangler's own suggested error message), got a hard validation error on `wrangler
pages deploy`, had to remove it and re-verify with the env var instead. wrangler's own
error text is written generically for both Workers and Pages and doesn't flag this
distinction.

**How to apply**: for Cloudflare *Pages* projects specifically, never add `account_id`
to wrangler.toml — always resolve it via `CLOUDFLARE_ACCOUNT_ID` in the shell/CI
environment.

## Cloudflare API tokens for wrangler need Account Settings:Read, and a scoped Account Resource

A custom API token scoped only to "Account | Cloudflare Pages | Edit" authenticates
fine (`/user/tokens/verify` succeeds) but `wrangler whoami` / `wrangler pages project
list` still fail with "Failed to retrieve account IDs" — wrangler needs to enumerate
accounts first, which requires "Account | Account Settings | Read" as a separate
permission. Even after adding that permission, the account list can still come back
empty if the token's "Account Resources" scope wasn't explicitly set to the account (or
"All accounts") during creation.

**Why**: this cost two round trips (add permission, still broken; then had to bypass
account auto-detection entirely by getting the account ID directly and passing it via
`CLOUDFLARE_ACCOUNT_ID`, which sidesteps the whole `/accounts` listing call).

**How to apply**: when setting up a Cloudflare API token for wrangler non-interactively,
either (a) grant both `Cloudflare Pages:Edit` and `Account Settings:Read`, and
double-check "Account Resources" is scoped to the right account — or (b) skip
account auto-detection entirely by supplying `CLOUDFLARE_ACCOUNT_ID` directly (get it
from the dashboard URL or the Workers & Pages overview page) — path (b) is more
reliable and needs one less permission.

## OAuth browser login (`wrangler login`) doesn't work in this environment

`wrangler login` opens a `localhost` OAuth callback and waits for a browser redirect;
in this sandboxed/remote shell there's no reachable browser, so it times out
("Timed out waiting for authorization code"). Also, this environment has no real TTY,
so interactive terminal apps like `nano` fail ("Standard input is not a terminal") —
a heredoc (`cat > file << 'EOF' ... EOF`) works fine as a one-shot alternative for
getting multi-line/secret input into a file without an interactive editor.

**Why**: hit both failures directly while setting up Cloudflare deploy auth.

**How to apply**: for any CLI tool needing OAuth login in this project's environment,
go straight to an API-token-based non-interactive auth path instead of attempting the
browser OAuth flow first — it will not work here. For writing secrets to a file, use a
heredoc, not an interactive editor.
