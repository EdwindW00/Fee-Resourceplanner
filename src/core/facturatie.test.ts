// Tests: interne kostprijs, marge, externen en facturatieschema.

import { describe, expect, it } from 'vitest';
import { bereken } from './calc';
import { facturatieschema, verdeelCenten } from './facturatie';
import { nlFeestdagenReeks } from './feestdagen';
import { nieuweFase, nieuweRegel, nieuwProject, nieuwTeamlid } from './model';
import type { Medewerker, Project, Stamdata } from './types';

const mw = (id: string, sleutel: string, extra: Partial<Medewerker> = {}): Medewerker => ({
  id,
  naam: `Medewerker ${id}`,
  functie: 'Test',
  tariefsleutel: sleutel,
  koppeling: 'Bevestigd',
  actief: true,
  ...extra,
});

const STAM: Stamdata = {
  medewerkers: [
    mw('a', 'SR-PM'),
    mw('b', 'MD-PM'),
    mw('c', 'SR-PM', { kostprijsPerUur: 90 }),
    mw('x', 'GEEN', { soort: 'Extern', bedrijf: 'Extern BV', tariefPerUur: 120, kostprijsPerUur: 95 }),
  ],
  tarieven: [
    { sleutel: 'SR-PM', functie: 'Project Manager', tariefBasisjaar: 163, kostprijsBasisjaar: 100 },
    { sleutel: 'MD-PM', functie: 'Project Manager', tariefBasisjaar: 142 },
    { sleutel: 'GEEN', functie: 'Geen extern tarief', tariefBasisjaar: null },
  ],
  feestdagen: nlFeestdagenReeks(2026, 2031),
};

/** Start ma 4 jan 2027; A = 8 weken, B = 8 weken maar start in week 5 (4 weken overlap). */
function project(over: Partial<Project> = {}, teamOver: Partial<Record<string, Partial<ReturnType<typeof nieuwTeamlid>>>> = {}): Project {
  const fA = nieuweFase({ code: 'A', naam: 'Fase A', duurWeken: 8 });
  const fB = nieuweFase({ code: 'B', naam: 'Fase B', duurWeken: 8, startdatumHandmatig: '2027-02-01' });
  const team = [
    nieuwTeamlid({ rolNaam: 'PL', medewerkerId: 'a', ...teamOver.PL }),
    nieuwTeamlid({ rolNaam: 'Extern', medewerkerId: 'x', ...teamOver.Extern }),
  ];
  return nieuwProject({
    startdatum: '2027-01-04',
    basisjaarTarieven: 2026,
    indexatieAan: true,
    indexatiePct: 0.034,
    kantooropslagPct: 0.05,
    fases: [fA, fB],
    team,
    inzet: [
      nieuweRegel({ faseId: fA.id, teamlidId: team[0].id, methode: 'PER_WEEK', waarde: 10 }),
      nieuweRegel({ faseId: fB.id, teamlidId: team[1].id, methode: 'PER_WEEK', waarde: 10 }),
    ],
    ...over,
  });
}

describe('Interne kostprijs en marge', () => {
  it('neemt de kostprijs van de tariefgroep, geïndexeerd zoals het tarief', () => {
    const r = bereken(project(), STAM);
    const pl = r.team[0];
    expect(pl.kostprijsBron).toBe('tariefgroep');
    expect(pl.kostprijs).toBeCloseTo(103.4, 10); // 100 × 1,034 (2027)
    expect(pl.interneKosten).toBeCloseTo(80 * 103.4, 6);
  });

  it('kostprijs van de medewerker gaat vóór de tariefgroep; handmatig gaat vóór alles en wordt niet geïndexeerd', () => {
    const p = project();
    p.team[0].medewerkerId = 'c';
    expect(bereken(p, STAM).team[0].kostprijs).toBeCloseTo(93.06, 10); // 90 × 1,034
    p.team[0].kostprijsHandmatig = 85;
    const t = bereken(p, STAM).team[0];
    expect(t.kostprijsBron).toBe('handmatig');
    expect(t.kostprijs).toBe(85);
  });

  it('berekent de marge op het totaal incl. kantooropslag en op de vaste prijs', () => {
    const r = bereken(project({ vastePrijs: 30000 }), STAM);
    const b = r.budget;
    const kosten = 80 * 103.4 + 80 * 95 * 1.034;
    expect(b.interneKosten).toBeCloseTo(kosten, 6);
    expect(b.marge).toBeCloseTo(b.totaal - kosten, 6);
    expect(b.margePct).toBeCloseTo((b.totaal - kosten) / b.totaal, 10);
    expect(b.margeVastePrijs).toBeCloseTo(30000 - kosten, 6);
    expect(b.perFase.reduce((s, f) => s + f.marge, 0)).toBeCloseTo(b.marge, 6);
    expect(b.kostprijsCompleet).toBe(true);
  });

  it('waarschuwt als een rol met uren geen kostprijs heeft', () => {
    const p = project();
    p.team[0].medewerkerId = 'b'; // MD-PM: geen kostprijs
    const r = bereken(p, STAM);
    expect(r.budget.kostprijsCompleet).toBe(false);
    expect(r.meldingen.some((m) => m.ernst === 'waarschuwing' && m.tekst.includes('geen interne kostprijs'))).toBe(true);
  });
});

describe('Externen', () => {
  it('plant een externe in als ieder ander, met eigen tarief (geïndexeerd) en inkoopprijs', () => {
    const r = bereken(project(), STAM);
    const ext = r.team[1];
    expect(ext.soort).toBe('Extern');
    expect(ext.tariefBron).toBe('medewerker');
    expect(ext.projecttarief).toBe(125); // ROUNDUP(120 × 1,034 = 124,08)
    expect(ext.status).toBe('OK');
    expect(ext.urenTotaal).toBe(80);
    expect(r.paco.some((x) => x.teamIdx === 1)).toBe(true);
  });

  it('meldt een externe zonder tarief', () => {
    const stam = { ...STAM, medewerkers: STAM.medewerkers.map((m) => (m.id === 'x' ? { ...m, tariefPerUur: null } : m)) };
    const r = bereken(project(), stam);
    expect(r.team[1].ernst).toBe('fout');
    expect(r.team[1].status).toContain('Externe zonder tarief');
  });
});

describe('Facturatieschema', () => {
  it('verdeelt centen zonder afrondingsverschil', () => {
    expect(verdeelCenten(100, [1, 1, 1])).toEqual([33, 34, 33]);
    expect(verdeelCenten(1000001, [3, 7, 11, 0, 5]).reduce((a, b) => a + b, 0)).toBe(1000001);
  });

  it('factureert per maand naar de uren; bij overlap per fase het eigen deel', () => {
    const p = project();
    const r = bereken(p, STAM);
    const f = facturatieschema(p, r);
    // Totaal = berekend incl. opslag; per fase = fasetotaal
    expect(f.totaal).toBeCloseTo(r.budget.totaal, 2);
    f.faseIdx.forEach((fi, k) => {
      const som = f.termijnen.reduce((s, t) => s + t.perFase[k], 0);
      expect(som).toBeCloseTo(r.budget.perFase.find((x) => x.faseIdx === fi)!.totaal, 2);
    });
    // A: jan–feb (week 1–8), B: feb–mrt (week 5–12). Februari heeft beide.
    expect(f.termijnen.map((t) => t.label)).toEqual(['jan 2027', 'feb 2027', 'mrt 2027']);
    const feb = f.termijnen[1];
    expect(feb.fases).toEqual([0, 1]);
    expect(f.overlapTermijnen).toBe(1);
    // Januari: 4 weken × 10 u × 169 (ROUNDUP 163 × 1,034) × 1,05
    expect(f.termijnen[0].totaal).toBeCloseTo(40 * 169 * 1.05, 2);
    expect(f.termijnen.at(-1)!.pctCumulatief).toBe(1);
    expect(f.termijnen[0].factuurdatum).toBe(Date.UTC(2027, 0, 31) / 86400000);
  });

  it('kan per kwartaal en op basis van de vaste prijs', () => {
    const p = project({ vastePrijs: 30000, facturatie: { interval: 'KWARTAAL', grondslag: 'VASTE_PRIJS' } });
    const f = facturatieschema(p, bereken(p, STAM));
    expect(f.termijnen).toHaveLength(1);
    expect(f.termijnen[0].label).toBe('K1 2027 (jan–mrt)');
    expect(f.totaal).toBe(30000);
    expect(f.termijnen[0].totaal).toBe(30000);
    expect(f.melding).toBeNull();
  });

  it('valt terug op het berekende totaal als er geen vaste prijs is', () => {
    const p = project({ facturatie: { interval: 'MAAND', grondslag: 'VASTE_PRIJS' } });
    const r = bereken(p, STAM);
    const f = facturatieschema(p, r);
    expect(f.grondslag).toBe('BEREKEND');
    expect(f.melding).toContain('geen vaste prijs');
    expect(f.totaal).toBeCloseTo(r.budget.totaal, 2);
  });
});
