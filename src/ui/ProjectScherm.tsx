import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icoon } from './Icoon';
import { PdfKnop } from './PdfKnop';
import { FaseStrip, projectPeriode } from './FaseStrip';
import { fmtEuro, fmtPct, fmtUren } from './format';
import { bereken, type Resultaat } from '../core/calc';
import type { Project, Stamdata } from '../core/types';
import { download, projectNaarJson, veiligeNaam } from '../io';
import { TabProject } from './TabProject';
import { TabTeam } from './TabTeam';
import { TabInzet } from './TabInzet';
import { Gantt, Bezetting } from './Gantt';
import { TabBudget } from './TabBudget';
import { TabFacturatie } from './TabFacturatie';
import { TabPaco } from './TabPaco';
import { TabControles } from './TabControles';

export type ProjectTab = 'project' | 'team' | 'inzet' | 'planning' | 'bezetting' | 'budget' | 'facturatie' | 'paco' | 'controles';

const TABS: { id: ProjectTab; label: string }[] = [
  { id: 'project', label: 'Project' },
  { id: 'team', label: 'Team' },
  { id: 'inzet', label: 'Inzet' },
  { id: 'planning', label: 'Planning' },
  { id: 'bezetting', label: 'Bezetting' },
  { id: 'budget', label: 'Budget' },
  { id: 'facturatie', label: 'Facturatie' },
  { id: 'paco', label: 'PACO-export' },
  { id: 'controles', label: 'Controles' },
];

export interface TabProps {
  p: Project;
  r: Resultaat;
  stam: Stamdata;
  wijzig: (f: (d: Project) => void) => void;
  focus?: string;
}

/** Scrollt naar en markeert de rij met id `rij-{focus}`. */
export function useFocus(focus?: string) {
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`rij-${focus}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.classList.add('focus');
    const t = setTimeout(() => el.classList.remove('focus'), 2500);
    return () => clearTimeout(t);
  }, [focus]);
}

export function ProjectScherm({ project, stam, tab, focus, onWijzig }: { project: Project; stam: Stamdata; tab: ProjectTab; focus?: string; onWijzig: (id: string, f: (d: Project) => void) => void }) {
  // Herberekening bij elke wijziging (client-side, §5)
  const r = useMemo(() => bereken(project, stam), [project, stam]);
  const wijzig = useCallback((f: (d: Project) => void) => onWijzig(project.id, f), [project.id, onWijzig]);
  const props: TabProps = { p: project, r, stam, wijzig, focus };

  const tabsRef = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const meet = () => {
      const el = tabsRef.current?.querySelector<HTMLElement>('a.actief');
      if (el) setIndicator({ x: el.offsetLeft, w: el.offsetWidth });
    };
    meet();
    window.addEventListener('resize', meet);
    return () => window.removeEventListener('resize', meet);
  }, [tab, r.meldingen.length]);

  const meta = [
    ['Opdrachtgever', project.opdrachtgever],
    ['PACO-nr', project.pacoProjectnr],
    ['Versie', project.versie],
  ].filter(([, v]) => v);

  return (
    <section className="pagina project">
      <header className="projectkop">
        <div className="projecttitel">
          <a href="#/" className="terug">
            Projecten
          </a>
          <h1>
            {project.naam || 'Naamloos project'}
            {project.gearchiveerd && <span className="pil">Gearchiveerd</span>}
          </h1>
          {meta.length > 0 && (
            <dl className="meta">
              {meta.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="projectacties">
          <a href={`#/p/${project.id}/controles`} className={`statuslabel ${r.aantalFouten ? 'fout' : 'ok'}`} key={r.aantalFouten ? 'f' : 'o'}>
            <span className="stip" aria-hidden />
            {r.aantalFouten ? `${r.aantalFouten} ${r.aantalFouten === 1 ? 'fout' : 'fouten'} op te lossen` : 'Geen meldingen'}
          </a>
          <button title="Project-back-up (JSON) downloaden" onClick={() => download(`${veiligeNaam(project.naam)}.json`, projectNaarJson(project, stam), 'application/json')}>
            <Icoon naam="download" /> JSON
          </button>
          <PdfKnop p={project} r={r} />
        </div>
        <div className="kerncijfers-balk">
          <div>
            <span>Uren</span>
            <b>{fmtUren(r.urenTotaal) || '0'}</b>
          </div>
          <div>
            <span>Honorarium</span>
            <b>{fmtEuro(r.budget.honorarium)}</b>
          </div>
          <div>
            <span>Incl. {fmtPct(project.kantooropslagPct)} kantooropslag</span>
            <b>{fmtEuro(r.budget.totaal)}</b>
          </div>
          <div title="Honorarium incl. kantooropslag − interne kosten (uren × kostprijs). Alleen intern.">
            <span>Marge</span>
            <b className={r.budget.marge < 0 ? 'negatief' : ''}>{r.budget.interneKosten ? fmtPct(r.budget.margePct) : '–'}</b>
            <small>{r.budget.interneKosten ? `${fmtEuro(r.budget.marge)}${r.budget.kostprijsCompleet ? '' : ' · kostprijs onvolledig'}` : 'geen kostprijs'}</small>
          </div>
          <div>
            <span>Looptijd</span>
            <b>{r.weken.length ? `${r.weken.length} weken` : '–'}</b>
            <small>{projectPeriode(r)}</small>
          </div>
        </div>
        <FaseStrip r={r} href={() => `#/p/${project.id}/project`} />
      </header>
      <nav className="tabs" ref={tabsRef} aria-label="Onderdelen van het project">
        {TABS.map((t, i) => (
          <Fragment key={t.id}>
            {i === 3 && <span className="tabscheiding" aria-hidden />}
            <a href={`#/p/${project.id}/${t.id}`} className={tab === t.id ? 'actief' : ''} aria-current={tab === t.id ? 'page' : undefined}>
              {t.label}
              {t.id === 'controles' && r.meldingen.length > 0 && <span className={`teller ${r.aantalFouten ? 'fout' : 'let'}`}>{r.meldingen.length}</span>}
            </a>
          </Fragment>
        ))}
        {indicator && <span className="tabindicator" style={{ transform: `translateX(${indicator.x}px)`, width: indicator.w }} aria-hidden />}
      </nav>
      <div className="tabinhoud" key={tab}>
        {tab === 'project' && <TabProject {...props} />}
        {tab === 'team' && <TabTeam {...props} />}
        {tab === 'inzet' && <TabInzet {...props} />}
        {tab === 'planning' && <Gantt {...props} />}
        {tab === 'bezetting' && <Bezetting {...props} />}
        {tab === 'budget' && <TabBudget {...props} />}
        {tab === 'facturatie' && <TabFacturatie {...props} />}
        {tab === 'paco' && <TabPaco {...props} />}
        {tab === 'controles' && <TabControles {...props} />}
      </div>
    </section>
  );
}
