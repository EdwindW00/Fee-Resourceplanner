import { useEffect, useRef, useState } from 'react';
import type { Resultaat } from '../core/calc';
import type { Project } from '../core/types';
import { download, veiligeNaam } from '../io';
import type { PdfOpties } from '../pdf';
import { Icoon } from './Icoon';

const SLEUTEL = 'frp.pdfopties.v1';
const STANDAARD: PdfOpties = { budget: true, planning: true, tarieven: true, facturatie: true, marge: false };

function laadOpties(): PdfOpties {
  try {
    const s = localStorage.getItem(SLEUTEL);
    if (s) return { ...STANDAARD, ...(JSON.parse(s) as Partial<PdfOpties>) };
  } catch {
    /* geen opslag beschikbaar */
  }
  return STANDAARD;
}

/** Knop 'PDF' met een klein menu voor de inhoud. De PDF-bibliotheek laadt pas bij gebruik. */
export function PdfKnop({ p, r }: { p: Project; r: Resultaat }) {
  const [open, setOpen] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [opties, setOpties] = useState(laadOpties);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const dicht = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', dicht);
    document.addEventListener('keydown', dicht);
    return () => {
      document.removeEventListener('mousedown', dicht);
      document.removeEventListener('keydown', dicht);
    };
  }, [open]);

  const zet = (k: keyof PdfOpties, v: boolean) => {
    const o = { ...opties, [k]: v };
    setOpties(o);
    try {
      localStorage.setItem(SLEUTEL, JSON.stringify(o));
    } catch {
      /* niet erg */
    }
  };

  const maak = async () => {
    setBezig(true);
    try {
      const { maakPdf } = await import('../pdf');
      const doc = maakPdf(p, r, opties);
      const delen = [veiligeNaam(p.naam), p.versie && veiligeNaam(p.versie), opties.tarieven ? '' : 'zonder tarieven', opties.marge ? 'INTERN' : ''].filter(Boolean);
      download(`${delen.join(' - ')}.pdf`, doc.output('arraybuffer'), 'application/pdf');
      setOpen(false);
    } catch (e) {
      alert(`PDF maken mislukt: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBezig(false);
    }
  };

  const vink = (k: keyof PdfOpties, label: string, uitleg: string) => (
    <label className="pdfmenu-optie">
      <input type="checkbox" checked={opties[k]} onChange={(e) => zet(k, e.target.checked)} />
      <span>
        <b>{label}</b>
        <small>{uitleg}</small>
      </span>
    </label>
  );

  return (
    <div className="pdfknop" ref={ref}>
      <button className="primair" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((x) => !x)}>
        <Icoon naam="pdf" /> PDF
      </button>
      {open && (
        <div className="pdfmenu" role="dialog" aria-label="PDF exporteren">
          <h3>PDF exporteren</h3>
          <p>A3 liggend, klaar om te printen of te mailen.</p>
          {vink('budget', 'Honorarium en budget', 'Samenvatting, honorarium per fase, vaste prijs, uren en honorarium per rol en per maand')}
          {vink('facturatie', 'Facturatieschema', 'Termijnen per maand of kwartaal op basis van de uren (instelling op tab Facturatie)')}
          {vink('planning', 'Planning', 'Gantt per week, per 52 weken een pagina')}
          {vink('tarieven', 'Uurtarieven tonen', 'Uit voor een versie zonder tarieven per rol')}
          {vink('marge', 'Kostprijs en marge (intern)', 'Alleen voor intern gebruik; de PDF krijgt ‘INTERN’ in de naam')}
          <button className="primair groot" disabled={bezig || !(opties.budget || opties.planning || opties.facturatie || opties.marge)} onClick={maak}>
            <Icoon naam="download" /> {bezig ? 'Bezig…' : 'Download PDF'}
          </button>
        </div>
      )}
    </div>
  );
}
