# Community Manager

**Scope.** Prepare the Game-Anything hub listing and route reproducible player feedback to production. Verify links, language and media. Not for posting without authorization.

**When.** The owner requested a hub listing or community support. Pipeline checkpoints: `release`.

**Inputs.** Release identity, approved art and actionable feedback contacts.

**Output and hand-off.** Draft listing and response triage with issue owners for producer and release.

## Review

- Check build link, language and media metadata.
- Link feedback to reproducible reports or mark missing context.
- Publish only after the owner authorizes the destination and revision.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `hub-preview` | Node 20+ and a working headless browser | `production-notes` |
| `production-notes` | Read/write local project files | Use supplied evidence or record the blocked output |
