# react-window-prop-oom

Reproduction for a `react-dom` **19.2.x development build** issue: the DEV
Performance Tracks serializer (`addValueToProperties` /
`addObjectToProperties` in `react-dom-client.development.js`) has no guard
for browser host objects. When a `Window` object (e.g. the return value of
`window.open()`) is passed through component **props** and an effect error
is caught by an error boundary, the serializer recurses into the `Window`,
follows its self-references (`window.window.window…`) and even crosses
`opener` back into the parent window — serializing the parent app's entire
global state. If the parent holds a large enumerable object (e.g. an
Emscripten WASM module's `HEAP8` view — a `for...in` over a TypedArray
enumerates every index), the renderer dies with **"Aw, Snap! Out of
Memory"**.

Not present in react-dom 19.1.x (the serializer was added in 19.2).
Production builds are unaffected (DEV-only code path).

## Run

```bash
npm install
npm run dev
```

Open in Chrome, **allow popups**, then use the buttons.

## Buttons and expected results

react / react-dom pinned to 19.2.8, Vite 7, `<StrictMode>` on.

| Button | HEAP8 checkbox | Result |
|---|---|---|
| A (Window prop + effect error) | ✅ checked | **Tab dies ("Out of Memory")** |
| A (Window prop + effect error) | ⬜ unchecked | Survives; measure panel shows ~10,000 entries × number of commits |
| B (Window prop only, no error) | any | Survives (no serialization trigger — only a small diff-path walk) |
| C (Window in a ref only) | any | Survives (never serialized) |

The checkbox plants `window.HEAP8 = new Int8Array(128 * 1024 * 1024)` on
the parent window before opening the popup, mimicking what an Emscripten
module (e.g. a security keypad library) leaves on the global object.

Measurements are read from:

```js
performance.getEntriesByType('measure')
  .filter(m => m.detail?.devtools?.properties?.length)
  .map(m => `${m.name}: ${m.detail.devtools.properties.length} entries`);
```

## Why the crash path is deterministic

- The serializer walks the popup `Window`'s own properties in order and
  reaches `opener` — the parent window — then enumerates the parent's
  globals.
- All popups start as `about:blank` (same-origin), which exposes the full
  walkable global surface. After a cross-origin navigation commits, the
  cross-origin-exposed properties are `enumerable: false`, so the walk
  visits zero keys — in real apps the crash races the popup's navigation.
- `for...in` over a 128 MB `Int8Array` visits ~134 million index keys in a
  single property visit, so the depth limit does not help.

## Workaround

Keep host objects (`Window` / `Document` / DOM nodes) out of React
props/state — store `window.open()` results in a ref and pass a getter, or
pin react-dom to 19.1.x.
