import { useMemo } from 'react';
import type { Resultaat } from '../core/calc';
import { fmtDatum, jmd, MAANDEN_KORT } from '../core/dates';
import { fmtEuro, fmtUren } from './format';
import { faseKleur } from './TabProject';

/** Lokale datum van vandaag als dagnummer (UTC-dagen). */
function vandaagDag() {
  const d = new Date();
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/**
 * Tijdlijn van de fases: elk blok staat op zijn eigen start- en eindweek.
 * Overlappende fases krijgen een eigen baan. Klein = variant voor het projectoverzicht.
 */
export function FaseStrip({ r, klein = false, href }: { r: Resultaat; klein?: boolean; href?: (faseId: string) => string }) {
  const { blokken, banen, n, ticks, vandaagPct } = useMemo(() => {
    const n = r.weken.length;
    const actief = r.fases
      .map((fr, idx) => ({ fr, idx }))
      .filter(({ fr }) => fr.actief && fr.startWeek != null && fr.eindWeek != null)
      .sort((a, b) => a.fr.startWeek! - b.fr.startWeek!);
    const baanEind: number[] = [];
    const blokken = actief.map(({ fr, idx }) => {
      const start = Math.max(1, fr.startWeek!);
      let baan = baanEind.findIndex((e) => e < start);
      if (baan < 0) baan = baanEind.push(0) - 1;
      baanEind[baan] = fr.eindWeek!;
      return { fr, idx, baan, links: ((start - 1) / n) * 100, breed: ((fr.eindWeek! - start + 1) / n) * 100 };
    });
    // Ticks bij elk nieuw kwartaal (of elk jaar bij lange projecten)
    const stap = n > 130 ? 12 : 3;
    const ticks: { pct: number; label: string }[] = [];
    r.weken.forEach((w, i) => {
      if (i > 0 && r.weken[i - 1].maand === w.maand) return;
      if ((w.maand - 1) % stap !== 0 && i !== 0) return;
      ticks.push({ pct: (i / n) * 100, label: stap === 12 || w.maand === 1 || i === 0 ? `${MAANDEN_KORT[w.maand - 1]} ${w.jaar}` : MAANDEN_KORT[w.maand - 1] });
    });
    let vandaagPct: number | null = null;
    if (n && r.projectMaandag != null) {
      const d = (vandaagDag() - r.projectMaandag) / 7;
      if (d >= 0 && d <= n) vandaagPct = (d / n) * 100;
    }
    return { blokken, banen: Math.max(1, baanEind.length), n, ticks, vandaagPct };
  }, [r]);

  if (!n || !blokken.length) {
    return klein ? <div className="fasestrip leeg-strip klein" aria-hidden /> : null;
  }

  return (
    <div className={`fasestrip ${klein ? 'klein' : ''}`} style={{ ['--banen' as string]: banen }} role="img" aria-label={`Fases: ${blokken.map((b) => `${b.fr.fase.code} ${b.fr.periode}`).join(', ')}`}>
      <div className="fasestrip-spoor">
        {blokken.map((b, volgorde) => {
          const [bg, fg] = faseKleur(b.idx);
          const inhoud = (
            <>
              <span className="fs-code">{b.fr.fase.code}</span>
              {!klein && <span className="fs-naam">{b.fr.fase.naam}</span>}
            </>
          );
          const stijl = {
            left: `${b.links}%`,
            width: `${b.breed}%`,
            top: `calc(${b.baan} * (var(--baanhoogte) + 3px))`,
            background: bg,
            color: fg,
            animationDelay: `${120 + volgorde * 70}ms`,
          };
          const titel = `${b.fr.fase.code} – ${b.fr.fase.naam}\n${fmtDatum(b.fr.van)} t/m ${fmtDatum(b.fr.tm)} (week ${b.fr.startWeek}–${b.fr.eindWeek})\n${fmtUren(b.fr.uren)} uur, ${fmtEuro(b.fr.honorarium)}`;
          return href ? (
            <a key={b.fr.fase.id} className="fs-blok" style={stijl} title={titel} href={href(b.fr.fase.id)}>
              {inhoud}
            </a>
          ) : (
            <span key={b.fr.fase.id} className="fs-blok" style={stijl} title={titel}>
              {inhoud}
            </span>
          );
        })}
        {vandaagPct != null && (
          <span className="fs-vandaag" style={{ left: `${vandaagPct}%` }} title={`Vandaag: ${fmtDatum(vandaagDag())}`}>
            {!klein && <span>vandaag</span>}
          </span>
        )}
      </div>
      {!klein && (
        <div className="fasestrip-as">
          {ticks.map((t) => (
            <span key={t.pct} style={{ left: `${t.pct}%` }}>
              {t.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** 'jan 2027 – dec 2028' voor het hele project. */
export function projectPeriode(r: Resultaat): string {
  if (!r.weken.length) return '';
  const a = jmd(r.weken[0].maandag + 3);
  const b = jmd(r.weken[r.weken.length - 1].maandag + 3);
  return `${MAANDEN_KORT[a.maand - 1]} ${a.jaar} – ${MAANDEN_KORT[b.maand - 1]} ${b.jaar}`;
}
