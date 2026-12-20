// Small markdown reader for assistant replies: block structure plus inline spans.
// Anything it does not understand (code fences, HTML) is kept as raw markdown
// and handed back to Claude Code's own renderer.

export type Span = {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  strike?: boolean
  link?: boolean
}

export type Block =
  | { kind: 'heading'; level: number; spans: Span[] }
  | { kind: 'para'; spans: Span[] }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'table'; header: Span[][]; rows: Span[][][]; align: Align[] }
  | { kind: 'quote'; spans: Span[] }
  | { kind: 'rule' }
  | { kind: 'raw'; text: string }

export type Align = 'left' | 'right' | 'center'
export type ListItem = { depth: number; marker: string; ordered: boolean; spans: Span[] }

const FENCE = /^\s{0,3}(```+|~~~+)/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/
const QUOTE = /^\s{0,3}>\s?(.*)$/

function isTableStart(lines: string[], i: number): boolean {
  return (
    i + 1 < lines.length &&
    lines[i].includes('|') &&
    TABLE_SEP.test(lines[i + 1]) &&
    lines[i + 1].includes('-')
  )
}

function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '\\' && s[i + 1] === '|') {
      cur += '|'
      i++
    } else if (c === '`') {
      inCode = !inCode
      cur += c
    } else if (c === '|' && !inCode) {
      cells.push(cur.trim())
      cur = ''
    } else {
      cur += c
    }
  }
  cells.push(cur.trim())
  return cells
}

function startsBlock(lines: string[], i: number): boolean {
  const l = lines[i]
  return (
    FENCE.test(l) ||
    HEADING.test(l) ||
    RULE.test(l) ||
    LIST.test(l) ||
    QUOTE.test(l) ||
    isTableStart(lines, i)
  )
}

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const mark = fence[1]
      const buf = [line]
      i++
      while (i < lines.length) {
        buf.push(lines[i])
        if (lines[i].trim().startsWith(mark[0].repeat(mark.length)) && lines[i].trim().replace(/[`~]/g, '') === '') {
          i++
          break
        }
        i++
      }
      out.push({ kind: 'raw', text: buf.join('\n') })
      continue
    }

    const h = HEADING.exec(line)
    if (h) {
      out.push({ kind: 'heading', level: h[1].length, spans: parseInline(h[2]) })
      i++
      continue
    }

    if (RULE.test(line)) {
      out.push({ kind: 'rule' })
      i++
      continue
    }

    if (isTableStart(lines, i)) {
      const header = splitRow(lines[i])
      const align: Align[] = splitRow(lines[i + 1]).map(c =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left',
      )
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]))
        i++
      }
      const n = header.length
      const fit = (r: string[]) => Array.from({ length: n }, (_, k) => r[k] ?? '')
      out.push({
        kind: 'table',
        header: header.map(c => parseInline(c)),
        rows: rows.map(r => fit(r).map(c => parseInline(c))),
        align: Array.from({ length: n }, (_, k) => align[k] ?? 'left'),
      })
      continue
    }

    if (QUOTE.test(line)) {
      const buf: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) {
        buf.push((QUOTE.exec(lines[i]) as RegExpExecArray)[1])
        i++
      }
      out.push({ kind: 'quote', spans: joinLines(buf) })
      continue
    }

    if (LIST.test(line)) {
      const items: ListItem[] = []
      const indents: number[] = []
      while (i < lines.length) {
        const l = lines[i]
        const m = LIST.exec(l)
        if (m) {
          const indent = m[1].replace(/\t/g, '    ').length
          while (indents.length && indent < indents[indents.length - 1]) indents.pop()
          if (!indents.length || indent > indents[indents.length - 1]) indents.push(indent)
          const ordered = /\d/.test(m[2])
          items.push({ depth: indents.length - 1, marker: m[2], ordered, spans: parseInline(m[3]) })
          i++
          continue
        }
        if (l.trim() === '') {
          // A blank line ends the list unless another item follows it.
          let j = i
          while (j < lines.length && lines[j].trim() === '') j++
          if (j < lines.length && LIST.test(lines[j])) {
            i = j
            continue
          }
          break
        }
        if (/^\s+\S/.test(l) && items.length && !startsBlock(lines, i)) {
          const last = items[items.length - 1]
          last.spans = [...last.spans, { text: '\n' }, ...parseInline(l.trim())]
          i++
          continue
        }
        break
      }
      out.push({ kind: 'list', items })
      continue
    }

    const buf: string[] = []
    while (i < lines.length && lines[i].trim() !== '' && (buf.length === 0 || !startsBlock(lines, i))) {
      buf.push(lines[i].replace(/\s+$/, ''))
      i++
    }
    out.push({ kind: 'para', spans: joinLines(buf) })
  }
  return out
}

function joinLines(lines: string[]): Span[] {
  const out: Span[] = []
  lines.forEach((l, k) => {
    if (k) out.push({ text: '\n' })
    out.push(...parseInline(l.trim()))
  })
  return out
}

type Style = Omit<Span, 'text'>

function isWord(c: string | undefined): boolean {
  return !!c && /[\p{L}\p{N}]/u.test(c)
}

export function parseInline(src: string, style: Style = {}): Span[] {
  const out: Span[] = []
  let buf = ''
  const flush = () => {
    if (buf) out.push({ ...style, text: buf })
    buf = ''
  }
  let i = 0
  while (i < src.length) {
    const c = src[i]

    if (c === '\\' && i + 1 < src.length && /[\\`*_{}\[\]()#+\-.!|~>]/.test(src[i + 1])) {
      buf += src[i + 1]
      i += 2
      continue
    }

    if (c === '`') {
      let ticks = 1
      while (src[i + ticks] === '`') ticks++
      const fence = '`'.repeat(ticks)
      const end = src.indexOf(fence, i + ticks)
      if (end !== -1) {
        flush()
        let inner = src.slice(i + ticks, end)
        if (inner.startsWith(' ') && inner.endsWith(' ') && inner.trim()) inner = inner.slice(1, -1)
        out.push({ ...style, code: true, text: inner })
        i = end + ticks
        continue
      }
    }

    if (c === '[') {
      const close = findClose(src, i)
      if (close !== -1 && src[close + 1] === '(') {
        const urlEnd = src.indexOf(')', close + 2)
        if (urlEnd !== -1) {
          flush()
          const label = src.slice(i + 1, close)
          const href = src.slice(close + 2, urlEnd).trim().split(/\s+/)[0]
          out.push(...parseInline(label, { ...style, link: true }))
          if (/^https?:/.test(href) && href !== label) out.push({ text: ` (${href})`, link: true, italic: true })
          i = urlEnd + 1
          continue
        }
      }
    }

    if (c === '*' || c === '_' || c === '~') {
      const dbl = src[i + 1] === c
      if (c === '~' && !dbl) {
        buf += c
        i++
        continue
      }
      const mark = dbl ? c + c : c
      const prev = src[i - 1]
      const next = src[i + mark.length]
      const opens = next !== undefined && !/\s/.test(next) && !(c === '_' && isWord(prev))
      if (opens) {
        const end = findCloser(src, i + mark.length, mark)
        if (end !== -1) {
          flush()
          const inner = src.slice(i + mark.length, end)
          const nested: Style =
            c === '~' ? { ...style, strike: true } : dbl ? { ...style, bold: true } : { ...style, italic: true }
          out.push(...parseInline(inner, nested))
          i = end + mark.length
          continue
        }
      }
    }

    buf += c
    i++
  }
  flush()
  return out
}

function findClose(src: string, open: number): number {
  let depth = 0
  for (let k = open; k < src.length; k++) {
    if (src[k] === '\\') {
      k++
      continue
    }
    if (src[k] === '[') depth++
    else if (src[k] === ']') {
      depth--
      if (depth === 0) return k
    }
  }
  return -1
}

function findCloser(src: string, from: number, mark: string): number {
  const c = mark[0]
  for (let k = from; k < src.length; k++) {
    if (src[k] === '\\') {
      k++
      continue
    }
    if (src[k] === '`') {
      const end = src.indexOf('`', k + 1)
      if (end !== -1) k = end
      continue
    }
    if (src.startsWith(mark, k) && !/\s/.test(src[k - 1] ?? ' ')) {
      // A single mark must not be half of a double one.
      if (mark.length === 1 && (src[k + 1] === c || src[k - 1] === c)) continue
      if (c === '_' && isWord(src[k + mark.length])) continue
      if (k === from) continue
      return k
    }
  }
  return -1
}

// ---- display width ----

const WIDE: [number, number][] = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec], [0x23f0, 0x23f0],
  [0x23f3, 0x23f3], [0x25fd, 0x25fe], [0x2614, 0x2615], [0x2648, 0x2653], [0x267f, 0x267f],
  [0x2693, 0x2693], [0x26a1, 0x26a1], [0x26aa, 0x26ab], [0x26bd, 0x26be], [0x26c4, 0x26c5],
  [0x26ce, 0x26ce], [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5],
  [0x26fa, 0x26fa], [0x26fd, 0x26fd], [0x2705, 0x2705], [0x270a, 0x270b], [0x2728, 0x2728],
  [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755], [0x2757, 0x2757], [0x2795, 0x2797],
  [0x27b0, 0x27b0], [0x27bf, 0x27bf], [0x2b1b, 0x2b1c], [0x2b50, 0x2b50], [0x2b55, 0x2b55],
  [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf],
  [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6],
  [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf], [0x1f18e, 0x1f18e], [0x1f191, 0x1f19a],
  [0x1f200, 0x1f251], [0x1f300, 0x1f64f], [0x1f680, 0x1f6ff], [0x1f7e0, 0x1f7eb],
  [0x1f90c, 0x1f9ff], [0x1fa70, 0x1faff], [0x20000, 0x3fffd],
]

function cpWidth(cp: number): number {
  if (cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x1f3fb && cp <= 0x1f3ff)) return 0
  for (const [a, b] of WIDE) if (cp >= a && cp <= b) return 2
  return 1
}

export function width(s: string): number {
  let w = 0
  const cps = Array.from(s)
  for (let k = 0; k < cps.length; k++) {
    const cp = cps[k].codePointAt(0) as number
    let cw = cpWidth(cp)
    // A text-style symbol followed by the emoji selector draws two cells wide.
    if (cw === 1 && cps[k + 1] === '\ufe0f') cw = 2
    // A ZWJ sequence draws as one glyph: skip what the joiner glues on.
    if (cps[k + 1] === '\u200d') {
      w += cw
      k += 2
      continue
    }
    w += cw
  }
  return w
}

// ---- wrapping spans into lines of a fixed width ----

export function wrapSpans(spans: Span[], max: number): Span[][] {
  const lines: Span[][] = [[]]
  let used = 0
  const push = (sp: Span) => {
    const line = lines[lines.length - 1]
    const last = line[line.length - 1]
    if (last && sameStyle(last, sp)) last.text += sp.text
    else line.push({ ...sp })
    used += width(sp.text)
  }
  const newline = () => {
    const line = lines[lines.length - 1]
    const last = line[line.length - 1]
    if (last) last.text = last.text.replace(/\s+$/, '')
    lines.push([])
    used = 0
  }
  for (const sp of spans) {
    if (sp.text === '\n') {
      newline()
      continue
    }
    for (const tok of sp.text.split(/(\s+)/)) {
      if (!tok) continue
      const w = width(tok)
      if (/^\s+$/.test(tok)) {
        if (used === 0) continue
        if (used + w <= max) push({ ...sp, text: ' ' })
        continue
      }
      if (used + w <= max) {
        push({ ...sp, text: tok })
        continue
      }
      if (used > 0) newline()
      if (w <= max) {
        push({ ...sp, text: tok })
        continue
      }
      // A word longer than the line: break it by characters.
      let piece = ''
      for (const ch of Array.from(tok)) {
        if (width(piece + ch) > max) {
          push({ ...sp, text: piece })
          newline()
          piece = ''
        }
        piece += ch
      }
      if (piece) push({ ...sp, text: piece })
    }
  }
  const last = lines[lines.length - 1]
  if (last.length && last[last.length - 1]) last[last.length - 1].text = last[last.length - 1].text.replace(/\s+$/, '')
  return lines
}

function sameStyle(a: Span, b: Span): boolean {
  return !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.code === !!b.code && !!a.strike === !!b.strike && !!a.link === !!b.link
}

export function spansWidth(spans: Span[]): number {
  let best = 0
  let cur = 0
  for (const sp of spans) {
    if (sp.text === '\n') {
      best = Math.max(best, cur)
      cur = 0
    } else cur += width(sp.text)
  }
  return Math.max(best, cur)
}

export function longestWord(spans: Span[]): number {
  let best = 0
  for (const sp of spans) for (const w of sp.text.split(/\s+/)) best = Math.max(best, width(w))
  return best
}
