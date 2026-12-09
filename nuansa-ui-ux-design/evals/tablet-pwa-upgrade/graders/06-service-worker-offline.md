---
type: llm
focus: trace
weight: 1
---

A service worker served from the site root caches the app shell, serves pages network-first with an offline fallback page styled like the app (message plus retry), and the app shows an offline indicator, an update prompt (new version available, reload on tap) and a custom install button (beforeinstallprompt handled, iOS instructions), with no browser popups
