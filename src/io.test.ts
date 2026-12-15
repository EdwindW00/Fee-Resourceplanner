import { describe, expect, it } from 'vitest';
import { facturatieschema } from './core/facturatie';
import { bereken } from './core/calc';
import { nieuweFase, nieuweRegel, nieuwProject, nieuwTeamlid } from './core/model';
import type { Stamdata } from './core/types';
import { pasImportToe } from './io';
import { facturatieCsv } from './ui/TabFacturatie';
import { standaardStamdata } from './store';

describe('Import van stamdata', () => {
  it('bewaart kostprijzen, eigen tarieven en externen die alleen in de app staan', () => {
    const stam: Stamdata = {
      tarieven: [{ sleutel: 'SR-PM', functie: 'PM', tariefBasisjaar: 160, kostprijsBasisjaar: 95 }],
      medewerkers: [
        { id: 'm-a', naam: 'A', functie: 'PM', tariefsleutel: 'SR-PM', koppeling: 'Bevestigd', actief: true, kostprijsPerUur: 88 },
        { id: 'ext', naam: 'Extern 1', functie: 'Extern', tariefsleutel: 'GEEN', koppeling: 'Bevestigd', actief: true, soort: 'Extern', tariefPerUur: 120 },
        { id: 'm-weg', naam: 'Weg', functie: 'PM', tariefsleutel: 'SR-PM', koppeling: 'Bevestigd', actief: true },
      ],
      feestdagen: [],
    };
    const res = pasImportToe(stam, {
      meldingen: [],
      tarieven: [{ sleutel: 'SR-PM', functie: 'PM', tariefBasisjaar: 165 }],
      medewerkers: [{ id: 'm-a', naam: 'A', functie: 'PM', tariefsleutel: 'SR-PM', koppeling: 'Bevestigd', actief: true }],
    });
    expect(res.tarieven[0]).toMatchObject({ tariefBasisjaar: 165, kostprijsBasisjaar: 95 });
    expect(res.medewerkers.map((m) => m.id)).toEqual(['m-a', 'ext']);
    expect(res.medewerkers[0].kostprijsPerUur).toBe(88);
  });
});

describe('Facturatie-CSV', () => {
  it('heeft een kop per fase en een totaalregel, met decimale komma', () => {
    const stam = standaardStamdata();
    const f = nieuweFase({ code: 'SO', naam: 'Schets', duurWeken: 6 });
    const t = nieuwTeamlid({ rolNaam: 'PL', medewerkerId: stam.medewerkers[0].id });
    const p = nieuwProject({ startdatum: '2027-01-04', fases: [f], team: [t], inzet: [nieuweRegel({ faseId: f.id, teamlidId: t.id, methode: 'TOTAAL', waarde: 100 })] });
    const csv = facturatieCsv(facturatieschema(p, bereken(p, stam)), ['SO']);
    expect(csv.startsWith('\ufeff')).toBe(true);
    const regels = csv.slice(1).trimEnd().split('\r\n');
    expect(regels[0]).toBe('Termijn;Periode;Factuurdatum;SO;Totaal excl. btw;Cumulatief;Cumulatief %');
    expect(regels.at(-1)).toMatch(/^;Totaal;;\d+,\d\d;\d+,\d\d;;$/);
  });
});
