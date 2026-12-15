// Rooktest PDF-export: vult het document zonder fouten, ook voor een leeg project.

import { describe, expect, it } from 'vitest';
import { bereken } from './core/calc';
import { nieuweFase, nieuweRegel, nieuwProject, nieuwTeamlid } from './core/model';
import { maakPdf } from './pdf';
import { standaardStamdata } from './store';

const stam = standaardStamdata();

function voorbeeld() {
  const fases = [nieuweFase({ code: 'SO', naam: 'Schetsontwerp', duurWeken: 30 }), nieuweFase({ code: 'RE', naam: 'Realisatie', duurWeken: 60 })];
  const team = [nieuwTeamlid({ rolNaam: 'Projectleider', medewerkerId: stam.medewerkers[0].id })];
  const inzet = fases.map((f) => nieuweRegel({ faseId: f.id, teamlidId: team[0].id, activiteit: 'Overleg', methode: 'PER_WEEK', waarde: 8 }));
  return nieuwProject({ naam: 'Test', startdatum: '2027-01-04', vastePrijs: 100000, fases, team, inzet });
}

const tekstVan = (d: ReturnType<typeof maakPdf>) => d.output();

describe('PDF-export', () => {
  it('maakt honorarium- en planningspagina’s (90 weken → 2 Gantt-pagina’s)', () => {
    const p = voorbeeld();
    const d = maakPdf(p, bereken(p, stam), { budget: true, planning: true, tarieven: true }, { comprimeer: false });
    expect(d.getNumberOfPages()).toBe(5);
    const t = tekstVan(d);
    expect(t).toContain('Honorarium per fase');
    expect(t).toContain('Vaste prijs');
    expect(t).toContain('Pagina 5 van 5');
  });

  it('laat tarieven weg als dat is uitgezet', () => {
    const p = voorbeeld();
    const d = maakPdf(p, bereken(p, stam), { budget: true, planning: false, tarieven: false }, { comprimeer: false });
    const t = tekstVan(d);
    expect(t).not.toContain('Gemiddeld uurtarief');
    expect(t).not.toContain('Tarieven');
  });

  it('werkt voor een leeg project', () => {
    const p = nieuwProject();
    const d = maakPdf(p, bereken(p, stam), { budget: true, planning: true, tarieven: true });
    expect(d.getNumberOfPages()).toBeGreaterThan(0);
  });
});
