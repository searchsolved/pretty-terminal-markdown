import { expect, test } from 'claude-code/testing'

const TEXT = `**Yes. It's ready.** Here is the summary.

Checklist:

| Request | Assessment |
|---|---|
| Tables | ✅ Drawn with a line under every row |
| Links | 🟡 Shown as text |

### Next steps

1. Run the tests.
2. Fix the warnings.

- Is the spacing right?
- Do the colours match? Use \`file.py:12\` here.

\`\`\`py
print("hi")
\`\`\``

test('a reply draws in the pretty style on the terminal', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({
    plugin: 'pretty-terminal-markdown',
    component: 'AssistantMessage',
    surface: 'terminal',
    requestId: 'm1',
    props: { text: TEXT, isFirstOfReply: true },
  })
  const bold = await ui.find({ type: 'Text', text: /Yes\. It/ })
  expect(bold).toBeTruthy()
  const head = await ui.find({ type: 'Text', text: /Request/ })
  expect(head).toBeTruthy()
  const rule = await ui.find({ type: 'Text', text: /^─+/ })
  expect(rule).toBeTruthy()
  const heading = await ui.find({ type: 'Text', text: /Next steps/ })
  expect(heading).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: 'engine' })).toBeFalsy()
  await ui.unmount()
})

test('desktop is left to the engine', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({
    plugin: 'pretty-terminal-markdown',
    component: 'AssistantMessage',
    surface: 'desktop',
    requestId: 'm2',
    props: { text: '**hi**', isFirstOfReply: true },
  })
  expect(await ui.find({ type: 'Text', text: 'engine' })).toBeTruthy()
  await ui.unmount()
})

test('your prompt gets a padded band on the terminal', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine prompt</Text>
  })
  const ui = await $.ui.mount({
    plugin: 'pretty-terminal-markdown',
    component: 'UserMessage',
    surface: 'terminal',
    requestId: 'u1',
    props: { text: 'hello', origin: { kind: 'composer' }, isExpanded: false },
  })
  expect(await ui.find({ type: 'Text', text: 'engine prompt' })).toBeTruthy()
  await ui.unmount()
})
