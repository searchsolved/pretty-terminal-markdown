**Yes, the release is ready to ship.** Two checks are still worth a look before it goes out.

## Release checklist

| Check | Status |
|---|---|
| Unit tests | ✅ 142 passing |
| Docs updated | ✅ README and changelog |
| Performance budget | 🟡 Within limits, one page close to the edge |
| Accessibility review | ❌ Not started |

### What I'd do next

1. Run the accessibility review on the two new screens.
2. Re-measure the slow page after caching is on.
3. Tag the release and publish the notes.

### Things to watch

- Error rates in the first hour after release
- Support tickets that mention the new *settings* page
  - especially ones about saved preferences
- Run `npm run smoke` once the deploy finishes

> Rollbacks take about five minutes, so a bad release is cheap to undo.

```bash
git tag v2.4.0 && git push --tags
```

**One thing to decide:** ship on Friday, or wait until Monday when the full team is around.
