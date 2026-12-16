/**
 * Builds src/assets/adresses-angers.txt from the Base Adresse Nationale (Licence Ouverte 2.0).
 * Usage: npm run adresses [-- path/to/adresses-49.csv.gz]
 *
 * Format: `#commune|former commune|postcodes`, then one line per street:
 * `name|number,lat,lng;number,lat,lng…`. Coordinates are in 1e-5 degrees, base 36,
 * each one relative to the previous number (the first one to ORIGIN).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const SOURCE = 'https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-49.csv.gz';
const CENTER = { lat: 47.4712, lng: -0.5518 };
const ORIGIN = { lat: 4747000, lng: -55000 };
const RADIUS_KM = 15;
/** Best position first: where the courier stops. */
const POSITIONS = ['entrée', 'délivrance postale', 'bâtiment', 'logement', 'segment'];

const archive = process.argv[2]
  ? readFileSync(process.argv[2])
  : Buffer.from(await (await fetch(SOURCE)).arrayBuffer());
const [header, ...lines] = gunzipSync(archive).toString('utf8').trim().split('\n');
const columns = header.split(';');
const rows = lines.map((line) => {
  const cells = line.split(';');
  return Object.fromEntries(columns.map((column, index) => [column, cells[index] ?? '']));
});

const groupBy = (list, getKey) => {
  const groups = new Map();
  for (const item of list) {
    const key = getKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
};
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const rank = (row) => (POSITIONS.indexOf(row.type_position) + 1 || POSITIONS.length + 1);

const output = [];
let count = 0;
const communes = groupBy(rows, (row) => row.nom_commune);
for (const [commune, communeRows] of [...communes].sort(([a], [b]) => a.localeCompare(b, 'fr'))) {
  const lat = median(communeRows.map((row) => Number(row.lat)));
  const lng = median(communeRows.map((row) => Number(row.lon)));
  if (Math.hypot((lat - CENTER.lat) * 111.2, (lng - CENTER.lng) * 75.2) > RADIUS_KM) continue;

  for (const [former, localRows] of groupBy(communeRows, (row) => row.nom_ancienne_commune)) {
    const postcodes = [...new Set(localRows.map((row) => row.code_postal))].join(' ');
    output.push(`#${commune}|${former}|${postcodes}`);
    for (const [street, streetRows] of groupBy(localRows, (row) => row.nom_voie)) {
      let previous = ORIGIN;
      const numbers = [];
      for (const [number, candidates] of groupBy(streetRows, (row) => row.numero + row.rep.toLowerCase())) {
        const best = candidates.sort((a, b) => rank(a) - rank(b))[0];
        const point = {
          lat: Math.round(Number(best.lat) * 1e5),
          lng: Math.round(Number(best.lon) * 1e5),
        };
        numbers.push(
          [number, (point.lat - previous.lat).toString(36), (point.lng - previous.lng).toString(36)].join()
        );
        previous = point;
        count += 1;
      }
      output.push(`${street}|${numbers.join(';')}`);
    }
  }
}

const text = output.join('\n');
writeFileSync(new URL('../src/assets/adresses-angers.txt', import.meta.url), text);
console.log(
  `${count} adresses, ${Math.round(text.length / 1024)} Ko (${Math.round(gzipSync(text).length / 1024)} Ko compressés)`
);
