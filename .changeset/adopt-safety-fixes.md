---
"@uniskin/adopt": patch
---

`rewrite` now skips a component whose modifier classes would clash, `scan`
counts components used in the file that defines them, and `:root` variables
inside a dark-mode media query are read as dark.
