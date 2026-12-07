/**
 * Per-conversation model routing. `/model use` points one conversation at a
 * provider/model route; unlike a workspace switch this keeps the SAME session —
 * a route is an `agentOptions` fact the host accepts on resume, not part of the
 * session's identity — so the conversation continues with its context intact
 * and only the model changes from the next message on.
 *
 * The catalog shown by `/model` comes from the host `llm` registry's own
 * listing. It is advisory by that service's contract: adapters may accept
 * models they do not list, so an unlisted route is set with a note, never
 * rejected.
 *
 * The mapping persists through this channel's own durable store, beside
 * as credentials and workspace switches.
 * @module @nextnowlabs/dsh-lark/model
 */

import { modelCard } from './cards.ts'
import { marked } from './clicks.ts'
import type { HostAgentOptions } from './host.ts'
import type { ConversationSubject } from './session.ts'

/** Show or switch this conversation's model route. Channel-owned: needs no agent. */
export const MODEL_COMMAND = 'model'

/** Marks this plugin's model buttons apart from other card actions. */
export const MODEL_ACTION = 'dsh-lark/model'

/** How many routes the picker offers before it defers to the typed form. */
const PICKER_ROWS = 10

/** Card payload carried by one model pick. */
export interface ModelActionValue extends ConversationSubject {
  readonly kind: typeof MODEL_ACTION
  /** The route to switch to; absent means "back to the deployment default". */
  readonly route?: string | undefined
  /**
   * The thinking intensity a route row follows. Absent on the model list;
   * present on an effort row, with `''` meaning the model's own default.
   */
  readonly effort?: string | undefined
  /** Return to the model list without changing anything. */
  readonly back?: true | undefined
}

/**
 * Narrow an arbitrary card-action value to this module's pick payload.
 * @param value - raw button value from a card action event.
 * @returns the typed payload, or undefined for foreign card actions.
 */
export function modelActionValue(value: unknown): ModelActionValue | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (record.kind !== MODEL_ACTION) return undefined
  if (typeof record.key !== 'string' || typeof record.chatId !== 'string') return undefined
  if (typeof record.chatType !== 'string') return undefined
  if (record.owner !== undefined && typeof record.owner !== 'string') return undefined
  if (record.route !== undefined && typeof record.route !== 'string') return undefined
  if (record.effort !== undefined && typeof record.effort !== 'string') return undefined
  if (record.back !== undefined && record.back !== true) return undefined
  return {
    kind: MODEL_ACTION,
    key: record.key,
    chatId: record.chatId,
    chatType: record.chatType,
    ...record.owner === undefined ? {} : { owner: record.owner },
    ...record.route === undefined ? {} : { route: record.route },
    ...record.effort === undefined ? {} : { effort: record.effort },
    ...record.back === true ? { back: true } : {},
  }
}

/** Entry value marking "explicitly the default": deep-merge persistence cannot delete a key. */
const DEFAULT_MARKER = ''

/** One provider/model pair, both halves known. */
export interface ModelRoute {
  readonly provider: string
  readonly model: string
  /** Adapter-owned thinking intensity, when this conversation chose one. */
  readonly reasoningEffort?: string | undefined
}

/** One advertised model, as the host llm registry lists it. */
export interface CatalogEntry {
  readonly provider: string
  readonly id: string
  readonly name: string
}

/** One selectable thinking intensity, as the model's adapter names it. */
export interface ReasoningEffort {
  readonly id: string
  readonly name: string
  readonly description?: string | undefined
}

/** What one model supports for thinking intensity. */
export interface ModelReasoning {
  readonly efforts: readonly ReasoningEffort[]
  readonly defaultEffort?: string | undefined
}

/**
 * Render a route (or a partial deployment selection) for the chat.
 * @param options - provider/model, either possibly absent.
 * @returns `provider/model`, the present half alone, or the host-default label.
 */
export function formatRoute(options: HostAgentOptions): string {
  const parts = [options.provider, options.model].filter(
    (part): part is string => part !== undefined && part !== '',
  )
  const route = parts.length === 0 ? '宿主默认' : parts.join('/')
  return options.reasoningEffort === undefined || options.reasoningEffort === ''
    ? route
    : `${route} · ${options.reasoningEffort}`
}

/**
 * Serialize a route for the persisted entry. The first `/` splits it back
 * apart, so the provider half must not contain one — and host provider route
 * keys do not, while model ids (`org/model` styles) may.
 */
export function serializeRoute(route: ModelRoute): string {
  if (route.reasoningEffort === undefined || route.reasoningEffort === '') {
    return `${route.provider}/${route.model}`
  }
  // The legacy form stays readable for the common case; a route carrying a
  // thinking intensity is JSON so a model id containing the old delimiters
  // cannot be misread as one.
  return JSON.stringify({
    provider: route.provider,
    model: route.model,
    reasoningEffort: route.reasoningEffort,
  })
}

/**
 * Parse one persisted entry back into a route.
 * @param entry - a non-marker entry value.
 * @returns the route, treating everything after the first `/` as the model id.
 */
export function parseRoute(entry: string): ModelRoute | undefined {
  if (entry.startsWith('{')) {
    try {
      const parsed = JSON.parse(entry) as Record<string, unknown>
      if (typeof parsed.provider !== 'string' || typeof parsed.model !== 'string') return undefined
      if (typeof parsed.reasoningEffort !== 'string' && parsed.reasoningEffort !== undefined) return undefined
      if (parsed.provider === '' || parsed.model === '') return undefined
      return {
        provider: parsed.provider,
        model: parsed.model,
        ...parsed.reasoningEffort === undefined || parsed.reasoningEffort === ''
          ? {}
          : { reasoningEffort: parsed.reasoningEffort },
      }
    } catch {
      return undefined
    }
  }
  const separator = entry.indexOf('/')
  if (separator <= 0 || separator === entry.length - 1) return undefined
  return { provider: entry.slice(0, separator), model: entry.slice(separator + 1) }
}

/** What one `/model use` or `/model reset` attempt concluded. */
export interface RouteChange {
  /** False when the conversation was already on that route. */
  readonly changed: boolean
  /** Whether the mapping survives a restart. */
  readonly durable: boolean
}

/** Construction options for {@link ChatModels}. */
export interface ChatModelsOptions {
  /** Persisted conversation-key → serialized route; {@link DEFAULT_MARKER} means default. */
  readonly entries?: Record<string, string> | undefined
  /** Merge one patch into this channel's durable store; false = not durable. */
  readonly persist?: ((patch: { chatModels: Record<string, string> }) => Promise<boolean>) | undefined
  /** Operator console line. */
  readonly report?: ((line: string) => void) | undefined
}

/**
 * The per-conversation model state: which route each conversation asked for,
 * against the deployment default meaning "no entry". Pure state plus injected
 * persistence, mirroring the workspace store.
 */
export class ChatModels {
  private readonly entries: Map<string, string>
  private readonly persist: (patch: { chatModels: Record<string, string> }) => Promise<boolean>
  private readonly report: (line: string) => void
  /** The non-durable warning is orientation; once is enough. */
  private warnedNotDurable = false

  constructor(options: ChatModelsOptions = {}) {
    this.entries = new Map(Object.entries(options.entries ?? {}))
    this.persist = options.persist ?? (async () => false)
    this.report = options.report ?? (() => {})
  }

  /** The route one conversation asked for, or undefined for the deployment default. */
  routeFor(key: string): ModelRoute | undefined {
    const entry = this.entries.get(key)
    if (entry === undefined || entry === DEFAULT_MARKER) return undefined
    return parseRoute(entry)
  }

  /** Whether one conversation runs on the deployment default. */
  isDefault(key: string): boolean {
    return this.routeFor(key) === undefined
  }

  /**
   * Whether this conversation explicitly asked for the deployment default.
   *
   * "Never chose" and "chose the default" both read as no route, but they are
   * different instructions to a resumed session: the first leaves a route
   * chosen on another surface alone, the second replaces it.
   * @param key - conversation key.
   * @returns true only for a recorded reset.
   */
  isReset(key: string): boolean {
    return this.entries.get(key) === DEFAULT_MARKER
  }

  /** Point one conversation at a route. */
  async set(key: string, route: ModelRoute): Promise<RouteChange> {
    return this.record(key, serializeRoute(route))
  }

  /** Return one conversation to the deployment default. */
  async reset(key: string): Promise<RouteChange> {
    // Explicit even when no route was recorded: "reset" is an instruction for
    // the session's NEXT step, and that session may carry a route chosen on
    // another surface which a bare absence cannot clear.
    return this.record(key, DEFAULT_MARKER, true)
  }

  private async record(key: string, value: string, force = false): Promise<RouteChange> {
    const changed = force || (this.entries.get(key) ?? DEFAULT_MARKER) !== value
    this.entries.set(key, value)
    let durable = true
    if (changed) {
      durable = await this.persist({ chatModels: { [key]: value } }).catch((error: unknown) => {
        this.report(`lark-channel: persisting the model switch failed: ${String(error)}`)
        return false
      })
      if (!durable && !this.warnedNotDurable) {
        this.warnedNotDurable = true
        this.report('lark-channel: model switches are in-memory only (no durable storage); they reset on restart')
      }
    }
    return { changed, durable }
  }
}

/**
 * Build the picker for one conversation.
 *
 * The catalog is advertised rather than exhaustive, so the picker offers the
 * first {@link PICKER_ROWS} routes and says how many it left out — the typed
 * form reaches any of them, including routes the registry never listed.
 * @param subject - the conversation the card governs and the chat it lives in.
 * @param catalog - advertised routes.
 * @param current - the route this conversation asked for, if any.
 * @param deploymentRoute - the default's display form.
 * @returns a card object for `send({ card })`.
 */
export function modelPickerCard(
  subject: ConversationSubject,
  catalog: readonly CatalogEntry[],
  current: ModelRoute | undefined,
  deploymentRoute: string,
  effort?: {
    readonly current?: string | undefined
    readonly defaultEffort?: string | undefined
    readonly value: object
  } | undefined,
): object {
  const shown = catalog.slice(0, PICKER_ROWS)
  // Marked per rendering: a picker card stays in the chat, and switching back
  // to a model already picked once is an ordinary thing to want.
  const pick = (route?: string): ModelActionValue => marked({
    kind: MODEL_ACTION,
    key: subject.key,
    chatId: subject.chatId,
    chatType: subject.chatType,
    ...subject.owner === undefined ? {} : { owner: subject.owner },
    ...route === undefined ? {} : { route },
  })
  return modelCard({
    current: current === undefined ? deploymentRoute : formatRoute(current),
    isDefault: current === undefined,
    entries: shown.map(entry => ({
      label: `${entry.provider}/${entry.id}`,
      detail: entry.name === entry.id ? undefined : entry.name,
      current: current !== undefined && entry.provider === current.provider && entry.id === current.model,
      value: pick(serializeRoute({ provider: entry.provider, model: entry.id })),
    })),
    hidden: catalog.length - shown.length,
    ...effort === undefined ? {} : { effort },
    // Nothing to reset to when the conversation is already on the default.
    ...current === undefined ? {} : { reset: pick() },
  })
}

/** One level's display name, falling back to its opaque id. */
function effortName(reasoning: ModelReasoning, id: string): string {
  return reasoning.efforts.find(effort => effort.id === id)?.name ?? id
}

/** What {@link runModelCommand} needs from the bridge. */
export interface ModelCommandPorts {
  /** The host llm registry's advertised routes; empty when none is composed. */
  readonly catalog: () => Promise<readonly CatalogEntry[]>
  /** The deployment default's display form. */
  readonly deploymentRoute: () => string
  /** Awaited after a change, before the reply; releases the conversation's agent. */
  readonly release: () => Promise<void>
  /** One exact route's thinking intensities, when its adapter names any. */
  readonly reasoningFor?: ((route: ModelRoute) => Promise<ModelReasoning | undefined>) | undefined
  /** The deployment default route, for `/model effort` before a chat chose one. */
  readonly deploymentSelection?: (() => ModelRoute | undefined) | undefined
}

/** What one typed thinking-intensity argument resolved to. */
export type EffortResolution =
  | { readonly effort: string | undefined }
  | { readonly reason: string }

/**
 * Resolve a typed intensity against what one model advertises.
 *
 * `default` is an instruction rather than a level: it records no explicit
 * effort, so a later adapter-default change is followed. An id and a display
 * name are both accepted, because a phone user should not have to know which
 * one the adapter calls "high".
 * @param input - the argument exactly as typed.
 * @param reasoning - the route's advertised levels, when known.
 * @returns the canonical effort id (or undefined for the model default), or a refusal.
 */
export function resolveEffortInput(
  input: string,
  reasoning: ModelReasoning | undefined,
): EffortResolution {
  const trimmed = input.trim()
  if (/^(default|auto|provider-default|-)$/iu.test(trimmed)) return { effort: undefined }
  if (reasoning === undefined) return { effort: trimmed }
  const byId = reasoning.efforts.find(effort => effort.id.toLowerCase() === trimmed.toLowerCase())
  if (byId !== undefined) return { effort: byId.id }
  const byName = reasoning.efforts.find(effort => effort.name.toLowerCase() === trimmed.toLowerCase())
  if (byName !== undefined) return { effort: byName.id }
  const available = reasoning.efforts.length === 0
    ? '该模型没有声明任何思考强度'
    : `可用：${reasoning.efforts.map(effort => `${effort.name}（${effort.id}）`).join('、')}`
  return { reason: `没有找到思考强度 \`${trimmed}\`。${available}。` }
}

/**
 * Resolve the operator's route input against the catalog: a full
 * `provider/model` form is taken as written, and a bare model id is accepted
 * when exactly one advertised route carries it — the same shorthand contract
 * `/cd` uses for directory basenames.
 * @param input - the operator's target exactly as typed.
 * @param catalog - advertised routes.
 * @returns the route with its catalog standing, or the refusal.
 */
export function resolveRouteInput(
  input: string,
  catalog: readonly CatalogEntry[],
): { route: ModelRoute; listed: boolean } | { reason: string } {
  if (input.includes('/')) {
    const route = parseRoute(input)
    if (route === undefined) return { reason: `\`${input}\` 不是合法的 \`provider/model\` 形式。` }
    const listed = catalog.some(entry => entry.provider === route.provider && entry.id === route.model)
    return { route, listed }
  }
  const matches = catalog.filter(entry => entry.id === input)
  if (matches.length === 1 && matches[0] !== undefined) {
    return { route: { provider: matches[0].provider, model: matches[0].id }, listed: true }
  }
  if (matches.length > 1) {
    const rows = matches.map(entry => `- \`${entry.provider}/${entry.id}\``).join('\n')
    return { reason: `模型 \`${input}\` 属于多个 provider：\n${rows}\n请用完整的 \`provider/model\`。` }
  }
  return {
    reason: catalog.length === 0
      ? '本部署没有可枚举的模型目录，请用完整的 `provider/model` 形式。'
      : `目录里没有 \`${input}\`。发 \`/${MODEL_COMMAND}\` 查看可用路由，或用完整的 \`provider/model\`。`,
  }
}

/** What one `/model` line produced: a card to send, or a line of markdown. */
export type ModelReply = { readonly card: object } | { readonly markdown: string }

/**
 * Run one `/model` command line and produce the chat reply.
 *
 * The bare form answers with the picker card; every other form answers in
 * text, because `/model use x` is what someone types when they already know
 * the route and want it applied without reading a card.
 * @param line - the complete line, slash included.
 * @param subject - the conversation the command is about, and where it lives.
 * @param store - the model route state.
 * @param ports - catalog, default display, and the release hook.
 * @returns the card or the markdown for the chat.
 */
export async function runModelCommand(
  line: string,
  subject: ConversationSubject,
  store: ChatModels,
  ports: ModelCommandPorts,
): Promise<ModelReply> {
  const key = subject.key
  const argument = line.trimStart().slice(1 + MODEL_COMMAND.length).trim()
  const [verb, ...rest] = argument.split(/\s+/).filter(part => part !== '')
  const currentRoute = store.routeFor(key)

  if (verb === undefined) {
    const catalog = await ports.catalog()
    const reasoning = currentRoute === undefined
      ? undefined
      : await ports.reasoningFor?.(currentRoute)
    const effort = currentRoute === undefined || reasoning === undefined
      ? undefined
      : {
          ...currentRoute.reasoningEffort === undefined
            ? reasoning.defaultEffort === undefined
              ? {}
              : { defaultEffort: effortName(reasoning, reasoning.defaultEffort) }
            : { current: effortName(reasoning, currentRoute.reasoningEffort) },
          value: marked({
            kind: MODEL_ACTION,
            key: subject.key,
            chatId: subject.chatId,
            chatType: subject.chatType,
            ...subject.owner === undefined ? {} : { owner: subject.owner },
            route: serializeRoute(currentRoute),
          }),
        }
    return { card: modelPickerCard(subject, catalog, currentRoute, ports.deploymentRoute(), effort) }
  }

  if (verb === 'reset') {
    const result = await store.reset(key)
    if (!result.changed) return { markdown: `🤖 本会话已在使用默认模型 \`${ports.deploymentRoute()}\`。` }
    await ports.release()
    const durability = result.durable ? '' : '\n（本部署没有可用的持久化存储，这次切换在重启后会丢失。）'
    return { markdown: `🤖 已切回默认模型 \`${ports.deploymentRoute()}\`\n下一条消息起生效，上下文保留。${durability}` }
  }

  if (verb === 'use') {
    const target = rest[0] ?? ''
    const effortInput = rest.slice(1).join(' ').trim()
    if (target === '') {
      return { markdown: `用法：\`/${MODEL_COMMAND} use <provider/model 或模型名> [思考强度]\`` }
    }
    const resolved = resolveRouteInput(target, await ports.catalog())
    if ('reason' in resolved) return { markdown: `⚠️ ${resolved.reason}` }
    const reasoning = await ports.reasoningFor?.(resolved.route)
    let effort: string | undefined
    if (effortInput !== '') {
      const parsed = resolveEffortInput(effortInput, reasoning)
      if ('reason' in parsed) return { markdown: `⚠️ ${parsed.reason}` }
      effort = parsed.effort
    } else {
      // Re-selecting the route already in force keeps its intensity: `/model
      // use same/model` is a model choice, not a request to forget a level.
      // `/model effort default` is the explicit way to go back to the model
      // default.
      const existing = store.routeFor(key)
      if (existing?.provider === resolved.route.provider && existing.model === resolved.route.model) {
        effort = existing.reasoningEffort
      }
    }
    const route: ModelRoute = effort === undefined
      ? resolved.route
      : { ...resolved.route, reasoningEffort: effort }
    const result = await store.set(key, route)
    if (!result.changed) return { markdown: `🤖 本会话已在使用 \`${formatRoute(route)}\`。` }
    await ports.release()
    const advisory = resolved.listed ? '' : '\n（目录未列出该路由；宿主目录是建议性的，仍按你给的设置。）'
    const durability = result.durable ? '' : '\n（本部署没有可用的持久化存储，这次切换在重启后会丢失。）'
    const effortLine = reasoning !== undefined && reasoning.efforts.length > 0
      ? effort === undefined
        ? `\n思考强度：模型默认${reasoning.defaultEffort === undefined ? '' : `（${effortName(reasoning, reasoning.defaultEffort)}）`}`
          + `；可用：${reasoning.efforts.map(level => `${level.name}（${level.id}）`).join('、')}`
          + `。用 \`/${MODEL_COMMAND} use ${formatRoute(resolved.route)} <强度>\` 指定。`
        : `\n思考强度：${effortName(reasoning, effort)}（${effort}）`
      : ''
    return {
      markdown: `🤖 已切换到 \`${formatRoute(route)}\`\n下一条消息起生效，上下文保留。${effortLine}${advisory}${durability}`,
    }
  }

  if (verb === 'effort') {
    const current = currentRoute ?? ports.deploymentSelection?.()
    if (current === undefined) {
      return {
        markdown: `请先用 \`/${MODEL_COMMAND} use <provider/model>\` 选一个模型，再指定思考强度。`,
      }
    }
    const reasoning = await ports.reasoningFor?.(current)
    if (reasoning === undefined || reasoning.efforts.length === 0) {
      return { markdown: `🤖 模型 \`${formatRoute(current)}\` 没有可选的思考强度。` }
    }
    const currentLabel = current.reasoningEffort === undefined
      ? `模型默认${reasoning.defaultEffort === undefined ? '（由模型决定）' : `（${effortName(reasoning, reasoning.defaultEffort)}）`}`
      : `${effortName(reasoning, current.reasoningEffort)}（${current.reasoningEffort}）`
    const input = rest.join(' ').trim()
    if (input === '') {
      return {
        markdown: `🎚 当前思考强度：${currentLabel}\n`
          + `可用：${reasoning.efforts.map(level => `${level.name}（${level.id}）`).join('、')}\n`
          + `用 \`/${MODEL_COMMAND} effort <名称或 id>\` 切换；\`default\` 恢复模型默认。`,
      }
    }
    const parsed = resolveEffortInput(input, reasoning)
    if ('reason' in parsed) return { markdown: `⚠️ ${parsed.reason}` }
    const route: ModelRoute = parsed.effort === undefined
      ? { provider: current.provider, model: current.model }
      : { provider: current.provider, model: current.model, reasoningEffort: parsed.effort }
    const result = await store.set(key, route)
    if (!result.changed) return { markdown: `🤖 本会话已在使用 \`${formatRoute(route)}\`。` }
    await ports.release()
    const durability = result.durable ? '' : '\n（本部署没有可用的持久化存储，这次切换在重启后会丢失。）'
    const label = parsed.effort === undefined
      ? `模型默认${reasoning.defaultEffort === undefined ? '' : `（${effortName(reasoning, reasoning.defaultEffort)}）`}`
      : `${effortName(reasoning, parsed.effort)}（${parsed.effort}）`
    return {
      markdown: `🎚 已切换 \`${formatRoute(route)}\`\n思考强度：${label}\n`
        + `下一条消息起生效，上下文保留。${durability}`,
    }
  }

  return {
    markdown: `用法：\`/${MODEL_COMMAND}\`、\`/${MODEL_COMMAND} use <provider/model> [思考强度]\`、`
      + `\`/${MODEL_COMMAND} effort [思考强度]\`、\`/${MODEL_COMMAND} reset\``,
  }
}
