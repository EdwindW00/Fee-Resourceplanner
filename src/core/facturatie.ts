// Facturatieschema op basis van de geplande uren.
//
// Per fase wordt het bedrag verdeeld over de perioden (maand of kwartaal) naar rato van het
// honorarium van de uren in die periode (uren × projecttarief). Lopen fases tegelijk, dan
// factureer je in die periode voor elke fase het eigen deel: de bedragen worden per fase
// opgeteld, niet over de fases uitgesmeerd. Afronding op centen gebeurt cumulatief, zodat
// de termijnen per fase precies optellen tot het fasebedrag en het geheel tot het totaal.

import type { Resultaat } from './calc';
import { dagNr, MAANDEN_KORT } from './dates';
import { excelRound } from './round';
import type { FactuurGrondslag, FactuurInterval, Project } from './types';

export interface Termijn {
  nr: number;
  /** maandsleutel (jjjjmm) of kwartaalsleutel (jjjj*10 + k) */
  sleutel: number;
  label: string;
  /** Dagnummer van de laatste dag van de periode. */
  factuurdatum: number;
  /** Bedrag per fase, in de volgorde van `faseIdx`. */
  perFase: number[];
  totaal: number;
  cumulatief: number;
  pctCumulatief: number;
  /** Fases (index in project.fases) waarvoor in deze periode wordt gefactureerd. */
  fases: number[];
}

export interface Facturatieschema {
  interval: FactuurInterval;
  grondslag: FactuurGrondslag;
  /** Gevraagde grondslag kon niet (vaste prijs leeg): uitleg. */
  melding: string | null;
  /** Fases die in het schema voorkomen (index in project.fases). */
  faseIdx: number[];
  faseTotaal: number[];
  totaal: number;
  termijnen: Termijn[];
  /** Aantal termijnen waarin voor meer dan één fase wordt gefactureerd. */
  overlapTermijnen: number;
}

export const STANDAARD_FACTURATIE: NonNullable<Project['facturatie']> = { interval: 'MAAND', grondslag: 'BEREKEND' };

const cent = (x: number) => excelRound(x * 100);

/** Verdeel `totaalCent` naar rato van `gewichten`, cumulatief afgerond: de som klopt altijd. */
export function verdeelCenten(totaalCent: number, gewichten: number[]): number[] {
  const som = gewichten.reduce((a, b) => a + b, 0);
  if (som <= 0) return gewichten.map(() => 0);
  let cum = 0;
  let vorige = 0;
  return gewichten.map((g) => {
    cum += g;
    const nu = excelRound((totaalCent * cum) / som);
    const d = nu - vorige;
    vorige = nu;
    return d;
  });
}

function periodeVan(ms: number, interval: FactuurInterval): number {
  const jaar = Math.floor(ms / 100);
  const maand = ms % 100;
  return interval === 'MAAND' ? ms : jaar * 10 + Math.ceil(maand / 3);
}

function periodeLabel(sleutel: number, interval: FactuurInterval): string {
  if (interval === 'MAAND') return `${MAANDEN_KORT[(sleutel % 100) - 1]} ${Math.floor(sleutel / 100)}`;
  const k = sleutel % 10;
  return `K${k} ${Math.floor(sleutel / 10)} (${MAANDEN_KORT[(k - 1) * 3]}–${MAANDEN_KORT[k * 3 - 1]})`;
}

function laatsteDag(sleutel: number, interval: FactuurInterval): number {
  const jaar = interval === 'MAAND' ? Math.floor(sleutel / 100) : Math.floor(sleutel / 10);
  const maand = interval === 'MAAND' ? sleutel % 100 : (sleutel % 10) * 3;
  const volgende = maand === 12 ? `${jaar + 1}-01-01` : `${jaar}-${String(maand + 1).padStart(2, '0')}-01`;
  return dagNr(volgende) - 1;
}

export function facturatieschema(p: Project, r: Resultaat): Facturatieschema {
  const inst = { ...STANDAARD_FACTURATIE, ...p.facturatie };
  const b = r.budget;
  let grondslag = inst.grondslag;
  let melding: string | null = null;
  if (grondslag === 'VASTE_PRIJS' && b.vastePrijs == null) {
    grondslag = 'BEREKEND';
    melding = 'Er is geen vaste prijs ingevuld (tab Project); het schema gebruikt het berekende totaal incl. kantooropslag.';
  }

  // Fases met honorarium
  const fases = b.perFase.filter((x) => x.honorarium > 0);
  const faseIdx = fases.map((x) => x.faseIdx);
  // Doelbedrag per fase in centen; som = totaal (berekend of vaste prijs)
  const totaalCent = grondslag === 'VASTE_PRIJS' ? cent(b.vastePrijs!) : cent(b.totaal);
  const faseCent = verdeelCenten(
    totaalCent,
    fases.map((x) => x.totaal),
  );

  // Perioden met honorarium
  const perioden: number[] = [];
  const maandPeriode = b.maanden.map((ms) => periodeVan(ms, inst.interval));
  for (const ps of maandPeriode) if (!perioden.includes(ps)) perioden.push(ps);
  const pIdx = new Map(perioden.map((ps, i) => [ps, i]));

  // Per fase: bedrag naar rato van het honorarium per periode
  const verdeling = fases.map((x, k) => {
    const gewicht = new Array(perioden.length).fill(0);
    b.faseMaandBedrag[x.faseIdx].forEach((bedrag, j) => (gewicht[pIdx.get(maandPeriode[j])!] += bedrag));
    return verdeelCenten(faseCent[k], gewicht);
  });

  const termijnen: Termijn[] = [];
  let cum = 0;
  perioden.forEach((ps, i) => {
    const perFase = verdeling.map((v) => v[i]);
    const tot = perFase.reduce((a, c) => a + c, 0);
    if (tot === 0) return;
    cum += tot;
    termijnen.push({
      nr: termijnen.length + 1,
      sleutel: ps,
      label: periodeLabel(ps, inst.interval),
      factuurdatum: laatsteDag(ps, inst.interval),
      perFase: perFase.map((c) => c / 100),
      totaal: tot / 100,
      cumulatief: cum / 100,
      pctCumulatief: totaalCent ? cum / totaalCent : 0,
      fases: faseIdx.filter((_, k) => perFase[k] !== 0),
    });
  });

  return {
    interval: inst.interval,
    grondslag,
    melding,
    faseIdx,
    faseTotaal: faseCent.map((c) => c / 100),
    totaal: termijnen.length ? totaalCent / 100 : 0,
    termijnen,
    overlapTermijnen: termijnen.filter((t) => t.fases.length > 1).length,
  };
}
