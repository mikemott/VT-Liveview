/**
 * Vermont ski areas with search pages (/ski/<id>). Ids and coordinates match
 * backend/src/data/resortData.ts, which the conditions feed is keyed on; a test
 * keeps the two in step. Conditions themselves come live from the backend.
 */

export interface SkiArea {
  /** Same as the backend resort id: "bolton-valley" */
  id: string;
  /** For headings: "Smugglers' Notch" */
  name: string;
  lat: number;
  lng: number;
  /**
   * The road page for the usual way in, by corridor id; left out where no
   * corridor fits (Smugglers' winter access is from Jeffersonville, the
   * notch being closed)
   */
  road?: string;
}

/** Backend names with no page of their own: Suicide Six was renamed Saskadena Six in 2023 */
export const SKI_AREA_ALIASES = ['suicide-six'];

export const SKI_AREAS: SkiArea[] = [
  {
    id: 'bolton-valley',
    name: 'Bolton Valley',
    lat: 44.4064,
    lng: -72.8725,
    road: 'i89-burlington-montpelier',
  },
  {
    id: 'bromley-mountain',
    name: 'Bromley Mountain',
    lat: 43.2267,
    lng: -72.9628,
    road: 'vt11-manchester-springfield',
  },
  {
    id: 'burke-mountain',
    name: 'Burke Mountain',
    lat: 44.5804,
    lng: -71.9175,
    road: 'i91-stjohnsbury-derby',
  },
  {
    id: 'cochrans-ski-area',
    name: "Cochran's Ski Area",
    lat: 44.4267,
    lng: -73.1772,
    road: 'i89-burlington-montpelier',
  },
  {
    id: 'jay-peak',
    name: 'Jay Peak',
    lat: 44.9383,
    lng: -72.5032,
    road: 'vt105-st-albans-newport',
  },
  {
    id: 'killington',
    name: 'Killington',
    lat: 43.6046,
    lng: -72.8197,
    road: 'us4-rutland-woodstock',
  },
  {
    id: 'mad-river-glen',
    name: 'Mad River Glen',
    lat: 44.2017,
    lng: -72.9209,
    road: 'vt17-app-gap',
  },
  {
    id: 'magic-mountain',
    name: 'Magic Mountain',
    lat: 43.1642,
    lng: -72.8214,
    road: 'vt11-manchester-springfield',
  },
  {
    id: 'middlebury-snow-bowl',
    name: 'Middlebury Snow Bowl',
    lat: 44.005,
    lng: -73.0992,
    road: 'vt125-middlebury-gap',
  },
  {
    id: 'mount-snow',
    name: 'Mount Snow',
    lat: 42.9608,
    lng: -72.9203,
    road: 'vt9-brattleboro-bennington',
  },
  {
    id: 'okemo',
    name: 'Okemo',
    lat: 43.4019,
    lng: -72.7176,
    road: 'vt103-rutland-rockingham',
  },
  {
    id: 'pico-mountain',
    name: 'Pico Mountain',
    lat: 43.6592,
    lng: -72.8492,
    road: 'us4-rutland-woodstock',
  },
  {
    id: 'quechee-ski-hill',
    name: 'Quechee Ski Hill',
    lat: 43.6467,
    lng: -72.4142,
    road: 'i89-montpelier-wrj',
  },
  {
    id: 'saskadena-six',
    name: 'Saskadena Six',
    lat: 44.0133,
    lng: -72.0733,
    road: 'us4-rutland-woodstock',
  },
  { id: 'smugglers-notch', name: "Smugglers' Notch", lat: 44.545, lng: -72.7856 },
  { id: 'stowe', name: 'Stowe', lat: 44.5303, lng: -72.7817, road: 'vt100-waterbury-stowe' },
  { id: 'stratton', name: 'Stratton', lat: 43.1142, lng: -72.9083 },
  { id: 'sugarbush', name: 'Sugarbush', lat: 44.1356, lng: -72.9017, road: 'vt17-app-gap' },
  { id: 'sundown-ski-area', name: 'Sundown Ski Area', lat: 43.0281, lng: -72.8753 },
];
