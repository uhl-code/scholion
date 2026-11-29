# ADR-0008: AI interoperability without paid integration

- **Status:** Accepted
- **Date:** 2026-11-25
- **Related:** [../tech/ai-interop.md](../tech/ai-interop.md), AI-*

## Context

Users want to use the AI of their choice (ChatGPT, Claude, Gemini, local models) on their work, including free tiers, without paying for an integration and without the app operating AI services. Research suggests AI should support critical thinking rather than replace the author's writing.

## Decision

- No built-in AI calls by default.
- Four channels: (A) context packs copied to any chat + answers pasted back as reviewed change sets; (B) project folders with an AGENTS.md for file-capable agents; (C) a local MCP server (stdio) with propose-by-default; (D, P2) optional user-configured providers through one interface.
- One change protocol (`scholion-changes` JSON and the `scholion-markdown` round trip) and one review flow for all channels; provenance recorded per sentence.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Built-in AI with project-paid API | Seamless | Costs, privacy, contradicts ADR-0001 |
| BYOK only | Direct | Excludes free-tier users; keys in browsers are risky |
| Remote MCP server hosted by the project | Works with ChatGPT connectors | Needs servers; ChatGPT connectors require paid plans anyway |

## Consequences

- The parser must be robust to imperfect model output; recorded answers from several AIs form the test corpus.
- ChatGPT users use channel A; MCP users get a smoother path.
