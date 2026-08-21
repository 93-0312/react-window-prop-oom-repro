import { StrictMode, Component, useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';

// Plays the same role as the built-in ErrorBoundary that react-router 7
// wraps around every route.
class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}

// Empty component — it only receives the popup (Window) as a prop.
// When throwErr is on, it throws from an effect (serialization trigger).
const Bridge = ({ popup, tick, throwErr }) => {
  useEffect(() => {
    if (popup && throwErr) throw new Error('boom #' + tick);
  }, [popup, tick, throwErr]);
  return null;
};

const App = () => {
  const [popup, setPopup] = useState(null);
  const [tick, setTick] = useState(0);
  const [throwErr, setThrowErr] = useState(false);
  const [heavy, setHeavy] = useState(false);
  const popupRef = useRef(null);
  const [status, setStatus] = useState('ready');
  const [measures, setMeasures] = useState([]);

  const armHeavy = checked => {
    setHeavy(checked);
    if (checked && !window.HEAP8) {
      // Mimics the HEAP view an Emscripten WASM module (e.g. a security
      // keypad library) leaves on the parent window. The serializer walks
      // popup.opener back into this window and enumerates ~134 million
      // indices with for...in, killing the renderer with an OOM.
      window.HEAP8 = new Int8Array(128 * 1024 * 1024);
    }
  };

  const readMeasures = () => {
    const ms = performance
      .getEntriesByType('measure')
      .filter(m => m.detail?.devtools?.properties?.length)
      .sort(
        (a, b) =>
          b.detail.devtools.properties.length -
          a.detail.devtools.properties.length,
      )
      .slice(0, 8)
      .map(
        m =>
          m.name.replace(/​/g, '') +
          ': ' +
          m.detail.devtools.properties.length +
          ' entries',
      );
    setMeasures(ms);
  };

  const openProp = withError => () => {
    const w = window.open('about:blank', '_blank', 'width=700,height=850');
    setThrowErr(withError);
    setPopup(w);
    setStatus((withError ? 'A(prop+error): ' : 'B(prop only): ') + String(!!w));
    let n = 0;
    const t = setInterval(() => {
      setTick(x => x + 1);
      if (++n >= 12) {
        clearInterval(t);
        setTimeout(readMeasures, 500);
      }
    }, 120);
  };

  const openRef = () => {
    popupRef.current = window.open(
      'about:blank',
      '_blank',
      'width=700,height=850',
    );
    setStatus('C(ref only): ' + String(!!popupRef.current));
    let n = 0;
    const t = setInterval(() => {
      setTick(x => x + 1);
      if (++n >= 12) clearInterval(t);
    }, 120);
  };

  return (
    <div style={{ padding: 24, fontFamily: 'sans-serif', maxWidth: 720 }}>
      <h3>React 19.2 dev — Window-in-props serialization / OOM repro</h3>
      <p>
        Allow popups, then click a button. Expected — A: with the heavy
        checkbox on, the tab dies with "Out of Memory" (unchecked: ~10k
        serialized entries per commit, tab survives). B and C: always survive.
      </p>
      <label style={{ display: 'block', margin: '8px 0' }}>
        <input
          type="checkbox"
          checked={heavy}
          onChange={e => armHeavy(e.target.checked)}
        />{' '}
        Plant a fake WASM HEAP8 (128MB Int8Array) on the parent window — OOM
        amplifier
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={openProp(true)}>A: Window prop + effect error</button>
        <button onClick={openProp(false)}>B: Window prop only</button>
        <button onClick={openRef}>C: ref only (control, no error)</button>
        <button onClick={readMeasures}>Read measures</button>
      </div>
      <div style={{ marginTop: 12 }}>
        {status} / tick={tick} / HEAP8={String(!!window.HEAP8)}
      </div>
      <pre style={{ background: '#f5f5f5', padding: 12, overflow: 'auto' }}>
        {measures.length ? measures.join('\n') : '(no measures)'}
      </pre>
      <ErrorBoundary key={tick}>
        <Bridge popup={popup} tick={tick} throwErr={throwErr} />
      </ErrorBoundary>
    </div>
  );
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
