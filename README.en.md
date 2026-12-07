# dsh-lark · DeepSeek Harness plugin for Feishu / Lark

[![npm](https://img.shields.io/npm/v/@nextnowlabs/dsh-lark)](https://www.npmjs.com/package/@nextnowlabs/dsh-lark) [![CI](https://github.com/nextnowlabs/dsh-lark/actions/workflows/ci.yml/badge.svg)](https://github.com/nextnowlabs/dsh-lark/actions/workflows/ci.yml) [![license](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)

English | [简体中文](README.md)

**Put the DeepSeek Harness (DSH) you already run into Feishu/Lark.**

Hand your agent work from the chat, watch it run, switch workspace and model as you go. Questions, plan reviews, and tool approvals come back to the same conversation, so nothing sends you to a terminal. When it helps, put several agents in one group and let them work together.

## Quickstart

```sh
npm i -g @nextnowlabs/dsh-lark
dsh-lark start
```

A QR code appears in the terminal. Scan it in Feishu to create the app, then DM the bot or @-mention it in a group.

Before the first dependency install, the command writes the profile's pnpm build policy: an unapproved dependency build script is warned about and skipped rather than failing the install, and protobufjs's notice-only postinstall is recorded as skipped by name. No manual `pnpm approve-builds` step is needed.

Prefer to install nothing? Run it through npx instead — every later command then carries the same prefix:

```sh
npx @nextnowlabs/dsh-lark@latest start
```

If DeepSeek Harness itself is not installed yet:

```sh
npm i -g @deepseek-ai/dsh
```

No public server, no callback URL.

## Why bother

- **Nothing to sit and watch.** Start the work from Feishu and check on it whenever.
- **More than a chatbot.** It switches real workspaces and models, and runs the commands and tools your Harness already has.
- **The decisions stay yours.** Model questions, plan reviews, and tool approvals land in the chat; a button or a sentence answers them.
- **Contexts stay apart.** Each chat, topic, and workspace keeps its own session.
- **Agents can work together.** One command adds another bot; in a group they hand the turn over by @-mentioning each other, with a hop limit that stops an endless exchange.

## A first run

Look around:

```text
/status
/ws
/ls
/cd my-project
/model
/agent
```

Then give it something to do:

```text
Find out why this project fails to build. Plan it first, and check with me before changing anything.
```

The work shows up in Feishu as it happens, and anything needing you arrives as a question, a plan, or an approval card. This channel's own wording renders in each reader's Feishu language.

## What it does

| Capability | What you get |
|---|---|
| Durable sessions | Survive a restart; the next message continues where you were, and `/new` starts over in place |
| Continue a session | `/sessions` lists what this conversation may continue in its workspace — its own history, plus sessions opened in the web UI or CLI — and one press switches to it; `/cd` and `/new` return it to the derived session |
| Workspaces | `/ws` lists known workspaces, `/ls [directory]` browses a directory and one press switches to it, and `/cd` switches directly; returning to one resumes the work you left there |
| Model switching | `/model` opens a picker; a model that exposes thinking intensities asks for one (default/low/high/…), the session and its context carry over, and the default is one press away |
| Agent preset switching | `/agent` opens a picker for the built-in and custom agent presets; a preset cannot change mid-session, so a switch starts a new session (the old one stays reachable through `/sessions`) |
| Native run view | Reasoning, tool calls, and results as a thinking process, with the answer sent on its own |
| Cards that ask | Single or multiple choice, or type an answer; approve a plan or send feedback; allow or refuse a tool call |
| Permission presets | `/permission` opens a picker saying what each preset may touch and whether it still asks; loosening the sandbox needs an approver, tightening it does not |
| Live status | `/status` shows workspace, model, session, and the permission preset in force — plus context occupancy and token totals where the host meters them — and refreshes in place |
| Session scope | One agent per chat, per topic thread, or per person in a shared chat |
| Several agents | Each bot keeps its own settings, credential, and sessions, and two of them can talk in one group |
| Slash commands | Host commands (`/plan`, `/compact`, …) run straight through the DSH command runtime |
| File transfer | A file sent into the chat becomes something the agent can read from the workspace; sending one back shows a group an approval card first |

## Commands

| Command | What it does |
|---|---|
| `/status` | Show and refresh workspace, model, and session; context and tokens where available |
| `/ws` | List the workspaces this channel can reach |
| `/ls [directory]` | List the current (or named) directory and switch workspace with one press; a relative path resolves against the current workspace |
| `/cd <name or path>` | Switch this conversation's workspace |
| `/get <path>` | Send a workspace file to the chat |
| `/model` | Open the model picker; a model with thinking intensities opens its effort pane next |
| `/model use <provider/model> [intensity]` | Switch without opening a card; name an intensity (`high`, …) or omit it (a new model uses its default, the same model keeps its current level) |
| `/model effort [intensity]` | Show or switch the current model's thinking intensity; `default` returns to the model default |
| `/model reset` | Back to the deployment default |
| `/agent` | Open the agent-preset picker |
| `/agent <preset id>` | Switch preset; your next message starts a new session |
| `/agent reset` | Back to the deployment's default agent preset |
| `/permission` | Open the permission-preset picker |
| `/permission <preset>` | Switch preset without opening a card |
| `/new` | Start a fresh session in place; workspace and model stay |
| `/sessions` | List the sessions this conversation may continue, one press each |
| `/sessions <keyword>` | Filter that list by title or id |
| `/stop` | Stop the running task |
| `/help` | Everything this chat accepts, host commands included |

## Running it

On macOS and systemd Linux the bot runs as a user service, so closing the terminal leaves it up:

```sh
dsh-lark status
dsh-lark logs -f
dsh-lark restart
dsh-lark stop
```

Started through npx, those same commands carry the `npx @nextnowlabs/dsh-lark@latest` prefix — the tool prints whichever form you are using, so what you read is what you can paste.

To upgrade:

```sh
dsh-lark upgrade
```

That installs the newest CLI and restarts the bot on it. Through npx there is nothing to upgrade — `npx @nextnowlabs/dsh-lark@latest start` already runs the newest — and either way `start` and `status` mention a newer release when one exists.

When the connection drops, the channel rebuilds its WebSocket under a quota and a backoff, so a live process is never a silently dead bot.

### More agents

Give a second Feishu app its own agent:

```sh
dsh-lark add reviewer
```

It writes the new row, restarts, and shows that bot's QR code. Once scanned it has its own settings, app secret, and sessions — nothing shared with the first.

Put both in one group and they hand the turn over by mentioning each other: one finishes a change and @s the reviewer, who can @ back for another pass. Six consecutive bot turns by default, and anyone speaking refills that. To take one out:

```sh
dsh-lark remove reviewer
```

Its credential and settings stay, so adding the same name back reaches the same bot.

To run Feishu inside the profile `dsh web` already uses:

```sh
dsh plugin --profile web add @nextnowlabs/dsh-lark@latest
dsh web
```

<details>
<summary>Permissions and advanced options</summary>

- The app's visibility scope decides who can reach the bot at all; `senderAllowlist`, `groupAllowlist`, and `approvers` narrow it further.
- `workspaceRoots` fences the directories a chat may switch into or browse; the conversation's own workspace stays browsable even outside them, but the filesystem root, a home directory, and a home's parent are never listed.
- `sessionScope` is `chat`, `chat-thread`, or `chat-sender`.
- `preset` names the deployment's default agent preset (meaningful only where the host composes an `agentPresets` roster); a conversation's `/agent` choice outranks it and persists. A preset decides the agent's tools and prompt sections, and the host only allows it to be chosen before the session's first turn — so `/agent` always starts a new session, with the old one still reachable through `/sessions`. Resuming a stored session joins the preset its log records, never today's configured default.
- `instance` names an extra bot row; the first stays unnamed, which keeps its settings and sessions exactly where they are.
- `botPeers` restricts which bots are answered; `botHops` bounds consecutive bot turns (six).
- A card that changes state is bound to the chat it was sent to: forwarded elsewhere, it governs nothing.
- The scanned app secret goes to the host's credentials service and the app id into this channel's own state domain — one JSON document per instance under `$DSH_HOME/storages/`, mode 0600. A secret an older version wrote into `settings.yaml` moves on the next boot, and the per-conversation state in that document is read back as a seed once the host has renamed it, so nothing is lost.
- Image input is off by default: turn on `attachImages` only for a model you know accepts images.
- `receiveFiles` is on by default: inbound files land under `.dsh-lark/inbox/<timestamp>-<message hash>/` in the conversation's workspace and are never cleaned up automatically — that's on you. The first file into a workspace prompts a suggestion to add `.dsh-lark/` to `.gitignore`, but the channel never edits that file itself.
- `sendFiles` is on by default too: a direct message sends straight through, a group shows an approval card on every send — carrying where the file sits inside the workspace, the workspace's own name, and the size, rather than an absolute host path everyone in the room would read. There is no setting to turn that group approval off, since it would be an official back door for a prompt-injection exfiltration chain.
- An outbound file is only ever named by where it sits inside the workspace. No absolute host prefix reaches anything a person or the model reads — including the filesystem's own message when a read fails, both in the `/get` reply and in what `send_file` tells the model. The failure branch is precisely the one a prompt injection can provoke on purpose.
- One group holds at most three files awaiting a decision. A group send reads the whole file into memory before the room is asked, so that what the room approves is the artifact that leaves — which means the number of undecided sends has to be bounded. A fourth is refused outright and the model is told to wait for the standing ones. The number is not configurable: raising it buys back the memory risk and the approval fatigue together.
- Settled approval cards record who decided: when the callback omits a name, the channel best-effort resolves it from the current chat roster. Missing roster permission, lookup failures, or departed members safely show the open id instead and never block approval or file delivery.
- The single-file ceiling defaults to 20 MiB, set separately for each direction with `maxReceiveFileBytes` and `maxSendFileBytes`; documents (pdf / xlsx / docx) only ever arrive as a download with no online preview, because the upstream SDK uploads every general file as the `stream` type instead of inferring one from the extension.
- Voice messages land on disk like any other file; nothing transcribes them.
- Configuration IS the `config` of this plugin's row in the profile patch (`~/.dsh/profiles/<profile>/cordis.patch.yml`), which is also what Settings → Plugins edits; the host hot-reloads the row, so no manual restart is needed.
- A conversation's own state (the workspace reached by `/cd` or an `/ls` press, the `/model` route, the `/agent` preset, the `/new` epoch, the `/session` pick) is not configuration: it lives in the host's `storageDomain`. A deployment that composes no storage still runs — such switches simply last for the process, and each command says so in its reply.

</details>

## Requirements

- Node.js `^24.22.3 || >=26.13.1`
- DeepSeek Harness `0.2.3-alpha.4` or a newer `0.2.x` release
- A Feishu or Lark tenant

A native thinking process needs Feishu PC 7.70 / mobile 7.74 or newer; older clients can use `output: 'stream'`.

## Development

```sh
pnpm install
pnpm test
pnpm build
```

## License

[BSD-3-Clause](LICENSE)

An unofficial community plugin, not affiliated with, authorized by, or endorsed by DeepSeek, Feishu, or Lark.
