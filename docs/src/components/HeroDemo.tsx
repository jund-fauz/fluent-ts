import { useRef, useState, type KeyboardEvent } from 'react';
import type { Copy } from '../i18n/id';
import { demoBindings, demoCode, demoTabs } from './samples';

/** Satu contoh kode dengan tab SQLite, MariaDB, dan PostgreSQL yang menampilkan SQL-nya. */
export default function HeroDemo({ t }: { t: Copy['demo'] }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = demoTabs[active]!;

  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = (active + step + demoTabs.length) % demoTabs.length;
    setActive(next);
    tabs.current[next]?.focus();
    e.preventDefault();
  };

  return (
    <div role="group" aria-label={t.label} className="bg-secondary text-white">
      <div role="tablist" aria-label={t.tabs} onKeyDown={onKey} className="flex flex-wrap border-b-2 border-white">
        {demoTabs.map((d, i) => (
          <button
            key={d.key}
            ref={(el) => { tabs.current[i] = el; }}
            id={`demo-tab-${d.key}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls="demo-panel"
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={`min-h-11 px-5 font-extrabold ${i === active ? 'bg-accent text-secondary' : 'bg-secondary text-white hover:bg-primary'}`}
          >
            {d.label}
          </button>
        ))}
      </div>
      <div id="demo-panel" role="tabpanel" aria-labelledby={`demo-tab-${tab.key}`}>
        <p className="px-4 pt-4 text-sm font-semibold">{t.codeTitle}</p>
        <pre className="overflow-x-auto px-4 pt-1 pb-4 font-mono text-sm leading-relaxed"><code>{demoCode(tab.url)}</code></pre>
        <div className="border-t-2 border-white">
          <p className="px-4 pt-4 text-sm font-semibold">{t.sqlTitle}</p>
          <pre className="overflow-x-auto px-4 pt-1 font-mono text-sm leading-relaxed whitespace-pre-wrap text-accent"><code>{tab.sql}</code></pre>
          <p className="px-4 pt-2 pb-4 font-mono text-sm">{t.bindings}: {demoBindings}</p>
        </div>
      </div>
      <p className="border-t-2 border-white px-4 py-3 text-sm">{t.note}</p>
    </div>
  );
}
