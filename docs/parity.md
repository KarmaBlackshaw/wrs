# Comparing a ported function with the old SQL

Every function in the `api` schema moves from SQL to the Node server. `npm run parity` checks that the Node version does the same as the SQL version.

It runs the same call on two databases, one with the old SQL and one with the Node handler, both starting from the same rows. Then it compares:

- the response, or the error's status, code, message and details;
- every row that was added, changed or deleted;
- the rows each side locked.

New ids, the time of the transaction and password hashes differ on every run, so they are matched by where they appear and not by their value.

The tool always runs in UTC, on every computer. `npm run parity` sets this, and the tool stops if the time zone is another one.

You need Docker. The databases are created for the run and removed after it. Nothing is sent to the hosted project.

## Commands

| Command                                                                        | What it does                                                  |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `npm run parity`                                                               | check every function                                          |
| `npm run parity -- create_payment get_trip`                                    | check only these functions                                    |
| `npm run parity -- create_payment --case "payments.test.sql create_payment 3"` | run one case; every failure in the report prints this command |
| `npm run parity -- --write-hashes`                                             | accept the old SQL as it is now; only the owner decides this  |

## Add a function

1. Add the `args` and `result` zod schemas to `contract/src/rpc/<domain>.ts`. Spread a new file into `contract/src/rpc/index.ts`. Do not edit `contract/src/rpc/kinds.ts`: it already lists every function and its kind.
2. Write the handler. Add its entry to `server/src/rpc/<domain>.ts` with `defineRpc`, which needs an access rule. End the object with `satisfies Partial<Record<TPortedRpcName, TRpcEntry>>`, as `identity.ts` does. Spread a new file into `server/src/rpc/index.ts`. The route and this tool both read that registry.
3. Add an entry for the function in `server/src/tests/parity/cases/<domain>.ts`. It has four parts:
   - `args` and `result`: spread them from `rpcContract`, as `identity.ts` does;
   - `cases`: calls you write yourself, each with a name, arguments, an employee and a workspace. `setup` is a list of SQL statements that prepare the rows. `now` sets the clock;
   - `races`: pairs of calls that run at the same time. The second one starts while the first is still open. They run for every function that has them, also when the old function locks nothing. A race may pair two different functions. List it under the function you are porting.

   Setup that two cases files share goes in `cases/support/`.

4. Add the entries of a new file to `server/src/tests/parity/cases/index.ts`.
5. Run `npm run parity -- <function>` until the report says `ported`.
6. Run `npm run type-check`, `npm run lint` and `npm test`. Then ask a reviewer to plant mistakes in the handler and check that a case or a race fails for each one.
7. Run `npm run parity` once for all functions and put its time under "Time".

A rule that must still hold after PR 39 removes this tool, such as "one admin always remains", also needs a test in `server/src/tests/db/`.

The calls in `supabase/tests/database` are recorded and used, so you do not have to repeat them. They do not reach everything, and the tool cannot tell you what they miss. Read the old function and write a case with rows that show each of these:

- **Every filter.** Add a row that the filter leaves out. Voided and inactive rows are the usual ones: a voided sale, delivery or payment, or an inactive customer.
- **Every sum.** Use at least two rows with different amounts, and one row that must not count. In a list with pages, use more rows than fit on one page.
- **Every date limit.** Add a row exactly on the first day, one on the last day and one just outside each.
- **Every sort tie.** Add two rows with the same first sort value, such as the same time.
- **Every rounding step.** Use amounts where rounding each line and rounding the total give different answers.

Prepare these rows with `setup`. Without them, a handler that gets one of these wrong can still count as ported.

About `setup` and written calls:

- Give every new row a fixed `id`, `created_at` and `updated_at`. The tool refuses a setup that differs between the two sides, and Node has no default for `created_at`.
- `setup` runs with triggers and foreign keys off. A delete does not remove child rows, and an update does not move `updated_at`.
- A call to a function with a permission rule needs a `workspace`, or it answers 403 `auth.role_not_held`.
- A written call that succeeds cannot send a key that the `args` schema does not name, even when the old function ignores the key. The function then counts as not ported, with `args does not declare`. Leave such a case out, unless an entry in `ignoredKeys.ts` matches it.
- A setup that needs an upload uses `toUploadStatement` (`server/src/tests/parity/cases/support/toUploadStatement.ts`). It writes `storage.objects` on the old side only, and the tool rebuilds `public.file_objects` on the Node side from it. Give it a fixed id.

From one successful call, the base case, the tool makes more cases. The base case is the recorded call whose response holds the most values. If two are equal, it is the first one recorded. If no recorded call succeeds, it is your first written case. The tool makes these:

- **Access**: a call for each role, for a missing login, for an inactive employee, and for a wrong or missing workspace.
- **Permissions**: two calls for every permission the old function checks. `access: all but trips.manage` gives the employee every permission except that one. `access: only trips.manage` gives that one and nothing else. Some permissions include another one: `trips.manage` includes `trips.view`. Giving a permission also gives the one it includes, and taking one away also takes away those that include it. The tool makes the same two calls from every case you write that succeeds, for example `access: all but trips.manage, from written: closed trip`.
- **Clock**: a call just before midnight and one at midnight in Manila.
- **Arguments**: calls with one wrong or extreme argument taken from the `args` schema, such as a missing field, zero, a number that is not whole, a number with many decimals or a text of only spaces. When the base case leaves out a nested argument, nothing inside it is tried. The base case of `update_purchase_order` has no `lines`, for example, so no call has a wrong quantity or a cost of zero. The same happens to every field of a list's `query` when the base case sends no `query`. For such an argument, write cases that send it, also with wrong and extreme values.

Expect 9 access cases, 2 for the clock and 2 for each permission, on top of the recorded calls, your own cases and the argument cases. Every written case that succeeds adds 2 more for each permission. Most functions check one or two permissions, a few check more than 20. Without argument cases that is about 28 cases per function. The report prints the number of each kind under every function that has a handler.

## When a function counts as ported

All of these must be true:

- It has a handler, an `args` schema and a `result` schema.
- Every case passes, and every response fits the `result` schema. The one exception is described below, under the list.
- The `args` schema fits the old function. It accepts every recorded or written call that the old function accepts, it names every field those calls use, at every level, except the keys in `ignoredKeys.ts`, and at least one argument case comes out of it if the function has arguments. An empty schema or one that accepts anything does not pass.
- It has at least 5 different recorded or written calls, and one of them succeeds. The same call twice counts once. The cases the tool makes itself do not count here.
- Every error code the old SQL raises itself appears in at least one case, or is on the exemption list. An error that comes from a database constraint is only required where the app has its own code for it, such as `employee.duplicate_username`.
- Every access and permission case passes, and the tool could read every permission the old function checks for the caller.
- If the old function locks rows, at least one race makes the second call wait.
- Every race, also one you wrote yourself, ends the same on both sides.
- Every recorded call that is left out has a written case that covers it, and that case passes.

Otherwise the report says `not ported` or `failed` and lists the reasons.

Sometimes the old response does not fit the `result` schema either. An extreme argument can push a total above the highest amount the contract allows, for example. What happens then depends on the case:

- **A case the tool made**: a problem that the old response has too, in the same place and of the same kind, does not fail. The report prints the note `the old result does not fit either`. A problem that only the Node response has still fails.
- **A recorded or written case**: it fails, also when both responses are equal. These are normal calls, so the schema in the contract is wrong. Correct it there, and do not loosen the schema in the cases file.

An error code can be raised in several places with different messages, and one case for the code is enough. The note `no case reached:` lists the messages that no case gave. It does not stop a function from being ported, so read it and write a case for each message that matters. A message that the old SQL puts together while it runs is not in this list.

The note `no case shows what these permissions decide:` lists the permissions that never mattered: the old function gave the same answer with and without them. For those the tool cannot tell a right check from a wrong one. This does not stop a function from being ported either, because 68 of the 163 functions get this note before you write a case, and for many no case can remove it. Look up each permission in the old function:

- **Only some arguments reach the check.** Write a case that reaches it and succeeds, with an employee who has every permission the function checks, such as the owner. The tool then takes each permission away by itself. `get_loan_schedule` needs a loan of another employee.
- **The permission depends on the kind of record or file**, as for attachments. Write a case for each kind the function handles.
- **Another permission is enough too.** `create_void` accepts `sales.manage` or `sales.counter`, so taking one away changes nothing. No case removes the note. The `access: only` cases check each of them.
- **An earlier check already covers it.** `approve_customer` needs `sales.customers_manage` and then calls `get_customer`, which accepts less. No case removes the note.
- **The check is about another employee**, such as whether a rider may drive. Write a case for an employee with that permission and one for an employee without it, and compare them yourself. The note can stay.

The command exits with 0 only when every function that has a handler is ported, the old SQL is unchanged, the recorded calls still give their recorded answers and the three lists below are valid. Functions without a handler are listed as not ported, but they do not make the command fail.

## The three lists

**`exemptions.ts`** names error codes that can never happen. Each entry gives the function, the code, the file and line that show why (`path:line`, and that line must exist), the reason and a hash of the old SQL. The tool only checks that the cited file and line exist and are non-empty, so a reviewer must read the line and verify that it proves the error cannot happen. An entry stops being valid when that SQL changes or when a case produces the code. The codes for login and permission (`unauthorized`, `auth.role_not_held`, `auth.role_forbidden`) cannot be on this list. Thirty-one entries are on the list now: `update_employee` for `reference.not_found`, `update_receipt` for `file.type_not_allowed`, `create_customer` for `customer.interval_required` and `not_found`, `quote_walk_in_sale` for `credit.not_enabled`, `credit.over_limit`, `setting.not_set` and `deposit.required`, and `not_found` for each of `create_waiver_request`, `open_drawer`, `close_drawer`, `get_current_drawer`, `list_drawer_sessions`, `create_expense`, `request_loan`, `quote_walk_in_sale`, `create_walk_in_sale`, `commit_container_return`, `create_payment`, `record_receivable_payment`, `create_credit_adjustment` and `create_void`, `release_loan` for `drawer.not_open`, `create_pay_run` for `reference.not_found` and `not_found`, `get_me_summary` for `not_found`, `load_out_trip` for `not_found`, `get_daily_closing_report` for `not_found`, and `trip.not_owner` for each of `load_out_trip`, `receive_trip` and `reconcile_trip`. The four codes of the quote are never an error there, but the quote shows them as `blockReason`, so they still need cases.

To get the hash of an entry:

1. Add the entry with `closureHash: ""`.
2. Run `npm run parity -- <function>`. Under "Exemptions" the report says that the entry is invalid and prints the hash of the old SQL as it is now.
3. Check that the line in `proof` still shows why the error cannot happen.
4. Copy the hash into `closureHash`.

Do the same when the old SQL changes later. Check the proof again before you copy the new hash.

**`exclusions.ts`** names recorded calls that are left out of the replay. Each entry gives the function, the name of the call, the reason and its kind in `reasonKind`. An entry is valid only when the tool itself saw the facts of its kind while it recorded the call:

- `own_trigger`: the test of the call adds a trigger of its own, and a replay does not have that trigger.
- `orphan_login`: both of these are true. A login account in `auth.users` had no employee when the call started, and the old SQL answered the call with the foreign key error 23503 on `employees_id_fkey`. A call that succeeds, or that fails with any other error, can never be left out for this reason.

An entry is invalid when its call does not have these facts, or when no recorded call has its name. The command then fails, and the call still runs.

A function with a call left out counts as ported only when a written case covers that call. Put the name of the case in `coveredBy` as the report prints it, for example `written: refused by a trigger`. That case must run and pass. An `orphan_login` entry is invalid without it. The report lists every entry with its reason and its case under "Exclusions", also when the function is ported.

A call recorded under its test's own trigger that is not on the list is reported too. A call with the facts of `orphan_login` that is not on the list runs like any other call.

The list has two `push_ops` calls (`own_trigger`, not yet covered) and one `create_employee` call (`orphan_login`, covered by `written: a taken username in another letter case`). Before `push_ops` can count as ported, write a case for each of its two entries.

**`ignoredKeys.ts`** names keys that a recorded call sends and the old SQL never reads. Without an entry the report says `args does not declare` and the function cannot be ported. Each entry gives the function, the path of the key as the report prints it (`body.extra`), the reason and a hash of the old SQL. An entry with `when` counts only for calls whose own arguments have exactly that value at that path. `create_stock_entry` ignores `body.counted` only where `body.kind` is `restock`, so the same key on any other kind is still reported. There are no wildcards.

An entry removes only that one reason. The same cases run and are compared in the same way, so Node must still accept the call and give the same answer and rows. The `args` schema of such an object is therefore `z.object`, which drops the key, and not `z.strictObject`.

An entry is invalid when no recorded call that the old function accepts sends the key and meets `when` (a written or generated call does not count), when the `args` schema declares the key for those calls, when the old SQL has changed, or, in a full run, when there is no such function. An invalid entry removes nothing and the command fails. Get the hash as for an exemption: the report prints it under "Ignored keys". Before you copy a new hash, check that the old SQL still ignores the key. The report lists every entry there with its reason, also when the function is ported.

Seven entries are on the list now: `create_consumable` for `body.extra`, `update_consumable` for `body.foo`, `create_stock_entry` for `body.counted` on a restock, `update_customer` for `body.id` and `body.allowDuplicateName`, `update_expense` for `body.foo`, and `create_walk_in_sale` for `body.depositMethod`.

## When the old SQL changes

`oldSqlHashes.json` holds a hash of every old function, view, table and type, and of the fixed rows the functions depend on. If one changes, the report names it under "Drift" together with every function that uses it, and the command fails. Check those handlers against the new SQL first. The owner then decides whether to run `--write-hashes`.

## Rules to know

- **Times in a response are compared as text.** `2026-06-01T02:00:00Z` and `2026-06-01T02:00:00.000Z` are the same moment, but they count as different. Write times the way the old function writes them. The time of the transaction itself differs on every run, so only its form is compared: the separator, the offset and the number of digits.
- **Use the clock you are given.** Take the current time from the call, not from `now()` in SQL or `new Date()` in Node.
- **A validation error may name another field.** When several fields are wrong, the old function and the Node handler may each report a different one. This passes with a note, but only if the `args` schema also reports the field Node names and it is written in the same form as the old one.
- **An error undoes everything.** When a handler throws, its transaction is undone, so rows written before the throw do not count as a difference. A handler that catches the error and returns normally keeps those rows, and that fails. A write through a second connection is not undone, and that fails too.
- **A missing or weaker lock fails.** An extra or stronger lock passes with a note. An advisory lock that the connection still holds after the call fails, so use `pg_advisory_xact_lock` and not `pg_advisory_lock`.
- **Some old lists have more than one right order.** An old function may sort rows with the same time by their new random id, so its own order changes from run to run. If the only difference is the order of a list, the tool runs the old call again, up to 500 times. A handler with a wrong order can therefore take a few minutes to fail, because its cases and its races are all repeated and nothing is printed while you wait. It does the same when the response also breaks the `result` schema, because the place of that problem moves with the order. If the old function gives the Node answer once, without any difference, the case passes and is listed under "More than one right order" at the end of the report. If it never does, the case fails. The same rule holds for a race, which is listed there with its name. Read that section after each run. In Node, always use the id as the last sort key, so that rows with the same time keep a fixed order.

## What it cannot see

- **A value read before the lock.** A handler that reads a balance, then locks the row, then uses the balance it read earlier holds the right lock and still loses money. Only a race shows this, and the automatic race sends the same call twice. Write your own `races` for every function that changes money or stock, with two different calls on the same row.
- **The order in which rows are locked.** The wrong order can make two calls block each other. A race cannot show it: the second call starts only after the first has finished and still holds its locks. A lock order needs a database test in `server/src/tests/db/`.
- **A read through a second connection.** Only a write through one is found.
- **A permission that no case shows.** The report lists these in a note, but a wrong check of one passes. See the note `no case shows what these permissions decide:` above.
- **Parts of the old SQL without an error message.** The tool does not tell you which lines no case reached. Read the old function and write a case for each branch.
- **Numbers taken from a sequence**, such as purchase order numbers. A call that takes too many passes, whether it succeeds or fails.
- **Digits of very large numbers.** Above 2^53 (about 9 quadrillion) two different numbers in a response can look equal.
- **The cost of a password hash.** Node uses bcrypt cost 12 on purpose, and the old rows use 6.
- **An `args` schema that is looser than the contract's.** With `z.number()` where the contract has `z.int()`, the tool does not try a fraction, so a handler that rounds the amount passes. Use the schemas of `@wrs/contract` and do not write them again.
- **Any key in an open schema.** `z.record` and `z.json` accept every field, so the tool cannot tell you that one is missing.
- **`TRUNCATE`.** It is not noticed.
- **What happens around the handler**: the commit, the HTTP route and finding the employee from the session.
- **A wrong `setup`.** Both sides get the same rows, so a mistake there is not a difference.
- **A missing `collate "und-x-icu"`.** The databases of a run sort the same way without it. Read the old `order by` yourself.

## Time

A full run on 2 January 2027, with 150 of 163 functions ported, took 997.4 seconds with 32,701 cases (32,260 on both sides and 441 on the old side only) on a 12-core computer (load average about 6 to 14, with a code review beside it).

Another full run that day, with 142 of 163 functions ported, took 789.5 seconds with 31,277 cases (30,593 on both sides and 684 on the old side only) on a 12-core computer (load average about 9 to 40, with a code review beside it).

Another full run that day, with 140 of 163 functions ported, took 823.7 seconds with 31,118 cases (30,375 on both sides and 743 on the old side only) on a 12-core computer (load average about 15 to 80, with a review and browser checks beside it).

Another full run that day, with 133 of 163 functions ported, took 749.2 seconds with 29,310 cases (28,306 on both sides and 1,004 on the old side only) on a 12-core computer (load average about 9 to 25, with a code review beside it).

Another full run that day, with 134 of 163 functions ported, took 951.7 seconds with 30,649 cases (29,804 on both sides and 845 on the old side only) on a busy 12-core computer (load average about 10 to 32, with a review and database tests running beside it).

Another full run that day, with 127 of 163 functions ported, took 558.8 seconds with 28,841 cases (27,735 on both sides and 1,106 on the old side only) on a 12-core computer (load average about 10 to 18).

Another full run that day, with 122 of 163 functions ported, took 495.3 seconds with 28,139 cases (26,940 on both sides and 1,199 on the old side only) on a 12-core computer (load average about 6 to 20, with a build and a lint run beside it).

Another full run that day, with 116 of 163 functions ported, took 420.8 seconds with 25,528 cases (24,046 on both sides and 1,482 on the old side only) on a busy 12-core computer (load average about 11 to 25).

Another full run that day, with 109 of 163 functions ported, took 393.7 seconds with 23,921 cases (22,189 on both sides and 1,732 on the old side only) on a 12-core computer (load average about 6 to 20).

Another full run that day, with 100 of 163 functions ported, took 436.5 seconds with 21,170 cases (19,095 on both sides and 2,075 on the old side only) on a busy 12-core computer (load average about 30 to 70, with browser tests running beside it).

Another full run that day, with 93 of 163 functions ported, took 641.3 seconds with 20,141 cases (17,855 on both sides and 2,286 on the old side only) on a busy 12-core computer (load average about 45 to 120).

Another full run that day, with 81 of 163 functions ported, took 1,407.7 seconds with 18,822 cases (16,300 on both sides and 2,522 on the old side only) on a very busy 12-core computer (load average about 80 to 130).

A full run on 1 January 2027, with 74 of 163 functions ported, took 560.3 seconds with 15,594 cases (12,786 on both sides and 2,808 on the old side only) on a busy 12-core computer (load average about 30).

Another full run that day, with 66 of 163 functions ported, took 613.8 seconds with 14,402 cases (11,347 on both sides and 3,055 on the old side only) on a busy 12-core computer (load average about 45 to 80).

Another full run that day, with 61 of 163 functions ported, took 395.3 seconds with 13,423 cases (10,192 on both sides and 3,231 on the old side only) on a busy 12-core computer (load average about 30 to 40).

Another full run that day, with 60 of 163 functions ported, took 843.8 seconds with 13,322 cases (10,077 on both sides and 3,245 on the old side only) on a busy 12-core computer (load average about 30 to 80, with browser tests running beside it). A run an hour earlier took 534.9 seconds.

Another full run that day, with 54 of 163 functions ported, took 149.2 seconds with 12,220 cases (8,774 on both sides and 3,446 on the old side only) on a 12-core computer (load average about 8 to 13).

An earlier full run that day, with 47 of 163 functions ported, took 405.4 seconds with 11,751 cases (8,188 on both sides and 3,563 on the old side only) on a busy 12-core computer.

Another full run that day, with 41 of 163 functions ported, took 225.1 seconds with 10,605 cases (6,911 on both sides and 3,694 on the old side only) on a busy 12-core computer (load average about 30 to 40). A run of the catalog branch before the file functions were merged took 83.9 seconds at a load average of about 8 and 588.0 seconds at about 100.

Another full run that day, with 33 of 163 functions ported, took 269.8 seconds with 10,048 cases (6,224 on both sides and 3,824 on the old side only) on a 12-core computer that was busy with other work. The four file and attachment functions have most of the new cases, because every permission case runs for each of the 13 record types.

Another full run that day, with 29 of 163 functions ported, took 427.1 seconds with 6,580 cases (2,504 on both sides and 4,076 on the old side only) on a busy 12-core computer (load average about 40 to 60, with a build and a lint run beside it). Another full run an hour earlier took 258.9 seconds. A run the same day with 19 ported took 100.5 seconds. Earlier, two full runs on 1 January 2027 with 12 of 163 functions ported took 139 and 125 seconds on the same 12-core computer while busy (load average above 20), with 5,545 cases each (1,189 on both sides and 4,356 on the old side only). Before any function was ported, on a quieter computer, a full run took about 41 seconds for 4,629 cases.

The first ten ported functions have 1,130 cases, 113 each on average. Half of them are permission and access cases, and most of those come from written cases. `list_employee_options` alone has 323, because it checks five permissions. If the other 97 functions get between 40 and 110 cases each, a full run has about 15,200 to 22,000 cases. Functions that run once for each record type need far more. Expect between 5 and 15 minutes. This is a rough estimate from runs on a busy computer.

## What the server already does

- The route runs a handler in one transaction and undoes it when the handler throws. The tool cannot check this, so `server/src/tests/db/rpc/rollback.test.ts` does.
- A read runs as `REPEATABLE READ, READ ONLY`, so a read that writes fails. The tool does the same. Every other kind runs as `READ COMMITTED`.
- The access rule of the entry is checked before the arguments are read.
- `ctx.serverNow` is `now()` of the handler's transaction, in milliseconds. `ctx.now` is the time of the call. Do not take either from Node.
- No login and an inactive employee both answer 401 `unauthorized` with "Your session has expired. Log in again." The exception is `get_me`, which answers an inactive employee with 403 `auth.inactive`.

## When you port a function

- Messages must match exactly. A bad field in `body` or `query` answers 400 `validation` with "Some fields are invalid."
- Handlers go in `server/src/domain/<domain>/`, `queryArgs` is in `contract/src/rpc/args.ts`, `readPage` and `matchesSearch` in `server/src/lib/lists/`, and `defineLateBodyRpc` in `server/src/rpc/`.
- A list wraps its query schema in `queryArgs`, pages with `readPage` and searches with `matchesSearch`. The last sort key is the id.
- Object arguments use `z.strictObject`, except an object with a key in `ignoredKeys.ts`. An id uses `lookupIdSchema`, and a text with a length limit uses `trimmedTextSchema`, which counts characters as Postgres does. Do not limit `page` with `.max()`. The tool then sends page 2147483647, the old SQL answers 500 for it, and the function cannot become ported. `pageQuerySchema` uses `.refine()`. `daysWorked` in `payLineDaysBodySchema` and `amount` in `payAdjustmentBodySchema` use `.refine()` for the same reason: at the highest value a sum of the pay line can be too large for its column, and the old SQL answers 500. For a page whose offset overflows, the old SQL answers 500 and Node answers an empty page; this difference is accepted.
- Check whether the old function raises an error before it reads the body, such as 404 for an unknown id. If it does, use `defineLateBodyRpc` and write the case "unknown id and bad body". The tool changes one argument at a time, so only a written case shows this order.
- An update that calls an immutable check, such as `set name = app.receipt_name_input(body, 100)`, has no fixed answer for an unknown id with a bad body. The old SQL answers 400 for the first five successful updates on a connection and 404 after that. Do not write this as a case. Write it as a race, which always starts on new connections.
- A unique index with its own message goes in `DUPLICATE_KEYS` in `server/src/lib/errors/toDatabaseErrorResponse.ts`. No savepoint is needed.
- Copy the order of the locks from the old function into the pull request. Take each lock with its own statement, and read everything that depends on a lock in a later statement.
- A new row gets `created_at` from `ctx.now`. Do not insert an empty list, because Kysely then builds invalid SQL.
- A plain argument, such as an id, has two kinds of bad values, and they give different answers. The tool tries both.
  - An id that is not a uuid answers 400 `validation` with "The request is invalid." This is the same for every function.
  - `null` never gives that message. Most functions look the record up, do not find it and answer 404 `not_found`. The functions for pay runs and payslips, and `update_container_type` for its `code`, answer 400 `validation` with "Some fields are invalid." and name the field. Of the 71 plain arguments of functions with a recorded success, 59 give the first answer and 12 the second. Read the old function to see which one it is.
- An argument whose `null` must reach the handler needs `.nullable()` in its schema.
- `ctx.workspace` is set only when the request names a workspace that the employee holds. A function with `activeEmployee` access that read `app.actor().workspace` in the old SQL needs `ctx.workspace ?? ctx.actor.workspaces[0]`.
- A deadlock or a lock timeout answers 500 from the old SQL and 503 from Node, so a race that ends that way differs.
- The `Transaction` a handler gets has no `savepoint()` method. `push_ops` needs savepoints, so it must run them as SQL.
- The database accepts any container code, and a recorded call in `sync.test.sql` has one that is neither `round` nor `slim`. A response with a product or a container type uses `storedProductSchema` or `storedContainerTypeSchema`. A movement, a holding or a count uses `storedContainerMovementSchema`, `storedHoldingSchema` or `storedContainerCountSchema`. A customer uses `storedCustomerSchema`. The arguments stay limited to the two codes.
- The stock on hand of a consumable is `stockOnHand` in `server/src/domain/stock/`. Use it inside a select, and never add up quantities in JavaScript. `stockStatus` works out the status in Postgres, because 0.7 × 1.5 in JavaScript is less than 1.05. `roundQty` is the old `app.round_qty`.
- Maintenance, expenses and voids add stock with `addStockEntry`, which answers 422 `reference.not_found` for an unknown consumable. It does not lock the consumable. Receiving a purchase inserts its stock rows directly in the old SQL, so compare before using it there.
- `deductUsage` in `server/src/domain/stock/` is the old `app.deduct_usage`. It writes one stock row for each supply of a product, and nothing for a product without supplies. It takes no lock. Call it for each sold or delivered line.
- To set stock from a count, call `lockConsumable` first and read `stockOnHand` in a later statement.
- Who holds how many containers comes from `containerHoldings(asOf?)` in `server/src/domain/container/`. Use it as a subquery, join people to it or filter it. The one exception is the count on a customer: `customerBalances` sums `container_movements` by `customer_id`, as the old customer view does. That sum uses the index on `customer_id`. The two differ only for rows the app does not write: a row with a customer on both sides, and a row with a `customer_id`, a customer on neither side and a container code other than `round` and `slim`. Do not use `arrival`, `departure` or `side` as names in `asOf`. `stationHoldings(asOf?)` gives one row for each container type, now or at a moment. Write a movement with `insertMovement`, after `lockContainerType` or `lockContainerTypes` in its own statement. `insertMovement` takes `station`, `external`, `customer` and `rider`, a `customerId` for a customer and a `riderId` for a rider.
- `lockContainerTypes(trx, { drawn, touched })` in `server/src/domain/containerType/` takes all container types of a call at once, in the order of their code. `drawn` are the types that leave the station: they are locked `for update`, and an unknown one answers 422. `touched` are the types that the call only writes rows for, such as a return or a deposit: they get a key share, and an unknown one is left for the foreign key to refuse. Call it once, before the first movement or deposit row.
- `drawFull` in `server/src/domain/container/` is the old `app.draw_full`. It lends full containers from the station, fills empty ones first when there are too few full ones, and answers 422 `container.station_short`. It does not lock. Lock the type as `drawn` first, or two calls can lend the same container.
- Lock in this order: changed record, drawer, customer, products, container types, consumables. The changed record is the one a call changes, such as a trip, a void or a request. A lock `for update` on an employee, and a write of an employee column such as `created_by`, comes after the container types. `createAbsence` is the one exception. The old sale and the old return did not always lock all container types in one order, so two calls could block each other. Node does not have this. What the later ports must do:
  - `record_delivery` (PR 30): call `lockContainerTypes` before the first movement. The old SQL goes by line.
  - `void_conflict_record` (PR 29): it locks the record first and the pending void after it, but `applyVoid` locks the void first. Lock the pending void first there.
  - `push_ops` (PR 30): several calls in one transaction keep the container types of the first call and then ask for the next customer. Decide there how to avoid that.
- A void locks in this order: the void row, the sale, delivery or payment, its trip, the drawer of the sale and then the drawer that pays, the customers (key share), the container types (key share). The writes come last, and they touch employees and consumables. `lockVoidTarget` locks the record and its trip, and `prepareReversal` takes the rest before the first write. `requestVoid` also does that before it inserts the void, because `requested_by` and `approved_by` lock an employee. The drawer of the sale is locked first. A second drawer is locked only when the first one is closed, and a closed drawer never opens again, so two voids cannot block each other. The old SQL took the drawer, the customer and the container types while it wrote, and could block a sale or a return.
- The price of a product at a moment is `priceAt` in `server/src/domain/product/`. It can be used inside a larger select. A time in a JSON list goes through `isoText` in `server/src/lib/dates/`.
- The price for a customer and a quantity is `priceFor` in `server/src/domain/pricing/`. It can be used inside a larger select; give `productId` with its table name, and do not use `special`, `buyer`, `tier`, `applied`, `base` or `current` as the alias of that table. It answers null when there is no price. The phone uses `contract/src/rules/priceFor.ts`, and `server/src/tests/db/domain/pricing/priceFor.test.ts` keeps the two equal: add an example there when either changes.
- Some old functions check their input one field at a time and look rows up in between, so a bad later field must not hide a missing row. Their server entry takes `body` as `z.unknown()` and reads each part with `toBodyReader` in `server/src/lib/validation/`, as `create_receipt` does. A field that is added to the contract later must also be added to one of those parts.
- The maintenance items at a moment are `selectMaintenance(trx, asOf)` in `server/src/domain/maintenance/`, which is the old `app.maintenance_as_of`. A report passes its own moment.
- The newest meter reading is `latestMeterLiters(asOf?)` in `server/src/domain/meterReading/`, the old `app.latest_meter_reading`. Use it inside a select. Without a moment it also reads rows dated after `ctx.now`, as the check for a new reading must.
- `settingAt(key, at)` in `server/src/domain/setting/` is the value of a setting inside a larger select, and gives no row when the setting is missing. `at` can be the column of each row. `readSettingAt` takes one fixed moment and answers 422 `setting.not_set`.
- `deleteUnusedFile` in `server/src/domain/file/` deletes a `files` row unless another row uses it, and the transaction can go on after a refusal. It uses a savepoint.
- A customer in a response comes from `selectCustomers` in `server/src/domain/customer/` and goes through `toCustomer`. `readCustomer` does both for one id and answers 404. It checks no permission. The alias of the customer row is `v`, so a query that joins more tables to it must not use `v`. `getCreditAging` and `selectReceivables` are built on `selectCustomers`. In the old SQL, `pull_snapshot` and the approvals need the same rows. `deposit_due`, payments, receivables, walk-in sales, waiver requests and `release_customer` need one customer.
- `creditViolation` in `server/src/domain/customer/` is the old `app.assert_credit`. It returns the error and does not throw, because a quote shows it and a save throws it. Give it a customer that was read after `lockCustomer`. For a credit amount above 2147483647 the old SQL answers 500, and Node answers the normal credit error; this difference is accepted.
- `toDepositLines` in `server/src/domain/deposit/` works out the deposit that a customer still owes for each container type. Its sum is the old `app.deposit_due`, except for a waived customer whose deposit on file is below 0: a sale asks for the missing amount and a delivery asks for 0. `record_delivery` (PR 30) must check the waiver first. Two more differences are accepted. In a quote, a deposit quantity above 2147483647 answers 500 in the old SQL and a number in Node. And when the deposit on file is below 0 and the first container type has no deposit amount, a sale over the credit limit answers 500 in Node, where the old SQL answers the credit error first. Every other sale and quote of that customer answers 500 on both sides.
- The sums of each customer come from `customerBalances`, which `preview_absence` needs on its own.
- The unpaid part of each charge, oldest first, comes from `creditFifo(asOf?)`. Without a moment it reads every row. With one it reads only rows with `created_at <= asOf`, on all five sources: deliveries, walk-in sales, raising adjustments, payments and lowering adjustments. A row that was voided after the moment stays left out, because the old function only looks at `voided_at is null`. Do not use `delivery`, `sale`, `raise`, `payment` or `reduction` as names in `asOf`. `riderCredit` in `server/src/domain/payRun/` uses it in place of the old `app.rider_outstanding`. `receivableEntries` and `agingTotals` in `server/src/domain/receivable/` are the old `app.receivable_entries` and `app.aging_totals`, and they use it too. The credit aging report still needs it at a moment.
- Parity cannot see the order of two charges with the same time, because the response only shows the day of the oldest unpaid one. A change to that order needs a database test of `creditFifo`.
- `customerNotFound()` answers without details, as the customer functions do. The pricing functions answer with the id, through `customerIdNotFound`. `lockCustomer` takes the error to throw as its third argument. A function that answers 422 `reference.not_found` for an unknown customer passes its own.
- `recordDeposit` in `server/src/domain/deposit/` writes one deposit row for each line, and nothing for an empty list. It checks nothing else. `waived` takes no money. `collected` needs a `method` and a `drawerSessionId`. `refunded` takes both too, but each can be null, and it takes a `tripId` for a deposit on a trip that the station has not received. A deposit collected on a trip (PR 30) has no drawer, so it changes the `collected` member.
- `releaseCustomer` in `server/src/domain/customer/` has no record mode yet. `push_ops` needs two things. It checks `trips.drive` itself, reads the payload with `customerReleaseBodySchema` and then calls `releaseCustomer`. And the two times differ: `push_ops` gives the time the rider did it as `ctx.now`, so `released` or `released_early` is judged at that time, but the ownership row takes the server's time. Add `appliedAt` (the server's time) and use it for `recordOwnership` only.
- A waiver request in a response comes from `readWaiverRequest` in `server/src/domain/waiverRequest/`. The approvals list needs the same shape. `createWaiverRequest` is there for `push_ops` too. Neither checks a permission.
- `approveWaiverRequest` locks the request, then the customer, then takes a key share on all its container types with `lockContainerTypes`. It writes the deposit rows after that, and who decided last, because both writes lock the approver as an employee. The old SQL writes who decided first. A function that locks a customer and also locks container types `for update` must lock the customer first.
- `createAbsence` keeps the old lock order: the absent employee first, then a key share on each covered customer and covering rider. So it can deadlock, and the call that loses answers 500 from the old SQL and 503 from Node. It happens with a `commit_distribution` that moves a covered customer away and gives the absent rider another one, with a `commit_distribution` or an `update_customer` of a covered customer that the absent person sends, with a payment or a credit adjustment that the absent person saves for a covered customer, and with two absences where each person covers the other. When someone else only moves a covered customer away, neither call blocks the other for good.
- Do not lock the customers earlier in `createAbsence`. Today an absence that waits for a commit to move a covered customer succeeds. With another order it would answer 422. `createAbsence.test.ts` covers this.
- The pay runs get their installments from `releaseLoan` in `server/src/domain/loan/`. The parts that are due are rows in `installments`. Count working days with `workingDays` in `server/src/domain/payPlan/`. An absence overlaps a period when its `from` is on or before the last day and its `to` is on or after the first day.
- `readPayLineFigures` in `server/src/domain/payRun/` reads the figures of one pay line in one statement: the plan, the settings, working days, leave, debts, trips, rider credit, adjustments and changed days. Only the permission check is separate. A write call runs in read committed, so two statements can see different data. Add a new figure as one more column of that statement.
- The other pay functions use the files of `server/src/domain/payRun/`, and their entries are in the two `payRun.ts` files under `rpc/`. `get_me_summary` also returns loans and leave, so it is in `server/src/domain/me/` and the two `me.ts` files under `rpc/`.
  - The four functions that write check for null ids, then the body, and then lock the run with `lockDraftPayRun`. Keep that order. `add_pay_adjustment` uses `defineLateBodyRpc`. The other three check a second id before the body, so their handlers read the body with `parseArgs`.
  - `update_pay_line_days`: `assertPayLine` (the old `app.require_pay_line`), `readPayLineFigures`, `computePayLine({ ...figures, daysOverride })`, `savePayLine`, `readPayRunDetail`.
  - `add_pay_adjustment`: `assertPayLine`, the insert, `recomputePayLine`, `readPayRunDetail`.
  - `exclude_pay_run_shortage` and `dismiss_pay_run_shortage` share `settlePayRunShortage`. They differ only in the columns of the shortage that they set. `lockPayRunShortage` is the old `app.shortage_in_pay_run`: it finds the line that holds the shortage, locks the shortage and gives the employee.
  - These two lock the run before the shortage. Keep that order. A finalize locks the run and later updates the shortage, so the other order can deadlock with it.
  - `get_my_payslip`: `selectPayLines(trx)` with a `where` on `l.run_id` and `l.employee_id`, then `toPayLine`. It has its own 404 answers.
- Two drafts of different frequencies can hold the same installment or shortage. If both are finalized at the same moment, both can deduct it: the figures are read without a lock on the debt, and the later update skips a row that the other run has taken. The row keeps the first run. A carried-over amount has no mark at all, so two runs over the same days can each deduct it. This is copied from the old SQL.
- A shortage remembers one excluded run only. An exclusion in a second draft replaces the first one, and the next compute of the first draft deducts the shortage again. This is copied from the old SQL.
- My summary lists loans with `selectLoans(trx)` in `server/src/domain/loan/`, and the approvals will do the same. Add a `where` and an order, then map each row with `toLoan`. Neither function checks a permission, so in my summary the `where` on the employee is the access rule.
- The 409 for a request that is already decided is `requestAlreadyDecided` in `server/src/lib/errors/`. The voids and the approvals need it too.
- Trips: `lockTrip` in `server/src/domain/trip/` is the lock on one trip. Its third argument is the error for an unknown trip. `readTrip` is the old `app.get_trip_detail` without the owner check, which is in `getTrip`. `selectTrips` with `toTrip` and `selectDeliveries` with `toDelivery` give the rows for a list or an export. The alias of a trip is `t` and the alias of a delivery is `d`. `tripCash` is the cash a rider must hand over: cash deliveries, cash deposits and cash payments of the trip, less the cash refunds without a drawer. `lockOpenTrip` is the old `app.lock_open_trip`. `app.end_trip` is not ported yet, because only `push_ops` uses it.
- Some answers of the trip functions differ from the old SQL, and the differences are accepted. Each needs another call that commits while the trip call waits. When a product is switched off while `load_out_trip` waits for it, or the rider loses `trips.drive` or becomes inactive while the call waits for a product or a container type, the old SQL saves the trip and Node answers 422. When the caller loses the permission while `load_out_trip`, `receive_trip` or `reconcile_trip` waits for a lock, the old SQL answers 403 `trip.not_owner` and Node saves.
- `create_payment`, `record_receivable_payment` and `create_credit_adjustment` have the same kind of difference, and it is accepted too. Node reads the permissions once, at the start of the call. The old SQL checks again when it reads the customer, after it waited for the locks. When the caller is made inactive during that wait, or loses every permission that can read a customer, the old SQL answers 401 `unauthorized` or 403 `auth.role_forbidden` (`auth.role_not_held` when no permission of the workspace is left) and saves nothing. Node saves the payment or the adjustment.
- `recordPayment` in `server/src/domain/payment/` is the only code that inserts a payment. Its `source` is `trip`, `drawer` or `owner`. A `trip` payment needs a `tripId` and a `drawer` payment needs a `drawerSessionId`. It locks the customer and checks the balance, so the caller takes the trip or drawer lock before it calls. `createCreditAdjustment` is the only code that inserts a credit adjustment.
- `createPayment` is the old `app.record_payment`, and `push_ops` (PR 30) calls it. It checks no permission. Read the payload with `paymentCreateSchema`, put the customer of the operation in `customerId`, and give the time of the operation as `ctx.now`.
- `lockOpenTrip` is the old `app.lock_open_trip`. `record_delivery` calls it first. `end_trip` does not use it: it locks the trip itself, and it changes nothing when the trip is not open.
- In record mode the old SQL collects `trip.not_open` and `payment.over_balance` and still saves the row. For a payment, Node throws each in one place: `lockOpenTrip` and `recordPayment`. PR 30 can add an optional collector to the context and call it in these two places instead of the throw. The code after each place also works when the rule did not hold. "Not found" and "not the owner" are always thrown.
- Several payments in one transaction keep the lock on the first customer while the next one asks for its own. Two batches with the same customers in another order can block each other. Decide this in PR 30 together with the container types of `push_ops`.
- `selectReceivables` in `server/src/domain/receivable/` is the old `app.receivable_v`. It is built on `selectCustomers`, so the alias `v` is taken. The alias `a` is taken too.
- `agingBucket` in `server/src/domain/customer/` is the only place with the limits of the buckets. A bucket has two meanings. `agingTotals` puts each charge in the bucket of its own age, and this gives the bucket sums of `list_receivables` and `get_customer_statement`. The bucket of a customer is the bucket of the oldest unpaid charge, and `get_credit_aging` puts the whole balance there.
- When two products have the same name, a description in the ledger or the statement lists them in the order of their ids. The old SQL has no fixed order for them, so the difference is accepted and no case has two such products.
- A sum that can pass 2147483647 uses `sumSchema` from `contract/src/common.ts`. Do not make a local copy.
- `lockOpenDrawer` in `server/src/domain/drawer/` is the old `app.require_open`. It returns only the id. Call it before any write that puts money in a drawer, and read sums in a later statement. Sales and container returns call it. Trips call it only when the money handed over is above 0, after the trip lock. `createPayment` calls it only when there is no trip. An owner payment needs no drawer. No database rule stops a write that skips it.
- `isOpenDrawerSession` in `server/src/domain/drawer/` is the old `app.is_open_drawer_session`. It locks one session and says whether it is still open. `assertAmountEditable` uses it. Lock the expense before the session. `lockRefundDrawer` is the old `app.void_refund_drawer`. It locks one open session, first one of the person who asked for the void, then the newest.
- A void in a response comes from `readVoid` in `server/src/domain/void/`, and it has its refund. The approvals list (PR 31) needs the same shape: add a `where` and an order to `selectVoids`, then map each row with `toVoid`. Neither function checks a permission.
- `void_sync_conflict` calls `applyVoid` for a void that is pending, and `requestVoid` with `isThresholdBypassed` for a record without one. `requestVoid` needs the `void.approvalThreshold` setting also then.
- When the caller is made inactive while `create_void` or `approve_void` waits for a lock, and the void is then applied, the old SQL answers 401 `unauthorized` and saves nothing. Node saves the void. This difference is accepted. A caller who loses a permission during the wait gets the same answer on both sides.
- `recordExpense` is the old `app.record_expense`. `releaseLoan` calls it without `drawerSessionId`. It does not check its body, so read it with `toBodyReader` and `expenseCreateSchema` first: a long employee name must answer 400 `note`. A caller that passes `drawerSessionId` must call `lockOpenDrawer` itself.
- The expense of a released loan has no link to the loan, as in the old SQL. So `update_expense` can change it and `delete_expense` can remove it while the loan stays `released`. Nothing keeps the two in step, so do not take one as proof of the other.
- `selectDrawerSessions` and `drawerBreakdown` serve the reports. A closed session shows its stored expected cash, which can differ from its parts. Sums can pass 2147483647, so give their result schemas `sumSchema`.
- `objectBody` in `contract/src/rpc/args.ts` is for an old function that names a field, not `body`, when the body is not an object.
- A case in which the old SQL answers 500, such as a number outside its column, counts as unhandled and stops a function from being ported. Cover it in `server/src/tests/db/` instead.
- The two daily reports are in `server/src/domain/dailyReport/`. `toReportDay` gives the start and the end of a day in Manila. It adds 24 hours and not `1 day`, because `1 day` depends on the time zone of the connection. `soldLines` gives one row for each sold line of a day, from the counter and from deliveries.
- The two reports count sales in different ways, as in the old SQL. The sales report takes the day of the sale and adds up its lines. The closing report takes every sale of the drawer sessions that were opened that day, whatever the day of the sale, and adds up `amount`. So the two can differ for a drawer that stays open past midnight.
- A total in a report uses `sumSchema` in `contract/src/common.ts` and not `moneySchema`, because a sum can pass 2147483647. The containers at the station can be below zero, so they use it too.

## Removing it

PR 39 removes the old SQL. It also deletes `server/src/tests/parity/`, `server/src/tests/unit/parity/`, the `parity` scripts and this file.
