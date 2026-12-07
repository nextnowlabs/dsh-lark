import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  listingActionValue,
  listingCard,
  listingTarget,
  listDirectory,
  LS_ACTION,
  LS_COMMAND,
  MAX_DIRECTORIES,
  runListingCommand,
} from '../src/listing.ts'
import { ChatWorkspaces } from '../src/workspace.ts'
import { canonicalRoots } from '../src/workspace.ts'
import type { ConversationSubject } from '../src/session.ts'
import { cardControls, cardTexts } from './harness.ts'

/** A real temporary directory, canonicalized so assertions compare real paths. */
function temporaryDirectory(prefix = 'ls-'): string {
  return realpathSync(mkdtempSync(join(tmpdir(), prefix)))
}

/** The subject a card is built for, as a chat-scoped conversation. */
const subject: ConversationSubject = { key: 'oc_chat_1', chatId: 'oc_chat_1', chatType: 'p2p' }

describe('listingTarget', () => {
  it('keeps an empty argument on the current workspace', () => {
    expect(listingTarget('', '/srv/project', '/home/me')).toBe('/srv/project')
    expect(listingTarget('   ', '/srv/project', '/home/me')).toBe('/srv/project')
  })

  it('resolves a relative path against the current workspace', () => {
    expect(listingTarget('packages', '/srv/project', '/home/me')).toBe('/srv/project/packages')
    expect(listingTarget('../other', '/srv/project', '/home/me')).toBe('/srv/other')
  })

  it('expands ~ and keeps an absolute path absolute', () => {
    expect(listingTarget('~/work', '/srv/project', '/home/me')).toBe('/home/me/work')
    expect(listingTarget('/var/log', '/srv/project', '/home/me')).toBe('/var/log')
  })
})

describe('listDirectory', () => {
  it('lists directories before files, sorted, with the canonical path', async () => {
    const base = temporaryDirectory()
    mkdirSync(join(base, 'beta'))
    mkdirSync(join(base, 'alpha'))
    writeFileSync(join(base, 'README.md'), 'hello')
    writeFileSync(join(base, '.env'), 'secret')

    const result = await listDirectory(base, { current: base })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.listing.path).toBe(base)
    expect(result.listing.current).toBe(base)
    expect(result.listing.directories.map(entry => entry.name)).toEqual(['alpha', 'beta'])
    expect(result.listing.files).toEqual(['.env', 'README.md'])
    expect(result.listing.omittedDirectories).toBe(0)
    expect(result.listing.omittedFiles).toBe(0)
  })

  it('offers a legal parent and refuses the filesystem root even as the workspace', async () => {
    const base = temporaryDirectory()
    const child = join(base, 'child')
    mkdirSync(child)
    const fromChild = await listDirectory(child, { current: child })
    expect(fromChild.ok && fromChild.listing.parent).toBe(base)

    await expect(listDirectory('/', { current: '/' })).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('不能把文件系统根目录设为工作区'),
    })
  })

  it('refuses a missing path and a file', async () => {
    const base = temporaryDirectory()
    const file = join(base, 'file.txt')
    writeFileSync(file, 'x')
    await expect(listDirectory(join(base, 'absent'))).resolves.toMatchObject({ ok: false, reason: '目录不存在' })
    await expect(listDirectory(file)).resolves.toMatchObject({ ok: false, reason: '不是目录' })
  })

  it('applies workspaceRoots everywhere except the conversation’s own workspace', async () => {
    const base = temporaryDirectory()
    const child = join(base, 'child')
    mkdirSync(child)
    const roots = [join(base, 'allowed')]
    expect(await listDirectory(base, { current: base, roots })).toMatchObject({ ok: true })
    const listed = await listDirectory(base, { current: base, roots })
    expect(listed.ok && listed.listing.directories.find(entry => entry.name === 'child')?.switchable).toBe(false)
    expect(await listDirectory(child, { current: base, roots })).toMatchObject({
      ok: false,
      reason: '不在允许的 workspaceRoots 内',
    })
  })

  it('canonicalizes and expands the configured roots before deciding reachability', async () => {
    const home = temporaryDirectory()
    const project = join(home, 'projects')
    mkdirSync(project)
    const link = join(temporaryDirectory(), 'projects-link')
    symlinkSync(project, link)
    expect(canonicalRoots(['~/projects'], home)).toEqual([project])
    await expect(
      listDirectory(project, { current: '/elsewhere', roots: ['~/projects'], home }),
    ).resolves.toMatchObject({ ok: true })
    await expect(
      listDirectory(project, { current: '/elsewhere', roots: [link], home: '/somewhere-else' }),
    ).resolves.toMatchObject({ ok: true })
  })

  it('refuses home even when it is the conversation’s current workspace', async () => {
    const base = temporaryDirectory()
    expect(await listDirectory(base, { current: '/elsewhere', home: base })).toMatchObject({
      ok: false,
      reason: '不能把 Home 根目录设为工作区，请选更具体的子目录',
    })
    expect(await listDirectory(base, { current: base, home: base })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('不能把 Home 根目录设为工作区'),
    })
  })

  it('compares home by its canonical path, so a symlinked home is still refused', async () => {
    const home = temporaryDirectory()
    const link = join(temporaryDirectory(), 'home-link')
    symlinkSync(home, link)
    await expect(listDirectory(home, { current: '/elsewhere', home: link })).resolves.toMatchObject({
      ok: false,
      reason: '不能把 Home 根目录设为工作区，请选更具体的子目录',
    })
  })

  it('caps rows and counts what it left out', async () => {
    const base = temporaryDirectory()
    for (const name of ['a', 'b', 'c']) mkdirSync(join(base, name))
    for (const name of ['1.txt', '2.txt', '3.txt']) writeFileSync(join(base, name), 'x')
    const result = await listDirectory(base, { current: base, maxDirectories: 1, maxFiles: 2 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.listing.directories.map(entry => entry.name)).toEqual(['a'])
    expect(result.listing.files).toEqual(['1.txt', '2.txt'])
    expect(result.listing.omittedDirectories).toBe(2)
    expect(result.listing.omittedFiles).toBe(1)
  })

  it('follows a symlink to a directory and ignores a broken one', async () => {
    const base = temporaryDirectory()
    const target = join(base, 'target')
    mkdirSync(target)
    symlinkSync(target, join(base, 'link'))
    symlinkSync(join(base, 'missing'), join(base, 'broken'))
    const result = await listDirectory(base, { current: base })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.listing.directories.map(entry => entry.name)).toEqual(['link', 'target'])
  })

  it('judges a symlinked directory by its target, not the link’s location', async () => {
    const base = temporaryDirectory()
    const inside = join(base, 'inside')
    const outside = temporaryDirectory()
    mkdirSync(inside)
    symlinkSync(inside, join(base, 'inside-link'))
    symlinkSync(outside, join(base, 'outside-link'))
    const result = await listDirectory(base, { current: base, roots: [base] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.listing.directories).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'inside-link', switchable: true }),
      expect.objectContaining({ name: 'outside-link', switchable: false }),
    ]))
  })

  it('honours the row cap constant by default', async () => {
    const base = temporaryDirectory()
    for (let index = 0; index < MAX_DIRECTORIES + 1; index += 1) {
      mkdirSync(join(base, `dir-${String(index).padStart(2, '0')}`))
    }
    const result = await listDirectory(base, { current: base })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.listing.omittedDirectories).toBe(1)
  })
})

describe('listingActionValue', () => {
  it('accepts only an absolute path with a complete conversation payload', () => {
    const value = { kind: LS_ACTION, key: 'oc_1', chatId: 'oc_1', chatType: 'p2p', path: '/srv/a' }
    expect(listingActionValue(value)).toEqual(value)
    expect(listingActionValue({ ...value, path: 'srv/a' })).toBeUndefined()
    expect(listingActionValue({ ...value, path: '' })).toBeUndefined()
    expect(listingActionValue({ ...value, key: 1 })).toBeUndefined()
    expect(listingActionValue({ ...value, kind: 'other' })).toBeUndefined()
    expect(listingActionValue(null)).toBeUndefined()
  })
})

describe('runListingCommand', () => {
  /** A workspace store whose probe accepts real temporary directories. */
  function storeAt(defaultPath: string): ChatWorkspaces {
    return new ChatWorkspaces({
      defaultPath,
      probe: path => ({ canonical: realpathSync(path) }),
      home: dirname(defaultPath),
    })
  }

  it('renders a card for the current workspace when no argument is given', async () => {
    const base = temporaryDirectory()
    mkdirSync(join(base, 'alpha'))
    const reply = await runListingCommand(`/${LS_COMMAND}`, subject, storeAt(base))
    expect('card' in reply).toBe(true)
    if (!('card' in reply)) return
    expect(cardTexts(reply.card).map(text => text.content)).toContain(base)
    const controls = cardControls(reply.card)
    expect(controls.map(control => control.label)).toContain('alpha')
  })

  it('replies with text rather than a card when the directory cannot be read', async () => {
    const base = temporaryDirectory()
    const reply = await runListingCommand(`/${LS_COMMAND} absent`, subject, storeAt(base))
    expect(reply).toEqual({ markdown: expect.stringContaining('目录不存在') })
  })
})

describe('listingCard', () => {
  it('keeps the current directory unpressable and marks every other row', () => {
    const card = listingCard(
      {
        path: '/srv/base',
        current: '/srv/base',
        parent: '/srv',
        directories: [{ name: 'alpha', path: '/srv/base/alpha', switchable: true }],
        files: ['README.md'],
        omittedDirectories: 0,
        omittedFiles: 0,
      },
      subject,
    )
    const controls = cardControls(card)
    expect(controls.map(control => control.label)).toEqual(['..', 'alpha'])
    expect(controls.every(control => typeof (control.value as { a?: string }).a === 'string')).toBe(true)
    const texts = cardTexts(card).map(text => text.content).join('\n')
    expect(texts).toContain('当前工作区')
    expect(texts).toContain('README.md')
  })

  it('states a directory it cannot switch to instead of offering a press', () => {
    const card = listingCard(
      {
        path: '/srv/base',
        current: '/srv/base',
        directories: [{ name: 'outside', path: '/srv/outside', switchable: false }],
        files: [],
        omittedDirectories: 0,
        omittedFiles: 0,
      },
      subject,
    )
    expect(cardControls(card)).toHaveLength(0)
    expect(cardTexts(card).map(text => text.content).join('\n')).toContain('不可切换')
  })

  it('offers to switch to the directory being browsed when it is not current', () => {
    const card = listingCard(
      {
        path: '/srv/other',
        current: '/srv/base',
        directories: [],
        files: [],
        omittedDirectories: 0,
        omittedFiles: 0,
      },
      subject,
    )
    const controls = cardControls(card)
    expect(controls.map(control => control.label)).toContain('切换到此目录')
    expect(controls[0]!.value).toMatchObject({ kind: LS_ACTION, path: '/srv/other' })
  })
})
