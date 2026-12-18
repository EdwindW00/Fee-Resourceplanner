/** Fasekleuren uit het EdWinst-planningsformat (spec §8): [achtergrond, tekst]. */
export const FASEKLEUREN: [string, string][] = [
  ['#ED7D31', '#fff'], ['#E278B0', '#000'], ['#8CCEBB', '#000'], ['#FFD966', '#000'], ['#00B050', '#fff'],
  ['#9966FF', '#fff'], ['#4595B1', '#fff'], ['#A5A5A5', '#000'], ['#F4B183', '#000'], ['#5B9BD5', '#fff'],
];
export const faseKleur = (idx: number) => FASEKLEUREN[idx % FASEKLEUREN.length];
