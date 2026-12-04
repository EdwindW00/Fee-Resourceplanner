import { useMemo, useRef, useState } from 'react';
import { bereken } from '../core/calc';
import { dagNr, fmtDatum, isGeldigeDatum } from '../core/dates';
import { dupliceerProject, nieuwProject } from '../core/model';
import type { Project, Stamdata } from '../core/types';
import { projectUitJson } from '../io';
import { fmtEuro, fmtUren } from './format';
import { FaseStrip } from './FaseStrip';
import { Icoon } from './Icoon';

interface Props {
  projecten: Project[];
  setProjecten: (f: (p: Project[]) => Project[]) => void;
  stam: Stamdata;
  setStam: (f: (s: Stamdata) => Stamdata) => void;
}

export function Overzicht({ projecten, setProjecten, stam, setStam }: Props) {
  const [zoek, setZoek] = useState('');
  const [toonArchief, setToonArchief] = useState(false);
  const bestandRef = useRef<HTMLInputElement>(null);

  const lijst = useMemo(() => {
    const z = zoek.trim().toLowerCase();
    return projecten
      .filter((p) => !!p.gearchiveerd === toonArchief)
      .filter((p) => !z || [p.naam, p.opdrachtgever, p.pacoProjectnr].some((v) => (v ?? '').toLowerCase().includes(z)))
      .sort((a, b) => (b.gewijzigdOp ?? '').localeCompare(a.gewijzigdOp ?? ''));
  }, [projecten, zoek, toonArchief]);

  const nieuw = () => {
    const p = nieuwProject({ gewijzigdOp: new Date().toISOString() });
    setProjecten((l) => [...l, p]);
    location.hash = `/p/${p.id}/project`;
  };

  const importeer = async (f: File) => {
    try {
      const b = projectUitJson(await f.text());
      // Ontbrekende medewerkers toevoegen aan de stamdata
      setStam((s) => {
        const ids = new Set(s.medewerkers.map((m) => m.id));
        const extra = b.medewerkers.filter((m) => !ids.has(m.id));
        return extra.length ? { ...s, medewerkers: [...s.medewerkers, ...extra] } : s;
      });
      const bestaat = projecten.some((p) => p.id === b.project.id);
      const p = bestaat && !confirm(`Project '${b.project.naam}' bestaat al. Overschrijven? (Annuleren = als kopie importeren)`) ? dupliceerProject(b.project) : b.project;
      setProjecten((l) => [...l.filter((x) => x.id !== p.id), { ...p, gewijzigdOp: new Date().toISOString() }]);
    } catch (e) {
      alert(`Importeren mislukt: ${(e as Error).message}`);
    }
  };

  return (
    <section className="pagina">
      <header className="paginakop">
        <h1>Projecten</h1>
        <p>Planningen voor offertes: uren, tarieven en honorarium per fase.</p>
      </header>
      <div className="werkbalk">
        <label className="zoekveld">
          <Icoon naam="zoek" />
          <input placeholder="Zoek op naam, opdrachtgever of projectnummer" value={zoek} onChange={(e) => setZoek(e.target.value)} aria-label="Zoeken" />
        </label>
        <div className="segment" role="group" aria-label="Weergave">
          <button className={!toonArchief ? 'aan' : ''} onClick={() => setToonArchief(false)}>
            Lopend
          </button>
          <button className={toonArchief ? 'aan' : ''} onClick={() => setToonArchief(true)}>
            Archief
          </button>
        </div>
        <span className="vul" />
        <button onClick={() => bestandRef.current?.click()}>
          <Icoon naam="upload" /> Importeren
        </button>
        <button className="primair" onClick={nieuw}>
          <Icoon naam="plus" /> Nieuw project
        </button>
        <input
          ref={bestandRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importeer(f);
            e.target.value = '';
          }}
        />
      </div>
      {lijst.length === 0 ? (
        toonArchief || zoek ? (
          <div className="leegstaat">
            <h2>{zoek ? 'Geen projecten gevonden' : 'Het archief is leeg'}</h2>
            <p>{zoek ? `Niets gevonden voor “${zoek}”. Probeer een deel van de naam of het projectnummer.` : 'Gearchiveerde projecten verschijnen hier.'}</p>
          </div>
        ) : (
          <div className="leegstaat start">
            <h2>Maak je eerste planning</h2>
            <ol className="stappen">
              <li>
                <b>Medewerkers en tarieven importeren</b>
                <span>
                  Onder <a href="#/beheer">Beheer</a>, uit de Excel-template.
                </span>
              </li>
              <li>
                <b>Project aanmaken</b>
                <span>Startdatum en fases invullen.</span>
              </li>
              <li>
                <b>Team en inzet invullen</b>
                <span>De planning, het budget en de PACO-export rekenen direct mee.</span>
              </li>
            </ol>
            <button className="primair groot" onClick={nieuw}>
              <Icoon naam="plus" /> Nieuw project
            </button>
          </div>
        )
      ) : (
        <ul className="projectlijst">
          {lijst.map((p, i) => {
            const r = bereken(p, stam);
            return (
              <li key={p.id} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <a className="pl-hoofd" href={`#/p/${p.id}/planning`}>
                  <span className="pl-naam">{p.naam || 'Naamloos project'}</span>
                  <span className="pl-sub">
                    {p.opdrachtgever && <span>{p.opdrachtgever}</span>}
                    {p.pacoProjectnr && <span>{p.pacoProjectnr}</span>}
                    {isGeldigeDatum(p.startdatum) ? <span>Start {fmtDatum(dagNr(p.startdatum))}</span> : <span className="let-tekst">Nog geen startdatum</span>}
                  </span>
                </a>
                <div className="pl-strip">
                  <FaseStrip r={r} klein />
                </div>
                <div className="pl-cijfer">
                  <b>{fmtUren(r.urenTotaal) || '0'}</b>
                  <span>uur</span>
                </div>
                <div className="pl-cijfer">
                  <b>{fmtEuro(r.budget.totaal)}</b>
                  <span>incl. opslag</span>
                </div>
                <a href={`#/p/${p.id}/controles`} className={`statuslabel klein ${r.aantalFouten ? 'fout' : 'ok'}`} title={r.aantalFouten ? `${r.aantalFouten} fouten` : 'Geen meldingen'}>
                  <span className="stip" aria-hidden />
                  {r.aantalFouten ? r.aantalFouten : 'OK'}
                </a>
                <div className="pl-acties">
                  <button
                    className="icoonknop"
                    title="Dupliceren"
                    aria-label={`${p.naam} dupliceren`}
                    onClick={() => {
                      const k = { ...dupliceerProject(p), gewijzigdOp: new Date().toISOString() };
                      setProjecten((l) => [...l, k]);
                    }}
                  >
                    <Icoon naam="kopie" />
                  </button>
                  <button
                    className="icoonknop"
                    title={p.gearchiveerd ? 'Terugzetten' : 'Archiveren'}
                    aria-label={`${p.naam} ${p.gearchiveerd ? 'terugzetten' : 'archiveren'}`}
                    onClick={() => setProjecten((l) => l.map((x) => (x.id === p.id ? { ...x, gearchiveerd: !x.gearchiveerd } : x)))}
                  >
                    <Icoon naam="archief" />
                  </button>
                  {p.gearchiveerd && (
                    <button className="gevaar" onClick={() => confirm(`'${p.naam}' definitief verwijderen?`) && setProjecten((l) => l.filter((x) => x.id !== p.id))}>
                      Verwijderen
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="voetnoot">
        Projecten worden automatisch opgeslagen in deze browser (lokale opslag). Maak met “Exporteren” in een project een back-up of
        deel een project met een collega. Inloggen, delen en een centrale database volgen in een volgende stap.
      </p>
    </section>
  );
}
