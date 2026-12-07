/**
 * The directory browser behind `/ls`.
 *
 * A workspace is a directory, and the one thing a chat cannot answer by
 * remembering is "what is next to here?". `/cd` takes a path the person already
 * has in mind; this command is for finding it, so it lists what is actually on
 * disk and turns each directory into the same kind of pressable row `/sessions`
 * and `/model` already use.
 *
 * The list is a view of the filesystem, not of the channel's own history: a
 * directory the person has never opened is exactly what this is for. That makes
 * the authorization question sharper than a picker over remembered state, and
 * the answer is the same one `/cd` gives: a directory is offered only when a
 * switch to it would be legal, and every press is re-validated by
 * {@link ChatWorkspaces.switch} rather than trusted from the card's payload.
 * @module @nextnowlabs/dsh-lark/listing
 */

import { readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { directoryCard } from './cards.ts'
import { marked } from './clicks.ts'
import {
  canonicalDirectory,
  canonicalRoots,
  forbiddenReason,
  expandHome,
  withinRoots,
} from './workspace.ts'
import type { ChatWorkspaces } from './workspace.ts'
import type { ConversationSubject } from './session.ts'

/** List this conversation's directories. Channel-owned: it needs no agent. */
export const LS_COMMAND = 'ls'

/** Marks this plugin's directory rows apart from other card actions. */
export const LS_ACTION = 'dsh-lark/ls'

/** How many directory rows one card offers before it stops and counts the rest. */
export const MAX_DIRECTORIES = 16

/** How many file names one card shows as context beside the directories. */
export const MAX_FILES = 24

/** One directory a listing offers as a switch target. */
export interface ListingEntry {
  /** The entry's own name, never a path: it is what the row shows. */
  readonly name: string
  /** The canonical path a press switches to. */
  readonly path: string
  /**
   * Whether a press would land. A directory can be listed without being a
   * legal workspace — the children of a deployment default placed outside
   * `workspaceRoots` are the ordinary case — and offering that row as a button
   * would promise a switch the guard is going to refuse.
   */
  readonly switchable: boolean
}

/** One directory's listing, as the card and the command reply consume it. */
export interface DirectoryListing {
  /** The canonical directory that was read. */
  readonly path: string
  /** The conversation's canonical workspace, when it could be resolved. */
  readonly current?: string | undefined
  /** The parent directory, when a switch to it would be legal. */
  readonly parent?: string | undefined
  readonly directories: readonly ListingEntry[]
  /** Visible file names, as context rather than as switch targets. */
  readonly files: readonly string[]
  readonly omittedDirectories: number
  readonly omittedFiles: number
}

/** What one listing attempt concluded. */
export type ListingResult =
  | { readonly ok: true; readonly listing: DirectoryListing }
  | { readonly ok: false; readonly reason: string }

/** Construction options for {@link listDirectory}. */
export interface ListingOptions {
  /**
   * The conversation's current workspace. It is listable even outside every
   * root — the operator chose it — but never when it is a guarded root or home.
   */
  readonly current?: string | undefined
  /** Directory prefixes a listing may browse; empty allows anywhere. */
  readonly roots?: readonly string[] | undefined
  /** Home for `~` expansion and the forbidden-directory rules; tests substitute one. */
  readonly home?: string | undefined
  readonly maxDirectories?: number | undefined
  readonly maxFiles?: number | undefined
}

/**
 * Turn what was typed after `/ls` into the absolute path to read.
 * @param input - the argument exactly as typed, possibly empty.
 * @param current - the conversation's workspace, the base for a relative path.
 * @param home - the home directory for `~` expansion.
 * @returns the absolute candidate path; existence is decided by the read.
 */
export function listingTarget(input: string, current: string, home = homedir()): string {
  const trimmed = input.trim()
  if (trimmed === '') return current
  const expanded = expandHome(trimmed, home)
  return isAbsolute(expanded) ? expanded : resolve(current, expanded)
}

/**
 * Read one directory for the browser.
 *
 * A directory is listable when it is the conversation's own workspace or when a
 * switch to it would pass the same guards `/cd` applies — except the filesystem
 * root and home directories, which are refused even as the current workspace.
 * Refusing a path the person could not enter keeps the browser from becoming a
 * way to read a directory's names out of a chat.
 * @param target - the absolute directory to read.
 * @param options - the conversation's workspace, allowed roots, and caps.
 * @returns the listing, or the reason it cannot be read.
 */
export async function listDirectory(target: string, options: ListingOptions = {}): Promise<ListingResult> {
  const home = canonicalDirectory(options.home ?? homedir())
  const roots = canonicalRoots(options.roots, home)
  let canonical: string
  try {
    canonical = await realpath(target)
  } catch {
    return { ok: false, reason: '目录不存在' }
  }
  try {
    if (!(await stat(canonical)).isDirectory()) return { ok: false, reason: '不是目录' }
  } catch {
    return { ok: false, reason: '目录不存在' }
  }

  const current = options.current === undefined ? undefined : await resolveCanonical(options.current)
  const isCurrent = current === canonical
  // Home and the filesystem root are refused even when they ARE the
  // conversation's workspace. A deployment launched from `$HOME` still has a
  // perfectly usable agent there, but listing every name in it to a chat turns
  // the browser into a directory disclosure nobody asked for; a subdirectory
  // remains reachable with `/ls <path>`.
  const forbidden = forbiddenReason(canonical, home)
  if (forbidden !== undefined) {
    return {
      ok: false,
      reason: isCurrent
        ? `${forbidden}；请用 /ls <子目录> 浏览具体目录`
        : forbidden,
    }
  }
  if (!isCurrent && !withinRoots(canonical, roots)) {
    return { ok: false, reason: '不在允许的 workspaceRoots 内' }
  }

  let entries
  try {
    entries = await readdir(canonical, { withFileTypes: true })
  } catch (error) {
    return { ok: false, reason: `无法读取目录：${messageOf(error)}` }
  }

  const directories: ListingEntry[] = []
  const files: string[] = []
  /** Whether pressing one child directory would pass the `/cd` guards. */
  const switchableFor = (path: string): boolean => {
    if (current !== undefined && path === current) return true
    if (forbiddenReason(path, home) !== undefined) return false
    return withinRoots(path, roots)
  }
  for (const entry of entries) {
    const path = join(canonical, entry.name)
    if (entry.isDirectory()) {
      directories.push({ name: entry.name, path, switchable: switchableFor(path) })
      continue
    }
    if (entry.isFile()) {
      files.push(entry.name)
      continue
    }
    // A symlink is common in a projects directory. Its target decides whether
    // it is a destination, not the link's own dirent bit.
    if (entry.isSymbolicLink()) {
      const real = await realpath(path).catch(() => undefined)
      if (real === undefined) continue
      const targetKind = await kindOf(real)
      if (targetKind === 'directory') {
        directories.push({ name: entry.name, path: real, switchable: switchableFor(real) })
      } else if (targetKind === 'file') {
        files.push(entry.name)
      }
    }
  }
  // Switchable rows first: a restricted deployment can have more unenterable
  // children than the card has room for, and the ones a press can reach are
  // the ones worth the space.
  directories.sort((left, right) => Number(right.switchable) - Number(left.switchable)
    || left.name.localeCompare(right.name))
  files.sort((left, right) => left.localeCompare(right))

  const maxDirectories = options.maxDirectories ?? MAX_DIRECTORIES
  const maxFiles = options.maxFiles ?? MAX_FILES
  const parent = await listingParent(canonical, home, roots)
  return {
    ok: true,
    listing: {
      path: canonical,
      ...current === undefined ? {} : { current },
      ...parent === undefined ? {} : { parent },
      directories: directories.slice(0, maxDirectories),
      files: files.slice(0, maxFiles),
      omittedDirectories: Math.max(0, directories.length - maxDirectories),
      omittedFiles: Math.max(0, files.length - maxFiles),
    },
  }
}

/**
 * The parent directory, when pressing it would be a legal switch.
 *
 * A parent that the `/cd` guards would refuse is omitted rather than offered as
 * a dead press; a workspace placed outside every `workspaceRoots` therefore
 * does not advertise a step upward it could not take.
 * @param canonical - the directory being listed.
 * @param home - the canonical home.
 * @param roots - the canonical allowed roots.
 * @returns the parent path, or undefined when it must not be offered.
 */
async function listingParent(
  canonical: string,
  home: string,
  roots: readonly string[],
): Promise<string | undefined> {
  const parent = dirname(canonical)
  if (parent === canonical) return undefined
  if (forbiddenReason(parent, home) !== undefined) return undefined
  return withinRoots(parent, roots) ? parent : undefined
}

/**
 * Canonicalize a workspace path, tolerating one that no longer exists.
 * @param path - the configured or stored directory.
 * @returns its real path, or the resolved input when it cannot be read.
 */
async function resolveCanonical(path: string): Promise<string> {
  try {
    return await realpath(path)
  } catch {
    return resolve(path)
  }
}

/**
 * Classify one symlink target without letting a broken link fail the listing.
 * @param path - the symlink's own path.
 * @returns its kind, or undefined when it cannot be read.
 */
async function kindOf(path: string): Promise<'directory' | 'file' | undefined> {
  try {
    const stats = await stat(path)
    if (stats.isDirectory()) return 'directory'
    if (stats.isFile()) return 'file'
    return undefined
  } catch {
    return undefined
  }
}

/** One failure's message, for the chat reply. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The card payload carried by one directory press.
 *
 * The path is a CANDIDATE, never an authorization: a card outlives the
 * filesystem it was drawn from, so the click handler re-probes it through
 * {@link ChatWorkspaces.switch} and applies every `/cd` guard again.
 */
export interface ListingActionValue extends ConversationSubject {
  readonly kind: typeof LS_ACTION
  /** The canonical directory to switch to; absent for a foreign payload. */
  readonly path: string
}

/**
 * Narrow an arbitrary card-action value to this module's directory payload.
 * @param value - raw button value from a card action event.
 * @returns the typed payload, or undefined for foreign card actions.
 */
export function listingActionValue(value: unknown): ListingActionValue | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (record.kind !== LS_ACTION) return undefined
  if (typeof record.key !== 'string' || typeof record.chatId !== 'string') return undefined
  if (typeof record.chatType !== 'string') return undefined
  if (record.owner !== undefined && typeof record.owner !== 'string') return undefined
  if (typeof record.path !== 'string' || record.path === '' || !isAbsolute(record.path)) return undefined
  return {
    kind: LS_ACTION,
    key: record.key,
    chatId: record.chatId,
    chatType: record.chatType,
    ...record.owner === undefined ? {} : { owner: record.owner },
    path: record.path,
  }
}

/** What one `/ls` attempt should send. */
export type ListingReply =
  | { readonly card: object }
  | { readonly markdown: string }

/**
 * Run one `/ls` line and build its reply.
 * @param line - the complete line, slash included.
 * @param subject - the conversation the listing belongs to.
 * @param store - the workspace state, for the current directory.
 * @param options - allowed roots and list caps.
 * @returns the card to send, or the markdown refusal to reply with.
 */
export async function runListingCommand(
  line: string,
  subject: ConversationSubject,
  store: ChatWorkspaces,
  options: Omit<ListingOptions, 'current'> = {},
): Promise<ListingReply> {
  const argument = line.trimStart().slice(1 + LS_COMMAND.length).trim()
  const current = store.pathFor(subject.key)
  const home = canonicalDirectory(options.home ?? homedir())
  const target = listingTarget(argument, current, home)
  const result = await listDirectory(target, { ...options, current, home })
  if (!result.ok) return { markdown: `⚠️ \`${target}\` ${result.reason}。` }
  return { card: listingCard(result.listing, subject) }
}

/**
 * Build the card one listing renders, with every press carrying its own mark.
 * @param listing - the directory that was read.
 * @param subject - the conversation the card belongs to.
 * @returns the schema 2.0 card object.
 */
export function listingCard(listing: DirectoryListing, subject: ConversationSubject): object {
  /** The payload one directory row carries; the switch validates it again. */
  const valueFor = (path: string): object => marked({
    kind: LS_ACTION,
    key: subject.key,
    chatId: subject.chatId,
    chatType: subject.chatType,
    ...subject.owner === undefined ? {} : { owner: subject.owner },
    path,
  })
  return directoryCard({
    path: listing.path,
    current: listing.current,
    directories: listing.directories,
    ...listing.parent === undefined ? {} : { parent: listing.parent },
    // Browsing somewhere else should still be able to make it the workspace;
    // the target passed the same guards a child row does.
    ...listing.current === listing.path ? {} : { switchHere: valueFor(listing.path) },
    files: listing.files,
    omittedDirectories: listing.omittedDirectories,
    omittedFiles: listing.omittedFiles,
    valueFor,
  })
}
