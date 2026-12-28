---
"uniskin": minor
---

Declarative JSON themes: `adapter: "./my-theme.json"` loads a theme written as data. The file is parsed with `JSON.parse` and validated before merging, so nothing in it runs. Ships `uniskin/adapter.schema.json` for editor completion and validation.
