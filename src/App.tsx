import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Project, Stamdata } from './core/types';
import { bewaarProjecten, bewaarStamdata, laadProjecten, laadStamdata } from './store';
import { Overzicht } from './ui/Overzicht';
import { ProjectScherm, type ProjectTab } from './ui/ProjectScherm';
import { Beheer, type BeheerTab } from './ui/Beheer';
import { Icoon } from './ui/Icoon';

type Route = { naam: 'overzicht' } | { naam: 'project'; id: string; tab: ProjectTab; focus?: string } | { naam: 'beheer'; tab: BeheerTab };

function leesRoute(): Route {
  const delen = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (delen[0] === 'p' && delen[1]) return { naam: 'project', id: delen[1], tab: (delen[2] as ProjectTab) || 'project', focus: delen[3] };
  if (delen[0] === 'beheer') return { naam: 'beheer', tab: (delen[1] as BeheerTab) || 'medewerkers' };
  return { naam: 'overzicht' };
}

export function ga(pad: string) {
  location.hash = pad;
}

export default function App() {
  const [route, setRoute] = useState<Route>(leesRoute);
  const [projecten, setProjecten] = useState<Project[]>(laadProjecten);
  const [stam, setStam] = useState<Stamdata>(laadStamdata);
  const [opslagFout, setOpslagFout] = useState(false);

  useEffect(() => {
    const h = () => setRoute(leesRoute());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  // Autosave (§10)
  useEffect(() => setOpslagFout(!bewaarProjecten(projecten)), [projecten]);
  useEffect(() => setOpslagFout(!bewaarStamdata(stam)), [stam]);

  // Wijzigingen werken altijd op de nieuwste versie, zodat snel opeenvolgende wijzigingen elkaar niet overschrijven.
  const wijzigProject = useCallback((id: string, f: (d: Project) => void) => {
    setProjecten((lijst) =>
      lijst.map((x) => {
        if (x.id !== id) return x;
        const d = structuredClone(x);
        f(d);
        d.gewijzigdOp = new Date().toISOString();
        return d;
      }),
    );
  }, []);

  const project = useMemo(() => (route.naam === 'project' ? projecten.find((p) => p.id === route.id) : undefined), [route, projecten]);

  const recent = useMemo(
    () => projecten.filter((p) => !p.gearchiveerd).sort((a, b) => (b.gewijzigdOp ?? '').localeCompare(a.gewijzigdOp ?? '')).slice(0, 6),
    [projecten],
  );

  return (
    <div className="app">
      <aside className="zijbalk">
        <a href="#/" className="merk">
          <span className="merkteken" aria-hidden>
            <i /> <i /> <i /> <i />
          </span>
          <span>
            <b>Uren- en honorarium&shy;planning</b>
            <small>Drees &amp; Sommer Nederland</small>
          </span>
        </a>
        <nav className="hoofdnav" aria-label="Hoofdmenu">
          <a href="#/" className={route.naam === 'overzicht' ? 'actief' : ''}>
            <Icoon naam="projecten" /> Projecten
          </a>
          {recent.length > 0 && (
            <ul className="recent" aria-label="Recente projecten">
              {recent.map((p) => (
                <li key={p.id}>
                  <a href={`#/p/${p.id}/planning`} className={route.naam === 'project' && route.id === p.id ? 'actief' : ''}>
                    {p.naam || 'Naamloos project'}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <a href="#/beheer" className={route.naam === 'beheer' ? 'actief' : ''}>
            <Icoon naam="beheer" /> Beheer
          </a>
        </nav>
        <OpslagStatus projecten={projecten} fout={opslagFout} />
      </aside>
      <main id="inhoud">
        {route.naam === 'overzicht' && <Overzicht projecten={projecten} setProjecten={setProjecten} stam={stam} setStam={setStam} />}
        {route.naam === 'project' &&
          (project ? (
            <ProjectScherm key={project.id} project={project} stam={stam} tab={route.tab} focus={route.focus} onWijzig={wijzigProject} />
          ) : (
            <div className="leegstaat">
              <h2>Dit project staat niet in deze browser</h2>
              <p>Projecten worden per browser opgeslagen. Importeer het project als JSON, of ga terug naar het overzicht.</p>
              <a className="knop primair" href="#/">
                Naar projecten
              </a>
            </div>
          ))}
        {route.naam === 'beheer' && <Beheer tab={route.tab} stam={stam} setStam={setStam} projecten={projecten} />}
      </main>
    </div>
  );
}

/** Laat kort zien dat een wijziging is opgeslagen. */
function OpslagStatus({ projecten, fout }: { projecten: Project[]; fout: boolean }) {
  const [puls, setPuls] = useState(0);
  const eerste = useRef(true);
  useEffect(() => {
    if (eerste.current) {
      eerste.current = false;
      return;
    }
    setPuls((x) => x + 1);
  }, [projecten]);
  if (fout) return <p className="opslag fout">Opslaan mislukt: de browseropslag is vol of geblokkeerd.</p>;
  return (
    <p className="opslag" aria-live="polite">
      <span key={puls} className={puls ? 'vinkje puls' : 'vinkje'} aria-hidden />
      Automatisch opgeslagen in deze browser
    </p>
  );
}
