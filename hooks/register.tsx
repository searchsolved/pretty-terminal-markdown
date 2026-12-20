import type { Register } from 'claude-code'

import { parseBlocks, spansWidth, longestWord, width, wrapSpans } from './md'
import type { Align, Block, Span } from './md'

// Colours: Catppuccin Mocha for dark themes, Catppuccin Latte for light ones.
type Palette = { [k in 'bold' | 'heading' | 'headingMajor' | 'tableHead' | 'ruleStrong' | 'rule' | 'number' | 'bullet' | 'code' | 'link' | 'quote' | 'gutter']: string }
const DARK: Palette = {
  bold: '#f38ba8', // bold and italic text
  heading: '#f9e2af', // level 3 and below
  headingMajor: '#fab387', // levels 1 and 2
  tableHead: '#f9e2af',
  ruleStrong: '#3c3f43',
  rule: '#3c3f43',
  number: '#a7abed',
  bullet: '#94e2d5',
  code: '#89dceb',
  link: '#89b4fa',
  quote: '#9399b2',
  gutter: '#797a7d',
}
const LIGHT: Palette = {
  bold: '#d20f39',
  heading: '#df8e1d',
  headingMajor: '#fe640b',
  tableHead: '#8839ef',
  ruleStrong: '#bcc0cc',
  rule: '#ccd0da',
  number: '#7287fd',
  bullet: '#179299',
  code: '#04a5e5',
  link: '#1e66f5',
  quote: '#7c7f93',
  gutter: '#8c8fa1',
}
let C: Palette = DARK
let isLight = false

// Follows the /config theme setting; anything with "light" in it gets the light palette.
async function pickPalette($: { config: { list: () => Promise<{ key: string; value?: unknown }[]> } }) {
  try {
    const row = (await $.config.list()).find(r => r.key === 'theme')
    isLight = typeof row?.value === 'string' && row.value.includes('light')
  } catch {
    isLight = false
  }
  C = isLight ? LIGHT : DARK
}

const GUTTER = 2 // the columns the reply bullet takes
const COL_GAP = 2 // between table columns
const CELL_PAD = 1 // either side of a cell's words

// The grey of Claude Code's prompt band, sampled from a screenshot. If the
// padding rows show as a slightly different grey, change this to match.
const PROMPT_BAND = '#323232'

export const register: Register = on => {
  // Pad your prompt's grey band with a blank row above and below, as Codex does.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.origin.kind !== 'composer') return next(e)
    await pickPalette($)
    // The padding colour matches the dark theme's band only.
    if (isLight) return next(e)
    const row = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const pad = (
      <Box backgroundColor={PROMPT_BAND} width="100%">
        <Text> </Text>
      </Box>
    )
    return (
      <Box flexDirection="column">
        {pad}
        {row}
        {pad}
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.isSummary) return next(e)
    await pickPalette($)

    try {
      const { Box, Text, Markdown } = $.ui.resolve(e)
      const columns = Math.max(40, (e.viewport?.columns ?? 100) - GUTTER - 1)
      const blocks = parseBlocks(e.props.text)
      if (!blocks.length) return next(e)

      const spanText = (sp: Span) => (
        <Text
          bold={sp.bold}
          italic={sp.italic}
          strikethrough={sp.strike}
          underline={sp.link && !sp.code ? true : undefined}
          color={sp.code ? C.code : sp.link ? C.link : sp.bold || sp.italic ? C.bold : undefined}
        >
          {sp.text}
        </Text>
      )
      const inline = (spans: Span[]) => spans.map(spanText)

      const drawTable = (b: Extract<Block, { kind: 'table' }>) => {
        const n = b.header.length
        const all = [b.header, ...b.rows]
        const widths = Array.from({ length: n }, (_, k) => Math.max(1, ...all.map(r => spansWidth(r[k]))))
        const floor = Array.from({ length: n }, (_, k) => Math.min(widths[k], Math.max(6, Math.min(16, ...all.map(r => longestWord(r[k]))))))
        const total = () => widths.reduce((s, w) => s + w + CELL_PAD * 2, 0) + COL_GAP * (n - 1)
        // Shrink the widest column a cell at a time until the table fits.
        while (total() > columns) {
          let widest = -1
          for (let k = 0; k < n; k++) if (widths[k] > floor[k] && (widest < 0 || widths[k] > widths[widest])) widest = k
          if (widest < 0) break
          widths[widest]--
        }

        const pad = (spans: Span[], w: number, align: Align): Span[] => {
          const gap = Math.max(0, w - spansWidth(spans))
          const left = align === 'right' ? gap : align === 'center' ? Math.floor(gap / 2) : 0
          return [{ text: ' '.repeat(CELL_PAD + left) }, ...spans, { text: ' '.repeat(gap - left + CELL_PAD) }]
        }
        const rule = (color: string, heavy = false) => (
          <Text color={color} wrap="truncate-end">
            {widths.map(w => (color === C.ruleStrong && heavy ? '━' : '─').repeat(w + CELL_PAD * 2)).join(' '.repeat(COL_GAP))}
          </Text>
        )
        const row = (cells: Span[][], isHeader: boolean) => {
          const wrapped = cells.map((c, k) =>
            wrapSpans(isHeader ? c.map(sp => ({ ...sp, bold: true })) : c, widths[k]),
          )
          const height = Math.max(...wrapped.map(l => l.length))
          const lines = []
          for (let y = 0; y < height; y++) {
            const parts: Span[] = []
            wrapped.forEach((cellLines, k) => {
              if (k) parts.push({ text: ' '.repeat(COL_GAP) })
              parts.push(...pad(cellLines[y] ?? [], widths[k], b.align[k]))
            })
            lines.push(
              <Text wrap="truncate-end">
                {parts.map(sp =>
                  isHeader && sp.text.trim() ? (
                    <Text bold color={C.tableHead}>
                      {sp.text}
                    </Text>
                  ) : (
                    spanText(sp)
                  ),
                )}
              </Text>,
            )
          }
          return lines
        }

        return (
          <Box flexDirection="column">
            {row(b.header, true)}
            {rule(C.ruleStrong, true)}
            {b.rows.flatMap(r => [...row(r, false), rule(C.rule)])}
          </Box>
        )
      }

      const drawBlock = (b: Block) => {
        switch (b.kind) {
          case 'heading': {
            const color = b.level <= 2 ? C.headingMajor : C.heading
            return (
              <Text bold italic={b.level >= 3} underline={b.level === 1} color={color}>
                {'#'.repeat(b.level) + ' '}
                {b.spans.map(sp => (
                  <Text italic={sp.italic || b.level >= 3} color={sp.code ? C.code : color}>
                    {sp.text}
                  </Text>
                ))}
              </Text>
            )
          }
          case 'para':
            return <Text>{inline(b.spans)}</Text>
          case 'quote':
            return (
              <Box flexDirection="row">
                <Box width={2} flexShrink={0}>
                  <Text color={C.quote}>│</Text>
                </Box>
                <Text italic color={C.quote}>
                  {inline(b.spans)}
                </Text>
              </Box>
            )
          case 'rule':
            return <Text color={C.rule}>{'─'.repeat(Math.min(columns, 80))}</Text>
          case 'list': {
            const markerWidth = Math.max(...b.items.map(it => (it.ordered ? width(it.marker) + 1 : 2)))
            return (
              <Box flexDirection="column">
                {b.items.map(it => (
                  <Box flexDirection="row" paddingLeft={it.depth * 2}>
                    <Box width={it.ordered ? markerWidth : 2} flexShrink={0}>
                      <Text color={it.ordered ? C.number : C.bullet}>
                        {it.ordered ? it.marker.replace(')', '.') : it.depth % 2 ? '◦' : '•'}
                      </Text>
                    </Box>
                    <Box flexGrow={1} flexShrink={1}>
                      <Text>{inline(it.spans)}</Text>
                    </Box>
                  </Box>
                ))}
              </Box>
            )
          }
          case 'table':
            return drawTable(b)
          case 'raw':
            return <Markdown text={b.text} />
        }
      }

      return (
        <Box flexDirection="row" marginTop={1}>
          <Box width={GUTTER} flexShrink={0}>
            <Text color={C.gutter}>{e.props.isFirstOfReply ? '•' : ' '}</Text>
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} rowGap={1}>
            {blocks.map(drawBlock)}
          </Box>
        </Box>
      )
    } catch {
      return next(e)
    }
  })
}
