// PDF-export: honorarium/budget + planning (Gantt) in A3 liggend (spec §9).
// Volledig in de browser, met vectortekst (selecteerbaar en scherp bij afdrukken).

import { jsPDF } from 'jspdf';
import { autoTable, type CellHookData, type RowInput } from 'jspdf-autotable';
import type { Resultaat } from './core/calc';
import { facturatieschema } from './core/facturatie';
import { dagNr, fmtDatum, isGeldigeDatum, MAANDEN_KORT } from './core/dates';
import type { Project } from './core/types';
import { fmtEuro, fmtEuro2, fmtPct, fmtUren } from './ui/format';
import { FASEKLEUREN } from './ui/faseKleuren';

export interface PdfOpties {
  budget: boolean;
  planning: boolean;
  /** Uurtarieven tonen (uitzetten voor een klantversie, spec §15 punt 4). */
  tarieven: boolean;
  /** Facturatieschema (termijnen op basis van de uren). */
  facturatie: boolean;
  /** Interne kostprijs en marge: alleen voor intern gebruik, standaard uit. */
  marge: boolean;
}

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const v = h.length === 4 ? h.slice(1).split('').map((c) => c + c).join('') : h.slice(1);
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};

// Kleuren gelijk aan de app (src/styles.css) en spec §8
const NAVY: RGB = [19, 41, 75];
const TEKST: RGB = [26, 35, 48];
const GRIJS: RGB = [79, 93, 110];
const GRIJS_LICHT: RGB = [123, 135, 150];
const LIJN: RGB = [221, 226, 233];
const KOP_LICHT: RGB = [242, 242, 242];
const KOP: RGB = [217, 217, 217];
const GEVULD: RGB = [218, 227, 243];
const ACCENT: RGB = [237, 125, 49];
const faseRGB = (i: number): [RGB, RGB] => {
  const [bg, fg] = FASEKLEUREN[i % FASEKLEUREN.length];
  return [hex(bg), hex(fg)];
};

// A3 liggend, millimeters
const B = 420;
const H = 297;
const M = 14; // marge
const INHOUD_TOP = 30;
const INHOUD_ONDER = H - 16;

const maandLabel = (ms: number) => `${MAANDEN_KORT[(ms % 100) - 1]} ${Math.floor(ms / 100)}`;
const datum = (iso: string | null | undefined) => (isGeldigeDatum(iso) ? fmtDatum(dagNr(iso)) : '');

/** `extra.nu` en `extra.comprimeer` zijn er voor tests (vaste datum, leesbare tekst in de PDF). */
export function maakPdf(p: Project, r: Resultaat, opties: PdfOpties, extra: { nu?: Date; comprimeer?: boolean } = {}): jsPDF {
  const nu = extra.nu ?? new Date();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3', compress: extra.comprimeer ?? true });
  doc.setProperties({
    title: `Uren- en honorariumplanning – ${p.naam}`,
    subject: 'Uren- en honorariumplanning',
    creator: 'Fee-Resourceplanner',
  });
  doc.setFont('helvetica', 'normal');
  doc.setLineHeightFactor(1.2);
  const kopteksten: string[] = []; // per pagina: titel in de kopregel
  let eerstePagina = true;
  const nieuwePagina = (titel: string) => {
    if (!eerstePagina) doc.addPage('a3', 'landscape');
    eerstePagina = false;
    kopteksten[doc.getNumberOfPages()] = titel;
  };
  /** Voor pagina's die autoTable zelf toevoegt: zelfde titel als de vorige pagina. */
  const vervolgTitel = (titel: string) => {
    const n = doc.getNumberOfPages();
    if (kopteksten[n] == null) kopteksten[n] = `${titel} (vervolg)`;
  };

  if (opties.budget) {
    nieuwePagina('Honorarium');
    paginaSamenvatting(doc, p, r, opties);
    nieuwePagina('Team en uren per fase');
    paginaRolFase(doc, p, r, opties);
    nieuwePagina('Uren en honorarium per maand');
    paginaMaanden(doc, p, r, opties, nieuwePagina);
  }
  if (opties.marge) {
    nieuwePagina('Kostprijs en marge – intern');
    paginaMarge(doc, p, r, vervolgTitel);
  }
  if (opties.facturatie) {
    nieuwePagina('Facturatieschema');
    paginaFacturatie(doc, p, r, vervolgTitel);
  }
  if (opties.planning) {
    planning(doc, p, r, nieuwePagina);
  }
  if (eerstePagina) {
    nieuwePagina('');
    tekst(doc, 'Niets geselecteerd om te exporteren.', M, 50, 12, GRIJS);
  }

  // Kop- en voetregel op elke pagina (pas nu is het totaal aantal pagina's bekend)
  const totaal = doc.getNumberOfPages();
  for (let i = 1; i <= totaal; i++) {
    doc.setPage(i);
    kopregel(doc, p, kopteksten[i] ?? '');
    voetregel(doc, p, i, totaal, nu);
  }
  return doc;
}

// ---------------------------------------------------------------- hulp

function tekst(doc: jsPDF, s: string, x: number, y: number, pt: number, kleur: RGB = TEKST, opt: { stijl?: 'normal' | 'bold'; uitlijn?: 'left' | 'right' | 'center'; max?: number } = {}) {
  doc.setFont('helvetica', opt.stijl ?? 'normal');
  doc.setFontSize(pt);
  doc.setTextColor(...kleur);
  let t = s;
  if (opt.max) {
    while (t.length > 1 && doc.getTextWidth(t) > opt.max) t = t.slice(0, -1);
    if (t !== s) t = t.slice(0, -1) + '…';
  }
  doc.text(t, x, y, { align: opt.uitlijn ?? 'left', baseline: 'alphabetic' });
}

function lijn(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, kleur: RGB = LIJN, dikte = 0.2) {
  doc.setDrawColor(...kleur);
  doc.setLineWidth(dikte);
  doc.line(x1, y1, x2, y2);
}

function vak(doc: jsPDF, x: number, y: number, w: number, h: number, kleur: RGB) {
  doc.setFillColor(...kleur);
  doc.rect(x, y, w, h, 'F');
}

function sectietitel(doc: jsPDF, s: string, y: number, x = M) {
  tekst(doc, s, x, y, 13, NAVY, { stijl: 'bold' });
  return y + 4;
}

function kopregel(doc: jsPDF, p: Project, titel: string) {
  // Merkteken: vier fasebalkjes, gelijk aan de app
  const mx = M;
  const my = 10.2;
  const balkjes: [number, number, string][] = [
    [0, 0.55, '#ED7D31'],
    [0.3, 0.8, '#E278B0'],
    [0.15, 0.6, '#8CCEBB'],
    [0, 1, '#FFD966'],
  ];
  balkjes.forEach(([links, breed, kleur], i) => {
    doc.setFillColor(...hex(kleur));
    doc.roundedRect(mx + links * 8, my + i * 1.7, breed * 8, 1.1, 0.3, 0.3, 'F');
  });
  tekst(doc, 'Uren- en honorariumplanning', M + 11, 13.4, 10, NAVY, { stijl: 'bold' });
  tekst(doc, 'Drees & Sommer Nederland', M + 11, 17.2, 8, GRIJS_LICHT);
  if (titel) tekst(doc, titel, B / 2, 14.6, 10, GRIJS, { uitlijn: 'center' });
  tekst(doc, p.naam || 'Naamloos project', B - M, 13.4, 10, TEKST, { stijl: 'bold', uitlijn: 'right', max: 140 });
  const sub = [p.pacoProjectnr, p.versie].filter(Boolean).join('   ');
  if (sub) tekst(doc, sub, B - M, 17.2, 8, GRIJS_LICHT, { uitlijn: 'right' });
  lijn(doc, M, 21, B - M, 21, NAVY, 0.5);
}

function voetregel(doc: jsPDF, p: Project, nr: number, totaal: number, nu: Date) {
  lijn(doc, M, H - 11, B - M, H - 11);
  const d = `${String(nu.getDate()).padStart(2, '0')}-${String(nu.getMonth() + 1).padStart(2, '0')}-${nu.getFullYear()}`;
  tekst(doc, `Gemaakt op ${d}. Bedragen in euro, excl. btw. Weken en maanden volgens ISO 8601.`, M, H - 6.5, 7.5, GRIJS_LICHT);
  if (p.opgesteldDoor) tekst(doc, `Opgesteld door ${p.opgesteldDoor}`, B / 2, H - 6.5, 7.5, GRIJS_LICHT, { uitlijn: 'center' });
  tekst(doc, `Pagina ${nr} van ${totaal}`, B - M, H - 6.5, 7.5, GRIJS, { uitlijn: 'right' });
}

/** Gemeenschappelijke tabelopmaak. */
function tabelStijl(startY: number, extra: Partial<Parameters<typeof autoTable>[1]> = {}): Parameters<typeof autoTable>[1] {
  return {
    startY,
    margin: { left: M, right: M, top: INHOUD_TOP, bottom: H - INHOUD_ONDER + 2 },
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9, textColor: TEKST, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, lineColor: LIJN, lineWidth: { bottom: 0.15 } as never, overflow: 'ellipsize', valign: 'middle' },
    headStyles: { fontStyle: 'bold', textColor: GRIJS, fontSize: 8, lineColor: NAVY, lineWidth: { bottom: 0.5 } as never },
    footStyles: { fontStyle: 'bold', textColor: NAVY, lineColor: NAVY, lineWidth: { top: 0.5 } as never },
    showHead: 'everyPage',
    showFoot: 'lastPage',
    ...extra,
  };
}

const naTabel = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

// ---------------------------------------------------------------- pagina 1

function paginaSamenvatting(doc: jsPDF, p: Project, r: Resultaat, opties: PdfOpties) {
  const b = r.budget;
  let y = 38;
  tekst(doc, p.naam || 'Naamloos project', M, y, 26, NAVY, { stijl: 'bold', max: B - 2 * M });
  y += 8;
  if (p.opdrachtgever) {
    tekst(doc, p.opdrachtgever, M, y, 13, GRIJS);
    y += 4;
  }

  // Projectgegevens
  y += 5;
  const looptijd = r.weken.length ? `${r.weken.length} weken` : '';
  const periode = r.weken.length ? `${maandLabel(r.weken[0].maandsleutel)} – ${maandLabel(r.weken[r.weken.length - 1].maandsleutel)}` : '';
  const gegevens: [string, string][] = (
    [
      ['PACO-projectnummer', p.pacoProjectnr ?? ''],
      ['Versie / status', p.versie ?? ''],
      ['Offertedatum', datum(p.offertedatum)],
      ['Startdatum', datum(p.startdatum)],
      ['Looptijd', looptijd && `${looptijd}, ${periode}`],
      ['Opgesteld door', p.opgesteldDoor ?? ''],
    ] as [string, string][]
  ).filter(([, v]) => v);
  const kolB = 64;
  gegevens.forEach(([k, v], i) => {
    const x = M + i * kolB;
    tekst(doc, k, x, y, 8, GRIJS_LICHT);
    tekst(doc, v, x, y + 4.6, 10, TEKST, { max: kolB - 4 });
  });
  y += 12;

  // Kerncijfers
  lijn(doc, M, y, B - M, y);
  y += 4;
  const cijfers: [string, string, string?][] = [
    ['Uren', fmtUren(b.uren) || '0'],
    ['Honorarium', fmtEuro(b.honorarium), 'excl. kantooropslag'],
    [`Kantooropslag ${fmtPct(p.kantooropslagPct)}`, fmtEuro2(b.kantooropslag)],
    ['Totaal incl. opslag', fmtEuro2(b.totaal)],
  ];
  if (b.vastePrijs != null) cijfers.push(['Aangeboden vaste prijs', fmtEuro2(b.vastePrijs), `verschil ${fmtEuro2(b.verschil)}`]);
  if (opties.tarieven && b.gemTarief != null) cijfers.push(['Gemiddeld uurtarief', fmtEuro2(b.gemTarief), 'excl. opslag']);
  const cw = (B - 2 * M) / cijfers.length;
  cijfers.forEach(([k, v, sub], i) => {
    const x = M + i * cw;
    if (i > 0) lijn(doc, x - 3, y, x - 3, y + 15);
    tekst(doc, k, x, y + 3, 8.5, GRIJS);
    tekst(doc, v, x, y + 10.5, 17, i === 3 ? NAVY : TEKST, { stijl: 'bold' });
    if (sub) tekst(doc, sub, x, y + 14.8, 7.5, GRIJS_LICHT);
  });
  y += 20;
  lijn(doc, M, y, B - M, y);

  // Fasebalk
  y += 9;
  y = tijdlijn(doc, r, M, y, B - 2 * M);

  // Honorarium per fase + vaste prijs
  y += 8;
  sectietitel(doc, 'Honorarium per fase', y);
  const breedte = 262;
  const rijen: RowInput[] = b.perFase.map((x) => {
    const fr = r.fases[x.faseIdx];
    return [fr.fase.code, fr.fase.naam, fr.periode, fr.startWeek != null ? `${fr.startWeek}–${fr.eindWeek}` : '', fmtUren(x.uren), fmtEuro(x.honorarium), fmtPct(x.pct), fmtEuro2(x.opslag), fmtEuro2(x.totaal)];
  });
  autoTable(
    doc,
    tabelStijl(y + 3, {
      tableWidth: breedte,
      head: [['Code', 'Fase', 'Periode', 'Weken', 'Uren', 'Honorarium', '%', 'Kantooropslag', 'Totaal incl. opslag']],
      body: rijen,
      foot: [['', 'Totaal', '', '', fmtUren(b.uren), fmtEuro(b.honorarium), b.honorarium ? '100%' : '', fmtEuro2(b.kantooropslag), fmtEuro2(b.totaal)]],
      columnStyles: {
        0: { cellWidth: 16, fontStyle: 'bold', halign: 'center' },
        1: { cellWidth: 58 },
        2: { cellWidth: 46 },
        3: { cellWidth: 18, halign: 'right' },
        4: { cellWidth: 18, halign: 'right' },
        5: { cellWidth: 26, halign: 'right' },
        6: { cellWidth: 16, halign: 'right' },
        7: { cellWidth: 28, halign: 'right' },
        8: { halign: 'right' },
      },
      didParseCell: (d: CellHookData) => {
        if (d.section === 'head' && d.column.index >= 3) d.cell.styles.halign = d.column.index === 0 ? 'center' : 'right';
        if (d.section === 'foot' && d.column.index >= 3) d.cell.styles.halign = 'right';
        if (d.section === 'body' && d.column.index === 0) {
          const [bg, fg] = faseRGB(b.perFase[d.row.index].faseIdx);
          d.cell.styles.fillColor = bg;
          d.cell.styles.textColor = fg;
        }
      },
    }),
  );

  // Vaste prijs-blok rechts naast de tabel
  const vx = M + breedte + 12;
  const vw = B - M - vx;
  let vy = y;
  tekst(doc, 'Vaste prijs', vx, vy, 13, NAVY, { stijl: 'bold' });
  vy += 7;
  const regels: [string, string, boolean?, boolean?][] = [
    [`Berekend incl. kantooropslag (${fmtPct(p.kantooropslagPct)})`, fmtEuro2(b.totaal), true],
    ['Aangeboden vaste prijs', b.vastePrijs != null ? fmtEuro2(b.vastePrijs) : 'niet ingevuld'],
    // Geel gemarkeerd bij een verschil van € 1 of meer, net als op tab Budget
    ['Verschil vaste prijs – berekend', b.verschil != null ? fmtEuro2(b.verschil) : '', false, b.verschil != null && Math.abs(b.verschil) >= 1],
  ];
  if (opties.tarieven) {
    regels.push(['Gemiddeld uurtarief (excl. opslag)', fmtEuro2(b.gemTarief)]);
    regels.push(['Gemiddeld uurtarief o.b.v. vaste prijs', fmtEuro2(b.gemTariefVastePrijs)]);
  }
  for (const [k, v, vet, let_] of regels) {
    if (let_) vak(doc, vx, vy - 0.4, vw, 7.2, hex('#ffeb9c'));
    tekst(doc, k, vx + (let_ ? 1.5 : 0), vy + 4, 9, let_ ? hex('#9c5700') : GRIJS, { max: vw - 34 });
    tekst(doc, v || '–', vx + vw - (let_ ? 1.5 : 0), vy + 4, 9.5, let_ ? hex('#9c5700') : vet ? NAVY : TEKST, { stijl: vet || let_ ? 'bold' : 'normal', uitlijn: 'right' });
    lijn(doc, vx, vy + 6.8, vx + vw, vy + 6.8);
    vy += 7.6;
  }
  tekst(doc, 'Termijnen per fase: gebruik de kolom Totaal incl. opslag (of % × vaste prijs).', vx, vy + 5, 7.5, GRIJS_LICHT, { max: vw });
}

/** Fasebalk: blokken op hun weken, met eigen baan bij overlap. Geeft de y onder de as terug. */
function tijdlijn(doc: jsPDF, r: Resultaat, x: number, y: number, w: number): number {
  const n = r.weken.length;
  const actief = r.fases
    .map((fr, idx) => ({ fr, idx }))
    .filter(({ fr }) => fr.actief && fr.startWeek != null && fr.eindWeek != null)
    .sort((a, b) => a.fr.startWeek! - b.fr.startWeek!);
  if (!n || !actief.length) {
    tekst(doc, 'Nog geen fases met startdatum en duur.', x, y + 4, 9, GRIJS_LICHT);
    return y + 8;
  }
  const bh = 7;
  const baanEind: number[] = [];
  const blokken = actief.map(({ fr, idx }) => {
    const s = Math.max(1, fr.startWeek!);
    let baan = baanEind.findIndex((e) => e < s);
    if (baan < 0) baan = baanEind.push(0) - 1;
    baanEind[baan] = fr.eindWeek!;
    return { fr, idx, baan, s };
  });
  const hoogte = baanEind.length * (bh + 1.2) - 1.2;
  // Maandraster
  r.weken.forEach((wk, i) => {
    if (i > 0 && r.weken[i - 1].maandsleutel !== wk.maandsleutel) {
      const lx = x + (i / n) * w;
      lijn(doc, lx, y - 1, lx, y + hoogte + 1, wk.maand === 1 ? [190, 198, 210] : [236, 239, 243], wk.maand === 1 ? 0.3 : 0.2);
    }
  });
  for (const bl of blokken) {
    const bx = x + ((bl.s - 1) / n) * w;
    const bw = ((bl.fr.eindWeek! - bl.s + 1) / n) * w;
    const by = y + bl.baan * (bh + 1.2);
    const [bg, fg] = faseRGB(bl.idx);
    doc.setFillColor(...bg);
    doc.roundedRect(bx, by, Math.max(bw - 0.4, 0.8), bh, 0.8, 0.8, 'F');
    const label = bw > 30 ? `${bl.fr.fase.code}  ${bl.fr.fase.naam}` : bl.fr.fase.code;
    if (bw > 7) tekst(doc, label, bx + 2, by + 4.7, 8, fg, { stijl: 'bold', max: bw - 3 });
  }
  // As: maanden (kwartalen bij lange projecten)
  const ay = y + hoogte + 5;
  const stap = n > 130 ? 6 : n > 60 ? 3 : 1;
  r.weken.forEach((wk, i) => {
    if (i > 0 && r.weken[i - 1].maandsleutel === wk.maandsleutel) return;
    if (i !== 0 && (wk.maand - 1) % stap !== 0) return;
    const lx = x + (i / n) * w;
    const label = wk.maand === 1 || i === 0 ? `${MAANDEN_KORT[wk.maand - 1]} ${wk.jaar}` : MAANDEN_KORT[wk.maand - 1];
    tekst(doc, label, lx + 0.8, ay, 7, wk.maand === 1 || i === 0 ? GRIJS : GRIJS_LICHT, { stijl: wk.maand === 1 ? 'bold' : 'normal' });
  });
  return ay + 2;
}

// ---------------------------------------------------------------- pagina 2

function paginaRolFase(doc: jsPDF, p: Project, r: Resultaat, opties: PdfOpties) {
  const b = r.budget;
  let y = 38;
  y = sectietitel(doc, 'Uren per rol en fase', y);
  const fases = b.perFase.map((x) => x.faseIdx);
  const head = ['Rol', 'Medewerker', 'Functie', ...(opties.tarieven ? ['Tarief'] : []), ...fases.map((fi) => r.fases[fi].fase.code), 'Totaal uren', 'Honorarium'];
  const body: RowInput[] = r.team
    .filter((t) => t.lid.rolNaam)
    .map((t) => {
      const ti = r.team.indexOf(t);
      return [
        t.lid.rolNaam,
        `${t.medewerker?.naam ?? ''}${t.soort === 'Extern' ? ' (extern)' : ''}`,
        t.soort === 'Extern' ? t.medewerker?.bedrijf || t.functie : t.functie,
        ...(opties.tarieven ? [t.projecttarief ? fmtEuro(t.projecttarief) : ''] : []),
        ...fases.map((fi) => fmtUren(b.rolFaseUren[ti][fi], true)),
        fmtUren(t.urenTotaal, true),
        t.honorarium ? fmtEuro(t.honorarium) : '',
      ];
    });
  const foot = ['Totaal', '', '', ...(opties.tarieven ? [''] : []), ...fases.map((fi) => fmtUren(r.fases[fi].uren, true)), fmtUren(b.uren), fmtEuro(b.honorarium)];
  const eersteGetal = opties.tarieven ? 3 : 3;
  autoTable(
    doc,
    tabelStijl(y + 2, {
      head: [head],
      body,
      foot: [foot],
      columnStyles: { 0: { cellWidth: 52 }, 1: { cellWidth: 52 }, 2: { cellWidth: 52 } },
      didParseCell: (d: CellHookData) => {
        if (d.column.index >= eersteGetal) d.cell.styles.halign = 'right';
        if (d.column.index === head.length - 2 && d.section !== 'head') d.cell.styles.fontStyle = 'bold';
        // Fasekolommen: gekleurde kop
        const fk = d.column.index - (opties.tarieven ? 4 : 3);
        if (d.section === 'head' && fk >= 0 && fk < fases.length) {
          const [bg, fg] = faseRGB(fases[fk]);
          d.cell.styles.fillColor = bg;
          d.cell.styles.textColor = fg;
          d.cell.styles.halign = 'center';
        }
      },
    }),
  );
  y = naTabel(doc) + 12;

  // Teamoverzicht met tarieven per jaar
  if (opties.tarieven && y < INHOUD_ONDER - 40) {
    y = sectietitel(doc, 'Tarieven', y);
    const jaren = [...new Set(r.team.flatMap((t) => t.jaren))].sort();
    const ind = (j: number) => (p.indexatieAan ? Math.pow(1 + p.indexatiePct, j - p.basisjaarTarieven) : 1);
    autoTable(
      doc,
      tabelStijl(y + 2, {
        tableWidth: 150 + jaren.length * 44,
        head: [['Rol', 'Tariefsleutel', 'Basistarief ' + p.basisjaarTarieven, ...jaren.map((j) => `Uren ${j}`), ...jaren.map((j) => `Tarief ${j}`), 'Projecttarief']],
        body: r.team
          .filter((t) => t.lid.rolNaam)
          .map((t) => [
            t.lid.rolNaam,
            t.tariefsleutel,
            t.basistarief ? fmtEuro2(t.basistarief) : t.lid.tariefHandmatig ? 'handmatig' : '',
            ...jaren.map((j) => fmtUren(t.urenPerJaar[j] ?? 0, true)),
            ...jaren.map((j) => (t.basistarief ? fmtEuro2(t.basistarief * ind(j)) : '')),
            t.projecttarief ? fmtEuro(t.projecttarief) : '',
          ]),
        columnStyles: { 0: { cellWidth: 52 } },
        didParseCell: (d: CellHookData) => {
          if (d.column.index >= 2) d.cell.styles.halign = 'right';
        },
      }),
    );
    y = naTabel(doc) + 5;
    tekst(
      doc,
      `Projecttarief = gewogen gemiddelde van het geïndexeerde tarief per jaar over de geplande uren, naar boven afgerond. Indexatie ${p.indexatieAan ? fmtPct(p.indexatiePct) + ' per jaar' : 'uit'}, basisjaar ${p.basisjaarTarieven}.`,
      M,
      y,
      7.5,
      GRIJS_LICHT,
    );
  }
}

// ---------------------------------------------------------------- pagina 3

function paginaMaanden(doc: jsPDF, _p: Project, r: Resultaat, opties: PdfOpties, nieuwePagina: (t: string) => void) {
  const b = r.budget;
  // Maximaal 18 maanden per tabel, verdeeld over gelijke blokken (24 → 12 + 12)
  const PER_BLOK = Math.ceil(b.maanden.length / Math.max(1, Math.ceil(b.maanden.length / 18)));
  const team = r.team.map((t, i) => ({ t, i })).filter(({ t }) => t.lid.rolNaam);
  const totaalUren = b.maanden.map((_, j) => b.rolMaandUren.reduce((s, rij) => s + (rij[j] ?? 0), 0));
  const totaalBedrag = b.maanden.map((_, j) => b.rolMaandBedrag.reduce((s, rij) => s + (rij[j] ?? 0), 0));
  let cum = 0;
  const cumBedrag = totaalBedrag.map((x) => (cum += x));

  let y = 38;
  const ruimte = (nodig: number) => {
    if (y + nodig > INHOUD_ONDER) {
      nieuwePagina('Uren en honorarium per maand');
      y = 38;
    }
  };
  const blok = (titel: string, rijen: (j0: number, j1: number) => { body: RowInput[]; foot?: RowInput[] }, nodig: number) => {
    for (let j0 = 0; j0 < b.maanden.length; j0 += PER_BLOK) {
      const j1 = Math.min(b.maanden.length, j0 + PER_BLOK);
      ruimte(nodig);
      const t = b.maanden.length > PER_BLOK ? `${titel} (${maandLabel(b.maanden[j0])} – ${maandLabel(b.maanden[j1 - 1])})` : titel;
      sectietitel(doc, t, y);
      const { body, foot } = rijen(j0, j1);
      autoTable(
        doc,
        tabelStijl(y + 3, {
          head: [['', ...b.maanden.slice(j0, j1).map(maandLabel)]],
          body,
          foot,
          styles: { font: 'helvetica', fontSize: 8, textColor: TEKST, cellPadding: { top: 1.5, bottom: 1.5, left: 1.5, right: 1.5 }, lineColor: LIJN, lineWidth: { bottom: 0.15 } as never, overflow: 'ellipsize', valign: 'middle' },
          headStyles: { fontStyle: 'bold', textColor: GRIJS, fontSize: 7.5, lineColor: NAVY, lineWidth: { bottom: 0.5 } as never },
          columnStyles: { 0: { cellWidth: 52 } },
          didParseCell: (d: CellHookData) => {
            if (d.column.index > 0) d.cell.styles.halign = 'right';
            if (d.section === 'body' && String(d.row.raw && (d.row.raw as string[])[0]).startsWith('Cumulatief')) {
              d.cell.styles.textColor = GRIJS;
              d.cell.styles.fontStyle = 'italic';
            }
          },
        }),
      );
      y = naTabel(doc) + 10;
    }
  };

  if (!b.maanden.length) {
    tekst(doc, 'Nog geen uren gepland.', M, y + 4, 10, GRIJS_LICHT);
    return;
  }

  blok(
    'Uren per rol per maand',
    (j0, j1) => ({
      body: team.map(({ t, i }) => [t.lid.rolNaam, ...b.rolMaandUren[i].slice(j0, j1).map((x) => fmtUren(x, true))]),
      foot: [['Totaal', ...totaalUren.slice(j0, j1).map((x) => fmtUren(x, true))]],
    }),
    20 + team.length * 6,
  );
  blok(
    'Honorarium per maand (excl. opslag)',
    (j0, j1) => ({
      body: [
        ...(opties.tarieven ? team.map(({ t, i }) => [t.lid.rolNaam, ...b.rolMaandBedrag[i].slice(j0, j1).map((x) => (x ? fmtEuro(x) : ''))]) : []),
        ['Cumulatief', ...cumBedrag.slice(j0, j1).map((x) => fmtEuro(x))],
      ],
      foot: [['Totaal', ...totaalBedrag.slice(j0, j1).map((x) => (x ? fmtEuro(x) : ''))]],
    }),
    26 + (opties.tarieven ? team.length * 6 : 0),
  );
}

// ---------------------------------------------------------------- planning

interface GanttRij {
  soort: 'totaal' | 'fase' | 'activiteit';
  label: string;
  code: string;
  wie: string;
  uren: number;
  kosten: number;
  perWeek: number[];
  faseIdx: number;
  /** Weken (0-based, t/m) waarin de rij iets toont; null = altijd. */
  van: number | null;
  tm: number | null;
}

function planning(doc: jsPDF, p: Project, r: Resultaat, nieuwePagina: (t: string) => void) {
  const n = r.weken.length;
  if (!n) {
    nieuwePagina('Planning');
    tekst(doc, 'Nog geen planning: vul een startdatum en fases in.', M, 40, 11, GRIJS_LICHT);
    return;
  }
  const rijen: GanttRij[] = [{ soort: 'totaal', label: 'Totaal per week', code: '', wie: '', uren: r.urenTotaal, kosten: r.kostenTotaal, perWeek: r.totaalPerWeek, faseIdx: -1, van: null, tm: null }];
  r.fases.forEach((fr, fi) => {
    if (!fr.actief || fr.startWeek == null) return;
    rijen.push({ soort: 'fase', label: fr.label, code: fr.fase.code, wie: '', uren: fr.uren, kosten: fr.honorarium, perWeek: fr.perWeek, faseIdx: fi, van: fr.startWeek - 1, tm: (fr.eindWeek ?? fr.startWeek) - 1 });
    for (const rr of r.regels) {
      if (!rr.actief || rr.faseIdx !== fi) continue;
      rijen.push({
        soort: 'activiteit',
        label: rr.regel.activiteit || '(geen omschrijving)',
        code: fr.fase.code,
        wie: p.team[rr.teamIdx]?.rolNaam ?? '',
        uren: rr.urenTotaal,
        kosten: rr.kosten,
        perWeek: rr.perWeek,
        faseIdx: fi,
        van: fr.startWeek - 1,
        tm: (fr.eindWeek ?? fr.startWeek) - 1,
      });
    }
  });

  // Kolommen links
  const kol = { label: 84, code: 12, wie: 40, uren: 15, kosten: 22 };
  const links = kol.label + kol.code + kol.wie + kol.uren + kol.kosten;
  const weekRuimte = B - 2 * M - links;
  const PER_PAGINA = 52;
  const kopH = 5;
  const rijH = 5;
  const gridTop = INHOUD_TOP + 8;
  const rijenPerPagina = Math.floor((INHOUD_ONDER - 6 - gridTop - 4 * kopH - 1) / rijH);

  for (let w0 = 0; w0 < n; w0 += PER_PAGINA) {
    const w1 = Math.min(n, w0 + PER_PAGINA);
    const aantal = w1 - w0;
    const cw = Math.min(8, weekRuimte / aantal);
    const gridB = links + cw * aantal;
    const x0 = M;
    const xw = x0 + links;

    // Totaalrij altijd bovenaan elke pagina; overige rijen pagineren
    // Alleen fases (met activiteiten) die in deze weken vallen
    const rest = rijen.slice(1).filter((x) => x.van == null || x.tm == null || (x.van < w1 && x.tm >= w0));
    const perPag = rijenPerPagina - 1;
    const stukken = Math.max(1, Math.ceil(rest.length / perPag));
    for (let s = 0; s < stukken; s++) {
      const deel = [rijen[0], ...rest.slice(s * perPag, (s + 1) * perPag)];
      const periode = `${maandLabel(r.weken[w0].maandsleutel)} – ${maandLabel(r.weken[w1 - 1].maandsleutel)}`;
      nieuwePagina(`Planning, weken ${w0 + 1}–${w1} (${periode})${stukken > 1 ? `, deel ${s + 1} van ${stukken}` : ''}`);
      let y = gridTop;

      // Kopregels: Jaar, Maand, Week, kolomkoppen
      vak(doc, x0, y, gridB, kopH * 2, KOP_LICHT);
      vak(doc, x0, y + kopH * 2, gridB, kopH * 2, KOP);
      tekst(doc, 'Jaar', x0 + kol.label - 2, y + 3.5, 7, GRIJS, { uitlijn: 'right' });
      tekst(doc, 'Maand', x0 + kol.label - 2, y + kopH + 3.5, 7, GRIJS, { uitlijn: 'right' });
      tekst(doc, 'Week', x0 + kol.label - 2, y + 2 * kopH + 3.5, 7, GRIJS, { uitlijn: 'right' });
      for (let w = w0; w < w1; w++) {
        const wk = r.weken[w];
        const x = xw + (w - w0) * cw;
        const nieuwJaar = w === w0 || r.weken[w - 1].jaar !== wk.jaar;
        const nieuweMaand = w === w0 || r.weken[w - 1].maandsleutel !== wk.maandsleutel;
        if (nieuwJaar) tekst(doc, String(wk.jaar), x + 0.6, y + 3.5, 7, TEKST, { stijl: 'bold' });
        if (nieuweMaand) tekst(doc, MAANDEN_KORT[wk.maand - 1], x + 0.6, y + kopH + 3.5, 7, GRIJS);
        tekst(doc, String(wk.isoWeek), x + cw / 2, y + 2 * kopH + 3.5, 6.5, wk.factor < 1 ? ACCENT : GRIJS, { uitlijn: 'center' });
      }
      const ky = y + 3 * kopH + 3.6;
      tekst(doc, 'Fase / activiteit', x0 + 1.5, ky, 7.5, TEKST, { stijl: 'bold' });
      tekst(doc, 'Code', x0 + kol.label + 1, ky, 7.5, TEKST, { stijl: 'bold' });
      tekst(doc, 'Wie', x0 + kol.label + kol.code + 1, ky, 7.5, TEKST, { stijl: 'bold' });
      tekst(doc, 'Uren', x0 + kol.label + kol.code + kol.wie + kol.uren - 1.5, ky, 7.5, TEKST, { stijl: 'bold', uitlijn: 'right' });
      tekst(doc, 'Kosten', x0 + links - 1.5, ky, 7.5, TEKST, { stijl: 'bold', uitlijn: 'right' });
      y += 4 * kopH;
      lijn(doc, x0, y, x0 + gridB, y, [0, 0, 0], 0.35);

      // Rijen
      const yStart = y;
      for (const rij of deel) {
        let bg: RGB | null = null;
        let fg: RGB = TEKST;
        let vet = false;
        if (rij.soort === 'totaal') {
          bg = KOP_LICHT;
          vet = true;
        } else if (rij.soort === 'fase') {
          [bg, fg] = faseRGB(rij.faseIdx);
          vet = true;
        }
        if (bg) vak(doc, x0, y, gridB, rijH, bg);
        const ty = y + 3.5;
        const inspring = rij.soort === 'activiteit' ? 4 : 1.5;
        const st = vet ? 'bold' : 'normal';
        tekst(doc, rij.label, x0 + inspring, ty, 7.5, fg, { stijl: st, max: kol.label - inspring - 1 });
        tekst(doc, rij.code, x0 + kol.label + 1, ty, 7.5, fg, { stijl: st });
        tekst(doc, rij.wie, x0 + kol.label + kol.code + 1, ty, 7.5, fg, { stijl: st, max: kol.wie - 2 });
        tekst(doc, fmtUren(rij.uren), x0 + kol.label + kol.code + kol.wie + kol.uren - 1.5, ty, 7.5, fg, { stijl: st, uitlijn: 'right' });
        tekst(doc, fmtEuro(rij.kosten), x0 + links - 1.5, ty, 7.5, fg, { stijl: st, uitlijn: 'right' });
        for (let w = w0; w < w1; w++) {
          const u = rij.perWeek[w] ?? 0;
          if (!u) continue;
          const x = xw + (w - w0) * cw;
          if (rij.soort === 'activiteit') vak(doc, x, y, cw, rijH, GEVULD);
          tekst(doc, fmtUren(u), x + cw / 2, ty, cw < 5 ? 5.6 : 6.5, fg, { stijl: st, uitlijn: 'center' });
        }
        if (rij.soort === 'activiteit') lijn(doc, x0, y + rijH, x0 + gridB, y + rijH, [228, 228, 228], 0.15);
        if (rij.soort === 'totaal') lijn(doc, x0, y + rijH, x0 + gridB, y + rijH, [154, 154, 154], 0.25);
        y += rijH;
      }
      // Maandgrenzen en scheiding linkerkolommen
      for (let w = w0 + 1; w < w1; w++) {
        if (r.weken[w - 1].maandsleutel !== r.weken[w].maandsleutel) {
          const x = xw + (w - w0) * cw;
          lijn(doc, x, gridTop + kopH, x, y, [138, 138, 138], 0.2);
        }
      }
      lijn(doc, xw, gridTop, xw, y, [195, 203, 214], 0.3);
      doc.setDrawColor(...LIJN);
      doc.setLineWidth(0.2);
      doc.rect(x0, gridTop, gridB, y - gridTop, 'S');
      void yStart;

      // Legenda
      const ly = y + 6;
      vak(doc, x0, ly - 2.6, 4, 3, GEVULD);
      tekst(doc, 'Geplande uren per week', x0 + 5.5, ly, 7, GRIJS);
      tekst(doc, 'Oranje weeknummer = week met feestdag of minder beschikbaarheid', x0 + 45, ly, 7, GRIJS);
    }
  }
}

// ---------------------------------------------------------------- kostprijs en marge

function paginaMarge(doc: jsPDF, p: Project, r: Resultaat, vervolg: (t: string) => void) {
  const b = r.budget;
  let y = 38;
  tekst(doc, 'Kostprijs en marge', M, y, 20, NAVY, { stijl: 'bold' });
  tekst(doc, 'INTERN – niet voor de opdrachtgever', M, y + 7, 9, hex('#9c0006'), { stijl: 'bold' });
  y += 16;
  const cijfers: [string, string, string?][] = [
    ['Omzet incl. kantooropslag', fmtEuro2(b.totaal)],
    ['Interne kosten', fmtEuro2(b.interneKosten), b.gemKostprijs != null ? `gem. ${fmtEuro2(b.gemKostprijs)} per uur` : ''],
    ['Marge berekend', fmtEuro2(b.marge), fmtPct(b.margePct)],
  ];
  if (b.margeVastePrijs != null) cijfers.push(['Marge o.b.v. vaste prijs', fmtEuro2(b.margeVastePrijs), fmtPct(b.margePctVastePrijs)]);
  const cw = (B - 2 * M) / 4;
  lijn(doc, M, y, B - M, y);
  cijfers.forEach(([k, v, sub], i) => {
    const x = M + i * cw;
    if (i > 0) lijn(doc, x - 3, y + 2, x - 3, y + 17);
    tekst(doc, k, x, y + 5, 8.5, GRIJS);
    tekst(doc, v, x, y + 12.5, 17, i >= 2 ? NAVY : TEKST, { stijl: 'bold' });
    if (sub) tekst(doc, sub, x, y + 16.8, 7.5, GRIJS_LICHT);
  });
  y += 22;
  lijn(doc, M, y, B - M, y);
  if (!b.kostprijsCompleet) {
    tekst(doc, 'Let op: niet alle rollen met uren hebben een kostprijs; de marge is daardoor te hoog.', M, y + 6, 9, hex('#9c5700'), { stijl: 'bold' });
    y += 6;
  }
  y += 12;

  sectietitel(doc, 'Marge per fase', y);
  autoTable(
    doc,
    tabelStijl(y + 3, {
      tableWidth: 220,
      head: [['Code', 'Fase', 'Uren', 'Omzet incl. opslag', 'Interne kosten', 'Marge', 'Marge %']],
      body: b.perFase.map((x) => [r.fases[x.faseIdx].fase.code, r.fases[x.faseIdx].fase.naam, fmtUren(x.uren), fmtEuro(x.totaal), fmtEuro(x.interneKosten), fmtEuro(x.marge), fmtPct(x.margePct)]),
      foot: [['', 'Totaal', fmtUren(b.uren), fmtEuro(b.totaal), fmtEuro(b.interneKosten), fmtEuro(b.marge), fmtPct(b.margePct)]],
      columnStyles: { 0: { cellWidth: 16, fontStyle: 'bold', halign: 'center' }, 1: { cellWidth: 56 } },
      didParseCell: (d: CellHookData) => {
        if (d.column.index >= 2) d.cell.styles.halign = 'right';
        if (d.section === 'body' && d.column.index === 0) {
          const [bg, fg] = faseRGB(b.perFase[d.row.index].faseIdx);
          d.cell.styles.fillColor = bg;
          d.cell.styles.textColor = fg;
        }
      },
      didDrawPage: () => vervolg('Kostprijs en marge – intern'),
    }),
  );
  y = naTabel(doc) + 12;

  const rollen = r.team.filter((t) => t.urenTotaal > 0);
  sectietitel(doc, 'Marge per rol', y);
  autoTable(
    doc,
    tabelStijl(y + 3, {
      head: [['Rol', 'Medewerker', 'Uren', 'Tarief', 'Kostprijs', 'Herkomst kostprijs', 'Omzet incl. opslag', 'Interne kosten', 'Marge', 'Marge %']],
      body: rollen.map((t) => {
        const omzet = t.honorarium * (1 + p.kantooropslagPct);
        const marge = omzet - t.interneKosten;
        return [
          t.lid.rolNaam,
          `${t.medewerker?.naam ?? ''}${t.soort === 'Extern' ? ` (extern${t.medewerker?.bedrijf ? `, ${t.medewerker.bedrijf}` : ''})` : ''}`,
          fmtUren(t.urenTotaal),
          fmtEuro(t.projecttarief),
          t.kostprijs ? fmtEuro2(t.kostprijs) : 'ontbreekt',
          { handmatig: 'handmatig (project)', medewerker: 'medewerker', tariefgroep: 'tariefgroep', '': '' }[t.kostprijsBron],
          fmtEuro(omzet),
          fmtEuro(t.interneKosten),
          fmtEuro(marge),
          omzet ? fmtPct(marge / omzet) : '',
        ];
      }),
      columnStyles: { 0: { cellWidth: 50 }, 1: { cellWidth: 70 }, 5: { halign: 'left' } },
      didParseCell: (d: CellHookData) => {
        if (d.column.index >= 2 && d.column.index !== 5) d.cell.styles.halign = 'right';
      },
      didDrawPage: () => vervolg('Kostprijs en marge – intern'),
    }),
  );
  y = naTabel(doc) + 6;
  tekst(doc, 'Marge = honorarium incl. kantooropslag − interne kosten. Interne kosten = geplande uren × interne kostprijs per jaar (geïndexeerd, behalve een handmatige kostprijs).', M, y, 7.5, GRIJS_LICHT);
}

// ---------------------------------------------------------------- facturatieschema

function paginaFacturatie(doc: jsPDF, p: Project, r: Resultaat, vervolg: (t: string) => void) {
  const f = facturatieschema(p, r);
  let y = 38;
  y = sectietitel(doc, 'Facturatieschema', y);
  if (!f.termijnen.length) {
    tekst(doc, 'Nog geen geplande uren met een tarief.', M, y + 4, 10, GRIJS_LICHT);
    return;
  }
  const uitleg = [
    f.interval === 'MAAND' ? 'Per maand' : 'Per kwartaal',
    f.grondslag === 'VASTE_PRIJS' ? `op basis van de vaste prijs (${fmtEuro2(f.totaal)})` : `op basis van het berekende totaal incl. kantooropslag (${fmtEuro2(f.totaal)})`,
    `${f.termijnen.length} termijnen`,
    f.overlapTermijnen ? `${f.overlapTermijnen} met overlap van fases` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  tekst(doc, uitleg, M, y + 3, 9, GRIJS);
  tekst(
    doc,
    'Elke fase wordt gefactureerd naar rato van het honorarium van de geplande uren in de periode; bij overlap bevat een termijn het deel van elke lopende fase. Factuurdatum = laatste dag van de periode.',
    M,
    y + 8,
    7.5,
    GRIJS_LICHT,
  );
  y += 14;

  // Gestapelde staven per termijn
  const ch = 46;
  const n = f.termijnen.length;
  const pw = B - 2 * M;
  const max = Math.max(...f.termijnen.map((t) => t.totaal));
  const kol = pw / n;
  const bw = Math.min(kol * 0.72, 14);
  lijn(doc, M, y + ch, M + pw, y + ch, [195, 203, 214], 0.3);
  for (let g = 1; g <= 3; g++) lijn(doc, M, y + ch - (ch * g) / 3, M + pw, y + ch - (ch * g) / 3, [236, 239, 243], 0.2);
  tekst(doc, fmtEuro(max), M, y - 1.5, 6.5, GRIJS_LICHT);
  f.termijnen.forEach((t, i) => {
    const x = M + i * kol + (kol - bw) / 2;
    let top = y + ch;
    f.faseIdx.forEach((fi, k) => {
      const v = t.perFase[k];
      if (v <= 0) return;
      const h = (v / max) * ch;
      vak(doc, x, top - h, bw, Math.max(h - 0.3, 0.2), faseRGB(fi)[0]);
      top -= h;
    });
    const label = f.interval === 'KWARTAAL' ? t.label.replace(/ \(.*\)/, '') : i === 0 || t.sleutel % 100 === 1 ? t.label : t.label.slice(0, 3);
    if (kol > 6 || i % 2 === 0) tekst(doc, label, x + bw / 2, y + ch + 4, 6.5, GRIJS_LICHT, { uitlijn: 'center' });
  });
  // Legenda
  let lx = M;
  const ly = y + ch + 10;
  for (const fi of f.faseIdx) {
    vak(doc, lx, ly - 2.6, 3.2, 3.2, faseRGB(fi)[0]);
    const s = `${r.fases[fi].fase.code}  ${r.fases[fi].fase.naam}`;
    tekst(doc, s, lx + 4.6, ly, 7.5, TEKST);
    doc.setFontSize(7.5);
    lx += 4.6 + doc.getTextWidth(s) + 8;
  }
  y = ly + 7;

  const codes = f.faseIdx.map((fi) => r.fases[fi].fase.code);
  autoTable(
    doc,
    tabelStijl(y, {
      head: [['#', 'Periode', 'Factuurdatum', ...codes, 'Totaal excl. btw', 'Cumulatief', '%']],
      body: f.termijnen.map((t) => [
        String(t.nr),
        t.label + (t.fases.length > 1 ? '  · overlap' : ''),
        fmtDatum(t.factuurdatum),
        ...t.perFase.map((x) => (x ? fmtEuro2(x) : '')),
        fmtEuro2(t.totaal),
        fmtEuro2(t.cumulatief),
        fmtPct(t.pctCumulatief),
      ]),
      foot: [['', 'Totaal', '', ...f.faseTotaal.map(fmtEuro2), fmtEuro2(f.totaal), '', '']],
      styles: { font: 'helvetica', fontSize: 8.5, textColor: TEKST, cellPadding: { top: 1.4, bottom: 1.4, left: 2, right: 2 }, lineColor: LIJN, lineWidth: { bottom: 0.15 } as never, overflow: 'ellipsize', valign: 'middle' },
      columnStyles: { 0: { cellWidth: 9 }, 1: { cellWidth: 46 }, 2: { cellWidth: 24 } },
      didParseCell: (d: CellHookData) => {
        const k = d.column.index - 3;
        if (d.column.index === 0 || d.column.index >= 3) d.cell.styles.halign = 'right';
        if (d.section === 'head' && k >= 0 && k < codes.length) {
          const [bg, fg] = faseRGB(f.faseIdx[k]);
          d.cell.styles.fillColor = bg;
          d.cell.styles.textColor = fg;
          d.cell.styles.halign = 'center';
        }
        if (d.section === 'body' && d.column.index === 3 + codes.length) d.cell.styles.fontStyle = 'bold';
      },
      didDrawPage: () => vervolg('Facturatieschema'),
    }),
  );
}
