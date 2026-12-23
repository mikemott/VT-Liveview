/**
 * Road corridors for "Check a road": main routes and mountain passes, each
 * a route as the VTrans feeds name it ("I-89", "US-4", "VT-17") and the
 * towns it runs through, in order (names as in vtTowns.ts). Road weather
 * stations, cameras, message signs and incidents on that route within a few
 * miles of the line through those towns belong to the corridor.
 *
 * Town label points are only near the road, so this isn't drawn as a line;
 * the route match does the precise part.
 */

export type CorridorKind = 'interstate' | 'highway' | 'pass';

export interface Corridor {
  id: string;
  /** "I-89", "US-4", "VT-17": as in the VTrans feeds */
  route: string;
  /** "Burlington – Montpelier" */
  name: string;
  /** Extra words for the list: "Killington", "Molly Stark Trail" */
  note?: string;
  kind: CorridorKind;
  /** Towns along the way, in order */
  via: string[];
  /** Town whose forecast stands for the corridor: the high or exposed part */
  forecastTown: string;
}

export const CORRIDORS: Corridor[] = [
  {
    id: 'i89-burlington-montpelier',
    route: 'I-89',
    name: 'Burlington – Montpelier',
    note: 'Bolton, Waterbury',
    kind: 'interstate',
    via: [
      'South Burlington',
      'Williston',
      'Richmond',
      'Bolton',
      'Waterbury',
      'Middlesex',
      'Montpelier',
    ],
    forecastTown: 'Bolton',
  },
  {
    id: 'i89-montpelier-wrj',
    route: 'I-89',
    name: 'Montpelier – White River Jct.',
    note: 'Brookfield, Randolph',
    kind: 'interstate',
    via: [
      'Berlin',
      'Williamstown',
      'Brookfield',
      'Randolph',
      'Bethel',
      'Royalton',
      'Sharon',
      'Hartford',
    ],
    forecastTown: 'Brookfield',
  },
  {
    id: 'i91-brattleboro-wrj',
    route: 'I-91',
    name: 'Brattleboro – White River Jct.',
    note: 'Putney, Springfield, Windsor',
    kind: 'interstate',
    via: [
      'Guilford',
      'Brattleboro',
      'Dummerston',
      'Putney',
      'Westminster',
      'Rockingham',
      'Springfield',
      'Weathersfield',
      'Windsor',
      'Hartland',
      'Hartford',
    ],
    forecastTown: 'Westminster',
  },
  {
    id: 'i91-wrj-stjohnsbury',
    route: 'I-91',
    name: 'White River Jct. – St. Johnsbury',
    note: 'Fairlee, Bradford',
    kind: 'interstate',
    via: [
      'Hartford',
      'Norwich',
      'Thetford',
      'Fairlee',
      'Bradford',
      'Newbury',
      'Ryegate',
      'Barnet',
      'Saint Johnsbury',
    ],
    forecastTown: 'Newbury',
  },
  {
    id: 'i91-stjohnsbury-derby',
    route: 'I-91',
    name: 'St. Johnsbury – Derby',
    note: 'Sheffield Heights',
    kind: 'interstate',
    via: ['Saint Johnsbury', 'Lyndon', 'Sutton', 'Sheffield', 'Barton', 'Coventry', 'Derby'],
    forecastTown: 'Sheffield',
  },
  {
    id: 'us2-montpelier-stjohnsbury',
    route: 'US-2',
    name: 'Montpelier – St. Johnsbury',
    note: 'Cabot, Danville',
    kind: 'highway',
    via: [
      'Montpelier',
      'East Montpelier',
      'Plainfield',
      'Marshfield',
      'Cabot',
      'Danville',
      'Saint Johnsbury',
    ],
    forecastTown: 'Cabot',
  },
  {
    id: 'us4-rutland-woodstock',
    route: 'US-4',
    name: 'Rutland – Woodstock',
    note: 'Mendon, Killington',
    kind: 'highway',
    via: ['Rutland City', 'Mendon', 'Killington', 'Bridgewater', 'Woodstock'],
    forecastTown: 'Killington',
  },
  {
    id: 'us7-bennington-rutland',
    route: 'US-7',
    name: 'Bennington – Rutland',
    note: 'Manchester, Danby',
    kind: 'highway',
    via: [
      'Bennington',
      'Shaftsbury',
      'Arlington',
      'Sunderland',
      'Manchester',
      'Dorset',
      'Danby',
      'Wallingford',
      'Clarendon',
      'Rutland City',
    ],
    forecastTown: 'Danby',
  },
  {
    id: 'us7-rutland-burlington',
    route: 'US-7',
    name: 'Rutland – Burlington',
    note: 'Brandon, Middlebury',
    kind: 'highway',
    via: [
      'Rutland City',
      'Pittsford',
      'Brandon',
      'Leicester',
      'Salisbury',
      'Middlebury',
      'New Haven',
      'Ferrisburgh',
      'Charlotte',
      'Shelburne',
      'South Burlington',
    ],
    forecastTown: 'Brandon',
  },
  {
    id: 'us302-barre-wells-river',
    route: 'US-302',
    name: 'Barre – Wells River',
    note: 'Orange, Topsham, Groton',
    kind: 'highway',
    via: ['Barre City', 'Barre Town', 'Orange', 'Topsham', 'Groton', 'Ryegate', 'Newbury'],
    forecastTown: 'Orange',
  },
  {
    id: 'vt9-brattleboro-bennington',
    route: 'VT-9',
    name: 'Brattleboro – Bennington',
    note: 'Molly Stark Trail, Searsburg',
    kind: 'pass',
    via: ['Brattleboro', 'Marlboro', 'Wilmington', 'Searsburg', 'Woodford', 'Bennington'],
    forecastTown: 'Woodford',
  },
  {
    id: 'vt11-manchester-springfield',
    route: 'VT-11',
    name: 'Manchester – Springfield',
    note: 'Bromley, Londonderry, Chester',
    kind: 'highway',
    via: ['Manchester', 'Winhall', 'Peru', 'Londonderry', 'Andover', 'Chester', 'Springfield'],
    forecastTown: 'Peru',
  },
  {
    id: 'vt103-rutland-rockingham',
    route: 'VT-103',
    name: 'Rutland – Rockingham',
    note: 'Mount Holly, Ludlow, Chester',
    kind: 'highway',
    via: [
      'Clarendon',
      'Shrewsbury',
      'Wallingford',
      'Mount Holly',
      'Ludlow',
      'Cavendish',
      'Chester',
      'Rockingham',
    ],
    forecastTown: 'Mount Holly',
  },
  {
    id: 'vt105-st-albans-newport',
    route: 'VT-105',
    name: 'St. Albans – Newport',
    note: 'Enosburg Falls, Richford, Jay',
    kind: 'highway',
    via: [
      'Saint Albans City',
      'Sheldon',
      'Enosburgh',
      'Berkshire',
      'Richford',
      'Jay',
      'Troy',
      'Newport City',
    ],
    forecastTown: 'Jay',
  },
  {
    id: 'vt100-waterbury-stowe',
    route: 'VT-100',
    name: 'Waterbury – Stowe',
    kind: 'highway',
    via: ['Waterbury', 'Stowe'],
    forecastTown: 'Stowe',
  },
  {
    id: 'vt17-app-gap',
    route: 'VT-17',
    name: 'Appalachian Gap',
    note: 'Waitsfield – Starksboro',
    kind: 'pass',
    via: ['Waitsfield', 'Fayston', 'Buels Gore', 'Starksboro'],
    forecastTown: 'Buels Gore',
  },
  {
    id: 'vt125-middlebury-gap',
    route: 'VT-125',
    name: 'Middlebury Gap',
    note: 'Hancock – Ripton – Middlebury',
    kind: 'pass',
    via: ['Hancock', 'Ripton', 'Middlebury'],
    forecastTown: 'Ripton',
  },
];

export const CORRIDOR_KIND_LABELS: Record<CorridorKind, string> = {
  interstate: 'Interstates',
  highway: 'Highways',
  pass: 'Mountain passes',
};
