# Changelog

## 0.3.2 — 2026-12-07

### Added
- `/model use <provider/model> [思考强度]` 可以直接带强度切换，强度既接受适配器 id，也接受显示名（例如 `high`、`高`）；省略时新模型使用模型默认，重新选择当前模型则保留已有强度。
- `/model effort [思考强度]` 查看或调整当前模型的强度；`default` 清除显式强度、回到模型默认；没有显式路由时按部署默认模型处理。

### Changed
- `/model use` 在模型声明了强度时会提示当前默认值与可选档位，并给出带强度切换的写法。

## 0.3.1 — 2026-12-07

### Added
- `/model` 选择支持思考强度的模型时会先打开强度面板：列出适配器声明的档位与默认档，选档后才记录模型；卡片也会为当前模型提供“思考强度”行，可以不改模型直接调整。路由把 `reasoningEffort` 一并持久化（无强度时仍是旧的 `provider/model` 字符串，有强度时是 JSON 记录），下一条消息通过 `agentOptions` 与 `agent.model.select()` 生效，网页端/命令行选择的强度同样不会被普通消息覆盖。

## 0.3.0 — 2026-12-07

Ported to DeepSeek Harness `0.2.3-alpha.4`. Every host contract this channel
uses was re-read against that release; the service and event surfaces it calls
still match, and the one companion the host removed is gone.

### Added
- `/ls [目录]` browses a directory without spending an agent turn. A bare `/ls`
  reads the conversation's current workspace, `/ls <path>` accepts an absolute,
  `~`, or relative path, and `..` is offered where it is a legal destination.
  Each directory is a pressable row on a card, and a directory reached with
  `/ls <path>` offers a "switch to this directory" row of its own; pressing one
  performs exactly the same switch as `/cd` — persisted per conversation,
  releasing the live agent, retiring a `/sessions` pick, and repainting at the
  new directory — while files are named as context without becoming
  destinations. The `/cd` guards still
  decide what can be browsed and entered: a listing outside `workspaceRoots` is
  refused unless it is the conversation's own workspace, and the filesystem root
  or a home directory is never listed or offered as a switch target — even when
  it is the conversation's current workspace. A directory the guards would
  refuse is still listed, but states that it is not switchable instead of
  offering a dead press. The command is listed in `/help` and on the bot's slash
  panel.

### Changed
- `engines.dsh` now declares `^0.2.3-alpha.4`, which is what the launcher reads
  first; `engines.node` follows the host's Node 24.22.3 / 26.13.1 floor, and the
  cordis peer plus the development storage packages track the running release
  (`@deepseek-ai/cordis` `^4.2.0-alpha.3`, `@deepseek-ai/dsh-storage*`
  `0.2.3-alpha.4`); `@deepseek-ai/schemastery` and `zod` follow the host's
  `3.20.0-alpha.3` / `4.6.6` so the plugin's Config and domain schemas are
  validated by the same major versions the launcher uses.
- The host-contract header in `src/host.ts` records `0.2.3-alpha.4` as the
  release the structural copies were last checked against.

### Fixed
- `/model use` and `/model reset` reach the session again. Since dsh
  `0.2.1-alpha.4` a recorded request or selection outranks the `agentOptions` a
  resumed agent is created with, so the old resume-only switch persisted the
  channel's mapping and kept running the previous route. The route is now also
  applied through `agent.model.select()` during the agent's setup, which is the
  host's documented point for fixing the next step's route. A route chosen on
  another surface is left untouched until this chat explicitly runs `/model use`
  or `/model reset`; a reset is recorded explicitly so it can clear such a
  choice.

### Removed
- The `@nextnowlabs/dsh-lark/invariant` companion and its `./invariant` export.
  dsh `0.2.0-rc.2` removed the `invariants` service and every
  `<package>/invariant` entry point, so a companion that injected that service
  could never mount again.

## 0.2.0 — 2026-10-20

### Added
- `/agent` switches a conversation's Agent preset from the chat: the bare command opens a picker built from the deployment's `agentPresets` roster, `/agent <id>` switches directly, and `/agent reset` returns to the configured default. A preset decides the agent's tools, prompt sections, and skills, and the host refuses to swap it once a session has started its first turn — so a switch records the choice, retires the conversation's current binding, and derives a fresh session id; the previous log is left untouched and `/sessions` still reaches it. The card says that plainly instead of implying a mid-session change. Every new session the conversation derives — `/new`, `/cd`, or another `/agent` switch — starts under the chosen preset, and the choice is persisted per conversation through the channel's state domain beside the workspace, model, and epoch maps. The deployment keeps a default: a conversation that never chose anything joins `config.preset` (or the roster default when that is absent), now documented in the configuration rather than left implicit.
- Resuming a stored session joins the preset its log records, read from the host's `agentPreset` projection, instead of whatever the deployment's config says today. A `/sessions` pick can now carry on a session opened under another preset — or on another surface — without silently rewriting the composition its history was produced under. A deployment without the projection, or a session older than the registry, still falls back to the config default.
- `/status` gained an Agent preset row: the preset the next session will be composed from, and whether it is the deployment default.

## 0.1.7 — 2026-09-23

Ported to DeepSeek Harness `0.1.7-alpha.2`. That release removed two seams this
channel was built on and changed five host contracts underneath it; every host
call the channel makes was re-read against the installed host, and the ones that
had drifted are fixed here.

### Changed
- This fork publishes under its own name: the package is `@nextnowlabs/dsh-lark` and the command is `dsh-lark`. The registry identity is load-bearing in more than the manifest — the loader rows in `cordis.patch.yml`, the profile path an installed version is read from, the registry lookup behind the newer-release notice, and every hint the CLI prints — so all of them move together, and `npm i -g @nextnowlabs/dsh-lark` / `npx @nextnowlabs/dsh-lark@latest start` are what resolve to the build that printed them. The command drops the `-channel` suffix so that the binary a global install puts on the PATH and the specifier `npx` resolves are the same word. The launchd label follows the fork (`dev.nextnowlabs.dsh-lark`) and the console log moves to `~/.dsh-lark.log`; the systemd unit was already named `dsh-lark.service`.
- Durable state moved to the host's `storageDomain`. dsh 0.1.7 removed the settings-provider seam — `ctx.settings` is now a form surface over the profile row's own `config`, and `settings.register()` no longer exists at all. This channel used that seam to keep per-conversation state, so the write path was dead on the new host: `/cd`, `/model`, `/new` and `/session` silently became memory-only, and — worse, because it is not a switch anyone can retype — a scanned QR code stopped persisting, so every restart re-registered the app. The state now lives in a domain this package declares (`lark_channel`, or `lark_channel_<instance>` for a named row) over whichever backend the deployment routed there, reached at `$DSH_HOME/storages/<domain>.json`. Reads are synchronous, writes resolve only after the medium holds them, and the seam stays optional exactly as before: a deployment that composes no storage still runs, remembers for the process, and says so in the command that tried to persist. The four managed maps leave the configuration surface — the row's `config` belongs to whoever edits the profile patch, and a bot writing a `/cd` switch into it would be rewriting its operator's file and bumping the revision the settings UI fences its own edits with. They stay *declared*, though, and are read once as a per-key seed: dsh imports a removed `settings.yaml` section into the profile row, so an upgraded deployment's `/cd` history arrives as configuration and is adopted rather than lost.
- A preset's choices come from the deployment's catalog, not from the session projection. `permissions` publishes only `currentValue` now, so the picker built from it offered nothing — silently, because the read still succeeded. `/permission` reads the preset in force from the projection (a read, cheap, published) and the options from `permissionPresets.catalog()`.
- A reply's live text and the model's reasoning stream through `agent/assistant-stream`. The `assistant/chunk` SESSION event this channel streamed from no longer exists — dsh 0.1.7 keeps the assembled message and publishes the deltas process-locally — so the typewriter card and the reasoning half of the thinking process had both gone quiet, with nothing reporting it. Frames are normalized at the bridge onto the record both renderers already read, and paired with their turn through the attempt that opened them: a chunk frame names an attempt, not a turn, and guessing would type one turn's words into another turn's card.
- `agent.cancel()` takes a discriminated cause, not a label. `/stop` passed `'user'`; the host folds that value into the durable `turn/end` record through an exhaustive switch that throws on anything outside its own union — so the cancel corrupted the turn's ending rather than merely mislabelling it, and every reader of `reason.kind` then failed on the `null` that reached the log.
- A tool's description is read in the live agent's scope. `agentPresets.standingKeyFor()` was removed; the scope the host's own presenters pass is the AGENT, which sees the preset's rows *and* the agent's own, so the agent the host hands to `setup` is kept for the presentation reader instead.
- A preset that resolved but could not be composed is refused in the roster's own words. `resolve()` now succeeds for a broken preset and carries the failure as metadata, so the previous code reached an opaque refusal from `mount` a rung later, naming nothing.

### Fixed
- A tool result's body reaches the chat again. The payload is flat in session format v4 — the text is a top-level block and the call id sits on the message — while this channel still read the released nested `tool-result` wrapper that v4 explicitly refuses, so every result rendered as an empty code block.
- Plan mode is read from the service that owns it. The session no longer exposes its raw event array, so the fold that guarded `exit_plan_mode` read nothing and the guard silently passed: the shadow tool ran outside the mode it is only meaningful in.
- Onboarding is recognised by the provisioning CLI on a 0.1.7 host. `status`/`start` decided whether to watch for a QR scan by looking for this plugin's section in `settings.yaml` — a document the host now imports and renames — so a bot scanned before the upgrade looked like one that had never been scanned, and `start` would print a second code and create a second app. The check reads the state domain first, then the renamed document.
- The permission picker's copy, the durability notes and the operator console lines say "durable storage" rather than naming a service that no longer exists.

### Internal
- Host contracts in `src/host.ts` re-read against dsh `0.1.7-alpha.2`: `commands.execute` gained a required `submittedAttachments` parameter *before* the signal — a three-argument call handed the signal to the wrong parameter and left the real one undefined, so every resolvable slash command threw; `sessionPersistence.list` takes an options object and answers with one snapshot per session; a session record gained `persisted`; `agent/inbox/claimed` always carries its turn; a tool definition must declare `output` (all three of this channel's tools already did); `systemPrompt.section` shadows rather than throws across layers; `AgentSetup` hands the agent to its callback.
- `@deepseek-ai/schemastery` follows the host to `^3.18.4`, `zod` is a direct dependency for the domain's record schemas, and the host's storage packages are development dependencies used only to prove the declared domain spec against the host's own `defineDomain` in a test.

## 0.0.7 — 2026-08-19

Thanks to @HarveyZed for `/session` (#9, the groundwork for `/sessions`),
@heshuaichen-charlie for the file transfer (#7) and the pnpm build-policy fix (#3), and
@vidgewong for proxy support (#5).

### Added
- `/sessions` continues a session this conversation did not start: the one `/new` left behind, or the one opened on a laptop in the web UI and now wanted on a phone. A conversation's session id is derived — chat, workspace, epoch — and that derivation is what makes a restarted process find the same conversation again; a pick is an override on it, and everything else follows from what a chat can safely be shown and safely be given. Nothing is typed: a session id is a machine identifier, so every switch is a press on a row this channel produced, which is also what keeps authorization in one place. The list is that place — a conversation is offered its own past sessions and sessions no conversation owns, never another chat's, whose title alone summarizes what was said there. The workspace decides what is on offer, because a session carries the directory it runs in and continuing one from elsewhere would move the sandbox without anyone saying so. Two kinds never appear at all: work an agent delegated to itself, which is a transcript answering to nobody rather than a conversation, and anything the operator archived, since archiving is the host's own “hide this from every surface” and a chat still offering it would be the one place that decision did not land. What each row shows is what a person recognizes a conversation by — the last thing a HUMAN said in it, since the same stream also carries system prompts and skill catalogs, and titles are folded from the first prompt, which makes half of them “Hello” — and the list reads newest-activity first, which is the timestamp each row prints. And a pick is undone by picking: the conversation's own derived session is always a row, so going back is the same gesture as going away, while `/cd` and `/new` end a pick on their own — both of them ARE a change of session. A picked session that cannot be resumed is never started over in place: a pick names a conversation that already exists, so an empty session created under its id would be written over the very thing someone asked to carry on with; the chat is told, and the pick is retired so the next message lands on its own session.
- Files sent to the chat land in the workspace, so the model reads them instead of guessing. The transport already put a `<file name="app.log"/>` marker in the message text, which showed the model a name and no bytes — the worst of both, because a model handed a file name answers as though it had read the file. Every file a message carries (documents, images, voice notes, video; a sticker is not a file) is now streamed into `.dsh-lark/inbox/<timestamp>-<message hash>/` under the conversation's own workspace, and a note riding the same message names the absolute path. The sender's file name is sanitized to one safe component, per-message directories scope collisions to a single message, and a name that survives sanitizing down to nothing lands as `file`. Nothing is dropped in silence: a file over the per-file ceiling, over the per-message total, refused by configuration, or lost to a failed download leaves a note saying so, because a model that received a file and believes it did not is worse off than one that knows what it is missing. Images pass through this and the attachment path both, and are downloaded exactly once. The first landing in a workspace adds one line suggesting `.dsh-lark/` for `.gitignore`; the channel never edits that file itself, and never deletes what it landed.
- `send_file` hands the model's own artifacts back to the person who asked — a report, a diff, a generated image, exported data — from inside the workspace and only ever to the chat the agent already belongs to. In a direct message it goes straight out: the reader is the person already driving the agent, so an approval would only breed the fatigue that ends in blind approving. In a group every send raises an approval card showing where the file sits inside the workspace, the workspace's own name and the size, and the bytes are read BEFORE the room is asked so what the card certifies is the artifact that leaves. Both halves of that location are cut from the canonical path the containment check cleared, so a symlink still cannot present itself as a file the room believes it is approving, while the operator's home directory and login name stay out of the group. Reading first is what bounds the card's cost, and the count of undecided cards is bounded too: three per chat, after which a send is refused on the spot rather than pinning a fourth buffer for the half-hour a card may stand. There is no setting that turns that group card off, and none that raises the three — either would be an official back door onto the prompt-injection chain (ADR 0002). A path that leaves the workspace is refused after `realpath`, not before it, so a symlink cannot walk out through a name that looks local; the refusal reaches the model in English with the reason, and an escape attempt reaches the operator console.
- `/get <path>` sends one workspace file to the chat, with no agent and no card: a human who typed the path has stated his intent, and making him approve his own command is theatre. It answers in a chat that has no session yet, resolves relative paths against the conversation's workspace, and walks the exact same containment check the model's tool does. A file that cannot be read is reported by its place inside the workspace, with the absolute prefix taken out of the filesystem's own message too — a read failure is the branch an injected instruction can provoke on purpose, and in a group the reply is read by the whole room. The same scrub covers what `send_file` tells the model, which no more gets a path it did not type itself than any other refusal here hands it one.
- Four configuration fields, both switches on by default: `receiveFiles` (`true`) and `maxReceiveFileBytes` (20 MiB) for what arrives, `sendFiles` (`true`) and `maxSendFileBytes` (20 MiB) for what leaves. Inbound content never enters the model's context — it lands on disk and the model gets a path — and the outbound risk is handled structurally by the gate above, so a gate that only exists when a deployment goes looking for it would be a gate designed not to be used. Where `sendFiles` is off, or the host registry cannot take a per-agent tool, `send_file` is absent and the standing prompt says so, so the model writes its findings into the reply instead of offering an attachment forever; `/get` stays available either way.
- The approval card names the escalation it is granting, and can grant more than one call. A host approval request carries the tool and the reason but not the sandbox mode being asked for — that rides the call's own `sandbox_permissions`, which this channel already snapshots, so the card can say "this call asks to be raised to danger-full-access" instead of showing a command and hoping. Where a call did ask, a third button settles the approval and then switches the conversation to that preset, in that order: the preset also sets the approval policy to `never`, and `never` REFUSES what still needs approval, so switching first could reject the very decision being made. The button says all of that where it is pressed.
- `/permission` answers with a picker, and a switch runs from the agent's own idle phase. The host command always took a preset name; a bare `/permission` only printed one, so switching meant knowing the name and typing it. Rows now carry what each preset means — the host's own name and description, plus this channel's own words for the unconfined one, which stops the ASKING as well as the confining — and a press runs the host's own command. Reading is a read: the preset comes from the published `permissions` projection, because running `/permission` to find out appends to the session log, and a card that "just looks" must not be a second writer. Writing waits its turn: every switch is queued per conversation and claims the agent's idle phase through `runMaintenance`, so it can never land beside a running turn or inside the publication of one — the two ways this channel has already torn a session log. A card settles the moment it is pressed and repaints when the switch lands, so what it says is what happened.
- One rule decides who may change a preset, wherever it was asked from. The picker, the typed `/permission <name>` and the approval card's third button now pass the same check, and it is asymmetric on purpose: taking the sandbox off is a grant and needs whoever may approve one, while putting it back on is something anyone who may drive the conversation can do. The typed form used to walk straight into the host command, so the card could refuse a switch that typing performed — and the card, gating both directions the same way, refused an ordinary member the switch that makes their own conversation safer.
- `/status` gained the preset row, so a session that stopped asking is something you can see rather than something you notice by the silence. The approval card's third button appears only where the switch it promises can actually happen: the preset has to exist in this deployment, the command has to be composed, and the host has to lend an idle phase to run it from.

- The websocket transport respects the proxy environment, so a deployment behind a corporate proxy connects instead of hanging on a handshake nothing routes. `respectProxyEnv` is on, which means `HTTPS_PROXY`/`HTTP_PROXY`/`NO_PROXY` are read the way every other tool on that host reads them.

### Fixed
- A profile installs even where a dependency wants to run a build script. pnpm holds unapproved build scripts back, and a bot that never finished installing is a bot that never starts: the generated profile now approves what it actually needs and pins `strictDepBuilds: false`, so a future dependency's script is skipped with a warning rather than failing the install of a running deployment.
- Settled approval cards best-effort resolve a decider name from the chat roster when the platform callback carries only an open id. Missing roster permission, lookup failures, and departed members still settle the approval and safely show the open id, while unauthorized clicks never trigger a roster lookup.
- A control card's buttons keep working. The transport drops a repeated card action for twelve hours, keyed by the message, the operator and the payload — right for a redelivered event, wrong for a person pressing refresh a second time, picking a model they picked before, or switching a preset back. Every rendering of the status, model and permission cards now stamps its payloads, so a later press is a different event, and a click is answered immediately with the work done behind it: the platform stops showing a callback's result after a few seconds, which is why a switch that worked looked like a dead button.
- A card click resolves the conversation the way a message does — by key, then the session it derives to — instead of scanning bindings for a matching chat. A chat that had run `/new` or `/cd` was still holding its older sessions in that table, so a click found the first, released one and reported that nothing was running beside a conversation that plainly was. A conversation with no live agent is now opened for the switch rather than told to send a message first: a preset belongs to the durable session, which outlives the process.
- Two people talking in one chat no longer answer for each other under a finer session scope. The transport merges a chat's burst into a single message with the latest sender and thread attached, which is right when a chat owns the session and wrong for `chat-thread` and `chat-sender`; the merge window is now closed for those scopes.
- A reply is aimed where the turn actually takes the message: `agent/inbox/claimed`, which lands before the turn's first step. The session log's own order is `turn/start`, `step/start`, `user/message`, so aiming at that last record arrived after the turn had already begun producing. An artifact `send_file` hands over early in a turn now lands under the ask for the same reason, because both the renderer's aim and the file's travel through one place.
- Who may loosen a conversation's permissions is decided by what the preset DOES, not by what it is called. A deployment defines its own preset table, so `unrestricted-prod: { sandbox: danger-full-access, approval: never }` walked past a check that only knew the name `danger-full-access`; the sandbox mode and the approval policy now decide, and a preset whose bundle cannot be read needs an approver rather than being assumed harmless.
- A conversation's queued switches are cancelled BEFORE its agent is released, and the release waits for them. Releasing is what makes an agent idle, so a switch waiting for exactly that could slip through the window and write to a session being disposed. Cancellation also reaches into the wait itself rather than queueing behind it, and disposal now waits for the work that surrounds a switch — opening an agent, answering the chat, repainting a card — not only for the command.

## 0.0.6 — 2026-08-15

- `dsh-lark-channel upgrade` installs the newest CLI and restarts the bot on it, in one command. `start` pins the plugin to the CLI's OWN version, so a globally installed CLI upgraded by re-running `start` alone would silently re-pin the version it already had; `start` and `status` now also mention a newer release when one exists. Through npx there is nothing to install and the command says so instead of pretending.
- The CLI spells commands back the way you invoked it. Run through `npx` its binary lives in a throwaway cache, so every hint that said `dsh-lark-channel status` was telling half its users to run something that does not exist; usage and every message now print `npx dsh-lark-channel@latest …` for that caller and the bare name for an installed one. Installing globally stays a choice the reader makes, not a machine-wide change the tool makes for them.
- `/new` starts a fresh session where the conversation already stands. A session id is derived rather than allocated, so nothing varied when someone wanted an empty context without moving: an epoch — stored beside the workspace and model maps, absent meaning zero — now folds into the id, and zero derives exactly the id it always did. It is per (conversation × directory), so starting over in one workspace leaves the thread you would `/cd` back to intact. Nothing is deleted: the previous session stays on disk, and the workspace and model route carry over.
- Chat agents are told where they woke up, in one sentence: the bot account they speak as, that their reply IS the message, and that answering is optional. Without it an agent read "say hello to the other bot" as an investigation and shelled out to a CLI to send a message its own reply would have sent. A message from another agent carries one more line — the exact `<at user_id="…"></at>` that hands the turn back to THAT agent, or silence to end it — which rides that message rather than every human one. By id rather than by name: names repeat, and a mention resolving to the wrong colleague or to nobody would end an exchange meant to continue.
- Two bots can talk to each other, by default. A message from a bot used to be dropped outright; bot traffic is now narrowed rather than gated, like every other reach here — `botPeers` restricts it to named ids when a deployment wants that, and empty narrows nothing. What bounds the exchange instead is `botHops`: a conversation may run six consecutive bot-sourced turns before the channel stops and says so in the chat, and a human message refills the budget. Each bot is named once per chat on the operator console, whether it was answered or narrowed out, and a channel never answers its own voice.
- A second bot can be composed alongside the first. `instance` names a row, and that name keys the three identifiers two rows would otherwise write over each other with: the settings section holding their workspace and model maps, the credential holding their app secret, and the prefix their session ids carry — without which two bots invited to the SAME group derive one session id and share one agent. A row with no name keeps the original identifiers byte for byte, so nothing an existing deployment has stored moves.
- `/status` reports what the conversation is spending: how full the model's context is (`32.5k / 128k`, with the share of the window) and the whole-session token totals, read from the host's own token-meter projections. Both rows appear only where a deployment composed that meter and the session has actually made a request — a row claiming zero where nothing is measured is a lie an operator acts on.

### Changed
- The app secret is stored through the host `credentials` seam instead of the user settings document. Onboarding writes the scanned secret to the credential `LARK_APP_SECRET` and keeps only a reference in settings; a secret already sitting in the settings document moves behind that reference on the next boot, so an existing deployment is repaired by restarting rather than by scanning again. A deployment that injects `appSecret` in its composition still owns it, and one with no credentials provider composed keeps working exactly as before.

### Fixed
- A profile is never pushed back to an older plugin. `start` pinned the profile to the CLI's own version unconditionally, so installing an older CLI and running it downgraded a working bot — and a bot downgraded past the credential migration finds a settings section it cannot read, connects to nothing, and quietly asks to be set up again. Both `start` and `add` now refuse, naming the two versions and the upgrade.
- `upgrade`, `add`, and `remove` act on the service that is installed rather than on a default. Each read the profile from a constant and the workspace from the current directory, so `upgrade` run in `/tmp` rewrote a `--profile web --workspace /repo` service into `lark` and `/tmp`, and `add` edited a profile nobody was running. The installed unit already records both, so it is read back from there, and an explicit `--profile` / `--workspace` still wins.
- `add` brings the profile's plugin to the CLI's exact version before writing a row. The row names an `instance`, an option only a new enough plugin has; an older one rejects the whole row and takes the bot down with it — so a new CLI could break a profile it had not updated.
- A question the model marked `multi_select` can now be answered with more than one option. Its card was built from single-choice controls, so the first press settled a question that may take three answers; it now renders a form whose multi-select submits the chosen set in one action, carrying option positions rather than labels. A submission that names nothing leaves the card live, and typing an answer still works as it does for every other question.

## 0.0.5 — 2026-08-15

- Model questions reach the chat as cards. `ask_user_question` is shadowed in each chat agent's own layer — the host's layered tool registry resolves the nearest registration and reserves only `run_code` from shadowing — so the model's options render as buttons and a click answers them; when no option fits, an ordinary reply is the answer and does not start another turn. Cancellation, session release, and a thirty-minute silence all settle the question empty and repaint its card, so a turn is never hung on one. `ask_user_question` accordingly leaves the default `denyTools`.
- Plan review reaches the chat. `exit_plan_mode` is shadowed per chat agent the same way the question tool is, wherever a plan service exists to leave plan mode afterwards: the plan is sent as an ordinary message so its markdown renders, and the decision follows as a card. Approval calls the plan service's own public switch rather than a copy of its state machine; words typed instead go back to the model as feedback, and a dismissed review tells it to stop and wait rather than present again. `denyTools` is empty by default as a result.
- `/model` answers with a picker over the advertised routes — the route in use states itself instead of offering a press, and a conversation that left the default gets a way back — while `/model use <provider/model>` and `/model reset` stay exactly as they were, for anyone who already knows the route. `/status` answers with a readout of what the next message will do, and a refresh that re-reads live state rather than repainting a snapshot. Both cards carry the conversation they govern, so a forwarded card governs nothing and a per-sender conversation cannot be switched by someone else in the room.

### Changed
- Every interactive card rebuilt on one visual language: a semantic ink per state, one type role per purpose, a 20px grid, and copy that names the action rather than the gesture. Options that carry an explanation become full-width clickable rows so the reason sits inside the thing you press, instead of a legend below it. This channel's own copy is bilingual and ships an `i18n` map per string, so one card serves a mixed room in each reader's language, while model-authored text stays literal and untranslated — rewriting a command would be a lie about what runs.

### Fixed
- The bot's slash panel is published from a RESUMED session too, not only a fresh one. A chat that already had a durable session never took the create rung again, so the panel froze at whatever the channel offered the day that session began: every command added later worked when typed and was invisible to anyone who reached for `/`.
- A tool whose per-agent shadow could not be registered is denied again, and the guard that enforces it is installed whenever anything is actually denied. It used to be keyed on the CONFIGURED deny list, so an empty one skipped installing the guard the fallback depends on.
- Concurrency hardening across the bridge, closing six verified races. Inbound handling returns its promise to the transport, restoring the SDK's per-chat serialization that a voided promise had discarded. Approval questions copy an immutable call snapshot — keyed by session and cleaned per turn — so a card can never show one session's command while approving another's, and live as a small state machine registered before the card send, so an abort before, during, or after the send settles exactly once and repaints the card. Conversation releases advance a generation synchronously, so a walk that a release supersedes disposes its own product and retries instead of handing out a dying agent. Binding creation is single-flight. Reply targets correlate through the host's `user/message` events — a turn may consume several queued messages, and the answer follows the message actually consumed (the last of several), never arrival order; a turn that claims no message sends unaimed rather than guessing.
- The reconnect watchdog now spends a budget: the platform meters connection attempts, so a never-resolving outage would have had it rebuilding forever. Ten rebuilds per thirty minutes are admitted — comfortably above what the backoff produces for a genuinely degraded link — and beyond that it pauses, says for how long, and resumes when the window slides, rather than burning the quota.
- A reconnect watchdog supervises the transport's own recovery promise: the SDK's reconnect loop has terminal states (source-verified give-up paths, and a hang that schedules nothing), which left a live process with a silently dead lifeline for hours. A `reconnecting` not followed by `reconnected` within the deadline now rebuilds the transport through its public lifecycle, retrying under capped backoff and never going silent.
- Operator console lines carry timestamps; the incident above was dated off a file mtime because the log could not say when its last line was written.

## 0.0.4 — 2026-08-14

### Added
- In-chat workspace switching: `/cd <path|name>` points a conversation at a directory and `/ws` lists every workspace the host registry knows, each reachable by bare name. Every (conversation × directory) pair owns a durable session, so returning to a directory resumes the context built there. Switches persist through the settings service, `workspaceRoots` fences where `/cd` may go, the filesystem root / home root / home's parent are never accepted, and both commands run without an agent.
- Per-conversation model switching: `/model` shows the current route and the host llm registry's advertised catalog, `/model use <provider/model|model>` switches from the next message on — the same session resumes under the new route with its context intact — and `/model reset` returns to the deployment default. Switches persist through the settings service; unlisted routes are set with a note, since the host catalog is advisory.
- `/status` reports the conversation's workspace, model route, session id, turn activity, pending approvals, and the running plugin's version — without creating a session to answer.
- A packaging spec packs the real tarball on every `pnpm test`, asserting the emitted runtime files and their relative-import graph ship closed.

### Fixed
- `files` now ships `lib` wholesale: the version helper became a bundler chunk shared by two entries, and the enumerating list did not carry it, so installs crash-looped on `ERR_MODULE_NOT_FOUND`. `prepack` is declared alongside `prepare`.
- A `/cd` or `/model` switch that disposes a mid-turn agent clears the conversation's running mark itself, so `/status` cannot report a disposed turn as still running.
- A message racing a switch's release can no longer be handed an agent mid-disposal: session acquisition re-derives the id and self-heals a stale binding.

## 0.0.3 — 2026-08-14

### Fixed
- systemd units now send the bot's console to `~/.dsh-lark-channel.log` instead of the journal, which had left the log file empty on Linux — `start` could never relay the first-run QR code there.
- `start` under systemd now attempts `loginctl enable-linger` and says so when lingering stays off, since a user service otherwise stops at logout.

### Added
- `dsh-lark-channel logs [-f]` prints the bot's recent console output, following it with `-f`.

## 0.0.2 — 2026-08-14

### Added
- A one-command deployment CLI: `npx dsh-lark-channel start` provisions a dedicated profile, runs it in the background under launchd or `systemd --user` from the first moment, and relays the log to the terminal until the QR scan lands. `stop`, `restart`, and `status` manage it afterwards; systems with no supervisor fall back to a foreground run.
- Unit files carry an explicit PATH (a supervisor's stunted default cannot run a `#!/usr/bin/env node` dsh), are user-only, escape everything interpolated, and forward environment-supplied Lark credentials so the supervised process sees them too.
- CI runs typecheck and tests on push and pull request.

## 0.0.1 — 2026-08-14

- First npm release: the Lark/Feishu IM bot channel plugin, installable with `dsh plugin --profile web add dsh-lark-channel` — the registry tarball ships `lib/` prebuilt, so nothing compiles on install.
