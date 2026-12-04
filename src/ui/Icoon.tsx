export function Icoon({ naam }: { naam: 'projecten' | 'beheer' | 'plus' | 'download' | 'upload' | 'kopie' | 'archief' | 'zoek' | 'pdf' }) {
  const paden: Record<string, string> = {
    projecten: 'M3 5h18M3 12h12M3 19h7',
    beheer: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6',
    plus: 'M12 5v14M5 12h14',
    download: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
    upload: 'M12 20V9m0 0-4 4m4-4 4 4M5 4h14',
    kopie: 'M8 8h11v11H8zM5 16V5h11',
    archief: 'M4 6h16v4H4zM6 10v9h12v-9M10 14h4',
    zoek: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4',
    pdf: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
  };
  return (
    <svg className="icoon" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paden[naam]} />
    </svg>
  );
}
