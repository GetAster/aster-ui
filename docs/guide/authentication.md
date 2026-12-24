# Recover an expired session

A session can expire while a user sends a message, saves an edit or waits for a
background refresh. Put recovery around the transport once so every connected
control can wait for sign-in without losing its draft.

[Try the mock mail workspace](../playground/mail.html). Start a message, open **Demo controls**, choose
**Expire session**, then send it. The dialog offers simulated passkey, email and
SSO flows adapted from Aster's account-access preview. Nothing is sent outside
the local mock service. Cancelling sign-in leaves the draft available for retry.
Try formatting the message and attaching a file before expiring the session,
then switch to another draft. The editor, attachments and error stay with the
original draft. After signing in, retry and reopen the message from Sent.
Reply fills the recipient, subject and quoted message without marking the draft
as edited. Closing an untouched reply returns to the reader. After making an
edit, closing asks whether to discard it.

The sample mailbox adapts conversations from Sinabis GmbH's
[Sinabis Oil synthetic email dataset](https://huggingface.co/datasets/sinabis-group/sinabis-1k-synthetic-emails)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The showcase
selects conversations, changes the mailbox owner's identity and address
domains, shortens quotations, and assigns folders and read state. The opening
North Dock conversation and Arabic and Hebrew threads were written for Aster.

## Connect your authentication mechanism

```diagram
{
  "source": "docs/diagrams/authentication-recovery.svg",
  "narrow": "docs/diagrams/authentication-recovery-narrow.svg",
  "description": "Eligible requests challenged with 401 share one recovery, wait for fresh credentials, and replay at most once per challenged operation."
}
```

Read this sequence from top to bottom. It shows successful recovery for replayable
operations; a blocked write fails before sign-in starts. Requests arriving during
recovery wait before sending. Recovery cancellation or failure leaves the
application to show the error and preserve the draft.



```typescript
import { Authentication, DataContext, fetchTransport } from '@getaster/data';

const authentication = new Authentication({
  // Include the tenant as well as the account. Use your SDK's verified identity.
  identity: () => session.accountKey,
  credentials: async () => ({ Authorization: `Bearer ${await session.accessToken()}` }),
  recover: async ({ signal }) => {
    // Your implementation can renew silently, then offer interactive sign-in.
    // Resolve only when fresh credentials are ready; honour cancellation.
    await session.restore({ signal });
  },
  timeoutMs: 120_000,
});

const ctx = await DataContext.connect(
  authentication.wrap(fetchTransport('/odata')),
);
```

`session` above is your application or identity-provider integration; Aster does
not supply an identity provider. For cookie sessions, omit `credentials` and
configure `fetchTransport('/odata', { credentials: 'include' })` where appropriate.
Use an SDK or an unwrapped transport for sign-in itself so it cannot wait on its
own recovery. Only wrap services trusted to receive that context's credentials.

One coordinator represents one authentication context. Concurrent challenged
requests share recovery, and requests arriving during recovery wait before
sending. Late failures from the old credentials do not open another dialog after
successful recovery. Each challenged operation can be replayed once.

## Return useful API errors

The default trigger is **401**. Use **403** for access denied; it does not open
login. Return a `WWW-Authenticate` challenge with 401, rather than redirecting API
calls to an HTML login page. Network failures and CORS failures do not trigger
re-authentication. If you inspect challenge headers across origins, the server
must expose those headers through its CORS configuration.

For a legacy server, supply a narrow classifier:

```typescript
challenge: ({ response }) => response.status === 401 || (
  response.status === 403 && response.headers['x-session-state'] === 'expired'
),
```

This recovers reads. A write refused with such a status needs one more step: see
[Choose which operations may replay](#choose-which-operations-may-replay).

Treat ordinary permission denial separately. A login endpoint rejecting entered
credentials should display that failure in the login UI, without starting another
recovery cycle.

## Choose which operations may replay

Only GET is replayable by default. A rejected write throws
`AuthenticationError` with reason `replay-blocked` before opening login. Allow
writes only when the server guarantees the rejected operation was not applied,
or when a stable idempotency key and server deduplication make replay safe.

Even when `replay` allows it, a write is sent again only if the answer settles
that it was not applied:

| Answer to the write | What happens |
|---|---|
| A 401 that states no outcome, including one with an empty or HTML body | Sign in, then send once more |
| Any challenge that states `@AsterData.Outcome: "NotApplied"` on a 4xx, 501 or 503, or on a 507 with code `ResponseTooLarge` | Sign in, then send once more |
| One that states the write may have been applied, contradicts itself, claims `NotApplied` on another status such as 500, or whose JSON is cut off | The answer goes back to the caller. The outcome is unknown. |
| Any other status that states no outcome, such as a 403 your `challenge` recognises | `AuthenticationError` with reason `replay-blocked`. The outcome is unknown, so offer **Check status**. |

If your service answers an expired session with another status and always does so
before running the request, turn that answer into a 401 in your own transport:

```typescript
const service = fetchTransport('/odata');
const transport = authentication.wrap(async (request) => {
  const response = await service(request);
  const expired = response.status === 403 && response.headers['x-session-state'] === 'expired';
  return expired ? { ...response, status: 401 } : response;
});
const ctx = await DataContext.connect(transport, { serviceRoot: '/odata' });
```

If you rely on an idempotency key instead, send the write again yourself with the
same key after signing in.

The mail mock rejects expired sessions before touching data, so its explicit
policy is:

```javascript
replay: ({ response }) => response.status === 401,
```

This is a guarantee of that mock server, not a policy to copy blindly for another
API. Aster retains the original body, ETag and idempotency key across replay and
rebuilds credential headers for every send. It does not retry an ambiguous network
failure or assume aborting a dispatched write undoes it.

## Prevent duplicate submissions after a lost response

A customer sends a support request. The server creates it, but the connection
drops before the customer sees the ticket number. Signing in again restores
access. It tells you nothing about whether the request was created.

Give each submission a stable identity. In this example, one draft can raise
one ticket.

1. **Keep the draft ID.** Generate it before the first send and keep it with
   the draft across reconnects and page reloads. A new request gets a new ID,
   even when the text is identical.
2. **Enforce the rule on the server.** Authorise the operation and scope the
   lookup to the caller's account and permissions. Enforce uniqueness in the
   database, for example on `(account_id, draft_id)` when IDs are unique within
   an account. A lookup alone lets two simultaneous sends create two tickets.
3. **Handle repeat sends.** For the same submission, return the existing ticket
   if the caller can still read it. If two creates race, handle the uniqueness
   conflict by looking up the result under the same permissions. If the draft
   has changed, show the conflict so the customer can review it. Never silently
   treat new edits as saved.
4. **Offer Check status.** When `applied` is `"unknown"`, keep the draft and
   look up its ID. Show the ticket number if found. A missing result can mean
   the first request is still running. Only offer a retry with the same ID
   when the service enforces the rule above.

Disable Send while a save is in progress to catch double taps. Test the server
rule separately by dropping the response after commit and sending twice in
parallel. Expect one ticket, one set of side effects and no access from a
different account.

## Cancellation, account changes and feedback

A low-level `ODataRequest` accepts an `AbortSignal`. Cancelling one request leaves
other recovery waiters alive; cancelling all waiters aborts recovery. Call
`authentication.dispose()` when the owning context ends. Recovery has a five-minute
default deadline, configurable with `timeoutMs`, even if an integration ignores
abort. Your handler must honour its signal to close its own UI and release SDK work.

When `identity()` initially returns a stable key, switching accounts or tenants
fails waiting operations with `identity-changed`. Rebuild your data context,
record store and permissions for the new identity instead of replaying the old
account's operations. Returning undefined permits an initial login; provide the
stable key once signed in.

`authentication.recovering` is an immediate readonly signal. Bind it to
[ProgressStatus](./progress-status.md) for delayed silent-renewal feedback. An
interactive sign-in dialog should appear when user action is required. Keep
errors immediate and preserve the form or draft beneath it.

Failures expose a typed `reason`: `cancelled`, `timeout`, `failed`,
`identity-changed`, `retry-limit`, `replay-blocked` or `disposed`. Individual
caller cancellation preserves its AbortSignal reason. Successful recovery does
not imply the retried operation succeeds: validation, conflicts and permission
errors still flow through the normal data APIs.

## Put failures beside the affected task

Keep transport error details in the command state and translate them into useful
application text. The mail example shows a failed send above the same draft's
fields, with **Try sending again** and **Dismiss**. Refresh failures use one
workspace notification. Single-click previews a message; double-click or Enter
opens a keyed tab through Grid's cancellable `row-open` event.

CommandBar supports `formatError(error, action)` for application wording, or
`showErrors: false` when another surface owns feedback. The mail YAML selects the
latter so the same exception is not repeated in the toolbar, draft and footer.
Cancellation retains the draft; it does not display a successful-send message.

## Signing in again during a save

When a save meets an expired session, the work splits like this:

| Aster UI | Your application |
|---|---|
| Holds the refused request while your `recover` runs, and lets other requests wait for the same sign-in. | Shows its own sign-in, and resolves `recover` only when credentials work again. |
| Sends a refused request once more after signing in, for the same identity, and never a second time. It does this only when your `replay` allows it. | Allows `replay` only when your service refuses an expired session before doing anything, as a 401 means. A write refused with another status also needs `NotApplied` in the answer. |
| Never resends a write that failed for any other reason, such as a lost connection or a 5xx. | Decides what the person does next after such a failure. |
| Keeps the form's edits whatever happens, and reports a 401 as not saved (`applied: "no"`). [Problems](../reference/#class:Problems) then says "Sign in again to continue." with **Sign in**, and no **Check status**. | Gives Problems a `signIn` action. When the person cancels or sign-in fails, it starts sign-in again. |
| Keeps an earlier result unknown when the retry is refused, if the earlier save may have gone through. Problems then offers **Check status** beside **Sign in**. | Sends again from **Sign in** only when the outcome is `applied: "no"`. Otherwise it signs in and lets the person check first. |

```javascript
problems.actions = {
  signIn: async () => {
    if (edit.outcome.value?.applied === "no") return save();   // nothing went through: send it again
    await ctx.reload("Projects", key);                          // signs in through recovery; the person checks first
  },
};
```

[Try it](../playground/save-outcomes.html): choose **Expire session**, then
save, cancel the sign-in, and use **Sign in**.

## Read the working implementation

The [workspace YAML](../playground/mail.ui.yaml) declares the Sidebar, shared Grid,
CommandBar and retained Tabs. [Application code](../playground/mail.js) contains
the full authentication handler, mock server boundary and composition registry.
The [mail model](../playground/mail-model.js) owns keyed open messages, drafts,
commands and selection. [Presentation](../playground/mail.css) supplies the
responsive layout. These are the actual files executed by the demo.

Open-tab keys and drafts in this example belong to its application model.
Persistent sessions, generalized keyed composition children and resumable
redirect/reload recovery remain separate work. The 30-second refresh option is
explicitly controlled by the page; no hidden background subscription is implied.

See [Authentication](../reference/#class:Authentication) and
[transport](../reference/#type:Transport) for the public APIs.
