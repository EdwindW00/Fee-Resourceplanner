import { useMemo, useState } from 'react';
import { fmtDatum } from '../core/dates';
import { facturatieschema, STANDAARD_FACTURATIE, type Facturatieschema } from '../core/facturatie';
import type { FactuurGrondslag, FactuurInterval } from '../core/types';
import { download, veiligeNaam } from '../io';
import { fmtEuro, fmtEuro2, fmtPct } from './format';
import { Icoon } from './Icoon';
import { type TabProps } from './ProjectScherm';
import { faseKleur } from './faseKleuren';

const INTERVALLEN: [FactuurInterval, string][] = [
  ['MAAND', 'Per maand'],
  ['KWARTAAL', 'Per kwartaal'],
];
const GRONDSLAGEN: [FactuurGrondslag, string][] = [
  ['BEREKEND', 'Berekend incl. kantooropslag'],
  ['VASTE_PRIJS', 'Vaste prijs'],
];

/** CSV met puntkomma, BOM en decimale komma (Excel NL), zoals de PACO-export. */
export function facturatieCsv(f: Facturatieschema, codes: string[]): string {
  const cel = (v: unknown) => {
    const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v ?? '');
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const kop = ['Termijn', 'Periode', 'Factuurdatum', ...codes, 'Totaal excl. btw', 'Cumulatief', 'Cumulatief %'];
  const rijen = f.termijnen.map((t) => [String(t.nr), t.label, fmtDatum(t.factuurdatum), ...t.perFase, t.totaal, t.cumulatief, `${(t.pctCumulatief * 100).toFixed(1).replace('.', ',')}%`]);
  const voet = ['', 'Totaal', '', ...f.faseTotaal, f.totaal, '', ''];
  return '﻿' + [kop, ...rijen, voet].map((r) => r.map(cel).join(';')).join('\r\n') + '\r\n';
}

export function TabFacturatie({ p, r, wijzig }: TabProps) {
  const inst = { ...STANDAARD_FACTURATIE, ...p.facturatie };
  const f = useMemo(() => facturatieschema(p, r), [p, r]);
  const [hover, setHover] = useState<number | null>(null);
  const zet = (x: Partial<typeof inst>) => wijzig((d) => void (d.facturatie = { ...inst, ...x }));
  const codes = f.faseIdx.map((fi) => r.fases[fi].fase.code);
  const max = Math.max(0, ...f.termijnen.map((t) => t.totaal));

  if (!f.termijnen.length) {
    return (
      <div className="kaart breed leegstaat">
        <h2>Facturatieschema</h2>
        <p>Nog geen geplande uren met een tarief. Vul fases, team en inzet in; het schema volgt dan vanzelf.</p>
      </div>
    );
  }

  return (
    <div className="kolommen">
      <div className="kaart breed">
        <div className="werkbalk">
          <h2 className="werkbalk-titel">Facturatieschema</h2>
          <span className="vul" />
          <div className="segment" role="group" aria-label="Interval">
            {INTERVALLEN.map(([w, l]) => (
              <button key={w} className={inst.interval === w ? 'aan' : ''} onClick={() => zet({ interval: w })}>
                {l}
              </button>
            ))}
          </div>
          <div className="segment" role="group" aria-label="Grondslag">
            {GRONDSLAGEN.map(([w, l]) => (
              <button
                key={w}
                className={inst.grondslag === w ? 'aan' : ''}
                disabled={w === 'VASTE_PRIJS' && r.budget.vastePrijs == null}
                title={w === 'VASTE_PRIJS' && r.budget.vastePrijs == null ? 'Vul eerst een vaste prijs in op tab Project' : ''}
                onClick={() => zet({ grondslag: w })}
              >
                {l}
              </button>
            ))}
          </div>
          <button onClick={() => download(`${veiligeNaam(p.naam)} - facturatieschema.csv`, facturatieCsv(f, codes), 'text/csv;charset=utf-8')}>
            <Icoon naam="download" /> CSV
          </button>
        </div>
        <p className="uitleg">
          Op basis van de geplande uren: elke fase wordt gefactureerd naar rato van het honorarium van de uren in de periode. Lopen fases tegelijk,
          dan bevat een termijn voor elke fase het eigen deel. Bedragen per fase tellen precies op tot het fasetotaal
          {f.grondslag === 'VASTE_PRIJS' ? ' (vaste prijs naar verhouding over de fases verdeeld)' : ''}. Factuurdatum = laatste dag van de periode.
        </p>
        {f.melding && <p className="melding st-let">{f.melding}</p>}

        <div className="kerncijfers-balk facturatie-cijfers">
          <div>
            <span>Te factureren (excl. btw)</span>
            <b>{fmtEuro2(f.totaal)}</b>
            <small>{f.grondslag === 'VASTE_PRIJS' ? 'vaste prijs' : 'berekend incl. kantooropslag'}</small>
          </div>
          <div>
            <span>Termijnen</span>
            <b>{f.termijnen.length}</b>
            <small>
              {f.termijnen[0].label} – {f.termijnen.at(-1)!.label}
            </small>
          </div>
          <div>
            <span>Gemiddeld per termijn</span>
            <b>{fmtEuro(f.totaal / f.termijnen.length)}</b>
          </div>
          <div>
            <span>Termijnen met overlap</span>
            <b>{f.overlapTermijnen}</b>
            <small>meer dan één fase gefactureerd</small>
          </div>
        </div>

        <figure className="factuurgrafiek" aria-label="Factuurbedrag per termijn, per fase">
          <div className="fg-legenda">
            {f.faseIdx.map((fi) => (
              <span key={fi}>
                <i style={{ background: faseKleur(fi)[0] }} /> {r.fases[fi].fase.code} <small>{r.fases[fi].fase.naam}</small>
              </span>
            ))}
          </div>
          <div className="fg-plot" onMouseLeave={() => setHover(null)}>
            {f.termijnen.map((t, i) => (
              <div key={t.sleutel} className={`fg-kolom ${hover === i ? 'aan' : ''}`} onMouseEnter={() => setHover(i)}>
                <div className="fg-staaf" style={{ height: `${max ? (t.totaal / max) * 100 : 0}%`, animationDelay: `${Math.min(i * 18, 500)}ms` }}>
                  {f.faseIdx.map((fi, k) =>
                    t.perFase[k] > 0 ? (
                      <span
                        key={fi}
                        style={{ flexGrow: t.perFase[k], background: faseKleur(fi)[0] }}
                        title={`${t.label} · ${r.fases[fi].fase.code}: ${fmtEuro2(t.perFase[k])}`}
                      />
                    ) : null,
                  )}
                </div>
                {hover === i && (
                  <div className="fg-tip" role="tooltip">
                    <b>
                      {t.nr}. {t.label}
                    </b>
                    {f.faseIdx.map((fi, k) =>
                      t.perFase[k] > 0 ? (
                        <div key={fi}>
                          <i style={{ background: faseKleur(fi)[0] }} />
                          {r.fases[fi].fase.code}
                          <span>{fmtEuro2(t.perFase[k])}</span>
                        </div>
                      ) : null,
                    )}
                    <div className="fg-tip-totaal">
                      Totaal<span>{fmtEuro2(t.totaal)}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="fg-as">
            {f.termijnen.map((t, i) => (
              <span key={t.sleutel}>{inst.interval === 'KWARTAAL' || i === 0 || t.sleutel % 100 === 1 ? t.label.replace(/ \(.*\)/, '') : t.label.slice(0, 3)}</span>
            ))}
          </div>
        </figure>
      </div>

      <div className="kaart breed">
        <div className="scroll-x">
          <table className="tabel">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Periode</th>
                <th>Factuurdatum</th>
                {f.faseIdx.map((fi) => {
                  const [bg, fg] = faseKleur(fi);
                  return (
                    <th key={fi} className="num fasekop" style={{ background: bg, color: fg }} title={r.fases[fi].fase.naam}>
                      {r.fases[fi].fase.code}
                    </th>
                  );
                })}
                <th className="num">Totaal excl. btw</th>
                <th className="num">Cumulatief</th>
                <th className="num">%</th>
              </tr>
            </thead>
            <tbody>
              {f.termijnen.map((t, i) => (
                <tr key={t.sleutel} className={hover === i ? 'hl' : ''} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <td className="num">{t.nr}</td>
                  <td>
                    {t.label}
                    {t.fases.length > 1 && (
                      <span className="pil overlap" title="In deze periode lopen meerdere fases">
                        overlap
                      </span>
                    )}
                  </td>
                  <td>{fmtDatum(t.factuurdatum)}</td>
                  {t.perFase.map((x, k) => (
                    <td key={k} className="num">
                      {x ? fmtEuro2(x) : ''}
                    </td>
                  ))}
                  <td className="num vet">{fmtEuro2(t.totaal)}</td>
                  <td className="num">{fmtEuro2(t.cumulatief)}</td>
                  <td className="num">{fmtPct(t.pctCumulatief)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Totaal</td>
                {f.faseTotaal.map((x, k) => (
                  <td key={k} className="num">
                    {fmtEuro2(x)}
                  </td>
                ))}
                <td className="num">{fmtEuro2(f.totaal)}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="voetnoot">Alle bedragen excl. btw. Maanden volgen de donderdag van elke week (ISO 8601), net als tab Budget en de PACO-export.</p>
      </div>
    </div>
  );
}
