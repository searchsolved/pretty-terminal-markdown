# pretty-terminal-markdown

A Claude Code mod that restyles Claude's replies in the terminal, inspired by the way Codex draws its output, using the Catppuccin colours: Mocha on dark themes, Latte on light themes (it follows your `/theme` setting).

| Without the mod | With the mod |
|---|---|
| ![Claude Code default](docs/before-dark.png) | ![With pretty-terminal-markdown](docs/after-dark.png) |

- **Bold** and *italic* text in pink, so the lead sentence of a reply stands out
- Headings with their `#` markers, peach for levels 1 and 2, yellow italic below that
- Tables with a bold header row, a line under every row and no vertical borders, sized to fit the window
- Numbered lists with coloured numbers, bullet lists with coloured bullets
- Inline `code` in cyan
- A padded grey band around your own prompt

Known limitation: links show as underlined text (with the web address in brackets) and are not clickable.

Code blocks keep Claude Code's own rendering. Only the terminal is changed; the desktop and mobile apps are left alone. If a reply can't be drawn, it falls back to Claude Code's normal display. The stored message, `/copy` and ctrl+o keep the original markdown.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install pretty-terminal-markdown --marketplace searchsolved/pretty-terminal-markdown
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install pretty-terminal-markdown --marketplace searchsolved/pretty-terminal-markdown
```

Needs a Claude Code build with plugin hooks (`ui.render`). Built and tested on 2.1.353.

## Changing the colours

The colours are the `DARK` and `LIGHT` blocks at the top of `hooks/register.tsx`. `PROMPT_BAND` there is the grey of the prompt band on dark themes; if you see a seam above or below your prompt, set it to your theme's band colour. On light themes the band is left unpadded.

## Tip

The mod only colours what's in a reply. Replies that open with a bold sentence and use tables and lists for comparable items get the most out of it. You can ask for that in your `CLAUDE.md`.

## Turning it off

```
claude plugin disable pretty-terminal-markdown
```

## Licence

MIT
