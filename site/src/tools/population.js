// Population per country/territory, keyed by the ISO 3166-1 alpha-2 codes used
// by svgMap. The installation map relates the installations of a country to
// these numbers, for the color of the country and for the value per million
// inhabitants in its tooltip.
//
// Source: World Bank, "Population, total" (SP.POP.TOTL) for 2025,
// https://data.worldbank.org/indicator/SP.POP.TOTL
//
// The World Bank has no value for AI, AQ, AX, BQ, CC, CK, CX, EH, FK, GF, GP,
// GS, IO, JE, MQ, MS, NF, NU, PM, PN, RE, SH, SJ, TF, TK, TW, UM, VA, WF and
// YT. These are older estimates, mostly from the country-json dataset
// (https://github.com/samayo/country-json).
//
// Territories without a permanent population have a population of 0, those are
// excluded from the map instead of being scaled.
//
// A few percent do not change the picture, so the values do not need to be
// updated every year.

const COUNTRY_POPULATION = {
  AD: 82904, // Andorra
  AE: 11513149, // United Arab Emirates
  AF: 43844111, // Afghanistan
  AG: 94209, // Antigua and Barbuda
  AI: 15094, // Anguilla
  AL: 2349622, // Albania
  AM: 3086600, // Armenia
  AO: 39040039, // Angola
  AQ: 1106, // Antarctica
  AR: 45851378, // Argentina
  AS: 46029, // American Samoa
  AT: 9206585, // Austria
  AU: 27611026, // Australia
  AW: 109545, // Aruba
  AX: 29789, // Åland Islands
  AZ: 10243620, // Azerbaijan
  BA: 3140095, // Bosnia and Herzegovina
  BB: 282623, // Barbados
  BD: 175686899, // Bangladesh
  BE: 11919402, // Belgium
  BF: 24074580, // Burkina Faso
  BG: 6430284, // Bulgaria
  BH: 1603260, // Bahrain
  BI: 14390003, // Burundi
  BJ: 14814460, // Benin
  BM: 64555, // Bermuda
  BN: 466330, // Brunei Darussalam
  BO: 12581843, // Bolivia
  BQ: 25157, // Caribbean Netherlands
  BR: 212812405, // Brazil
  BS: 403033, // Bahamas
  BT: 796682, // Bhutan
  BW: 2562122, // Botswana
  BY: 9082690, // Belarus
  BZ: 422924, // Belize
  CA: 41651653, // Canada
  CC: 596, // Cocos Islands
  CD: 112832473, // Democratic Republic of the Congo
  CF: 5513282, // Central African Republic
  CG: 6484437, // Congo
  CH: 9087659, // Switzerland
  CI: 32711547, // Ivory Coast
  CK: 17379, // Cook Islands
  CL: 19859921, // Chile
  CM: 29879337, // Cameroon
  CN: 1406585000, // China
  CO: 53425635, // Colombia
  CR: 5152950, // Costa Rica
  CU: 10937203, // Cuba
  CV: 527326, // Cape Verde
  CW: 157060, // Curaçao
  CX: 1402, // Christmas Island
  CY: 1370754, // Cyprus
  CZ: 10912670, // Czech Republic
  DE: 83522129, // Germany
  DJ: 1184076, // Djibouti
  DK: 6009169, // Denmark
  DM: 65871, // Dominica
  DO: 11520487, // Dominican Republic
  DZ: 47435312, // Algeria
  EC: 18289896, // Ecuador
  EE: 1365370, // Estonia
  EG: 118365995, // Egypt
  EH: 652271, // Western Sahara
  ER: 3607003, // Eritrea
  ES: 49359198, // Spain
  ET: 135472051, // Ethiopia
  FI: 5644426, // Finland
  FJ: 933154, // Fiji
  FK: 2840, // Falkland Islands
  FM: 113683, // Federated States of Micronesia
  FO: 54862, // Faroe Islands
  FR: 68997455, // France
  GA: 2593130, // Gabon
  GB: 69502000, // United Kingdom
  GD: 117303, // Grenada
  GE: 3935766, // Georgia
  GF: 290691, // French Guiana
  GH: 35064272, // Ghana
  GI: 40126, // Gibraltar
  GL: 56831, // Greenland
  GM: 2822093, // Gambia
  GN: 15099727, // Guinea
  GP: 395700, // Guadeloupe
  GQ: 1938431, // Equatorial Guinea
  GR: 10369461, // Greece
  GS: 30, // South Georgia and the South Sandwich Islands
  GT: 18687881, // Guatemala
  GU: 168999, // Guam
  GW: 2249515, // Guinea-Bissau
  GY: 835986, // Guyana
  HK: 7498900, // Hong Kong
  HN: 11005850, // Honduras
  HR: 3874993, // Croatia
  HT: 11906095, // Haiti
  HU: 9513965, // Hungary
  ID: 285721236, // Indonesia
  IE: 5475422, // Ireland
  IL: 10122800, // Israel
  IM: 84118, // Isle of Man
  IN: 1463865525, // India
  IO: 0, // British Indian Ocean Territory
  IQ: 47020774, // Iraq
  IR: 92417681, // Iran
  IS: 391884, // Iceland
  IT: 58943146, // Italy
  JE: 106800, // Jersey
  JM: 2837077, // Jamaica
  JO: 11520684, // Jordan
  JP: 123366734, // Japan
  KE: 57532493, // Kenya
  KG: 7343064, // Kyrgyzstan
  KH: 17847982, // Cambodia
  KI: 136488, // Kiribati
  KM: 882847, // Comoros
  KN: 46922, // Saint Kitts and Nevis
  KP: 26571036, // North Korea
  KR: 51684564, // South Korea
  KW: 4865298, // Kuwait
  KY: 75844, // Cayman Islands
  KZ: 20843754, // Kazakhstan
  LA: 7873046, // Laos
  LB: 5849421, // Lebanon
  LC: 180149, // Saint Lucia
  LI: 41057, // Liechtenstein
  LK: 21756000, // Sri Lanka
  LR: 5731206, // Liberia
  LS: 2363325, // Lesotho
  LT: 2889128, // Lithuania
  LU: 686466, // Luxembourg
  LV: 1852831, // Latvia
  LY: 7458555, // Libya
  MA: 38430770, // Morocco
  MC: 38341, // Monaco
  MD: 2377108, // Moldova
  ME: 623115, // Montenegro
  MG: 32740678, // Madagascar
  MH: 36282, // Marshall Islands
  MK: 1820509, // North Macedonia
  ML: 25198821, // Mali
  MM: 54850648, // Myanmar
  MN: 3572835, // Mongolia
  MO: 685900, // Macau
  MP: 43541, // Northern Mariana Islands
  MQ: 376480, // Martinique
  MR: 5315065, // Mauritania
  MS: 5900, // Montserrat
  MT: 581252, // Malta
  MU: 1243741, // Mauritius
  MV: 529676, // Maldives
  MW: 22216120, // Malawi
  MX: 131946900, // Mexico
  MY: 35977838, // Malaysia
  MZ: 35631653, // Mozambique
  NA: 3092816, // Namibia
  NC: 295333, // New Caledonia
  NE: 27917831, // Niger
  NF: 2169, // Norfolk Island
  NG: 237527782, // Nigeria
  NI: 7007502, // Nicaragua
  NL: 18087118, // Netherlands
  NO: 5610870, // Norway
  NP: 29618118, // Nepal
  NR: 12025, // Nauru
  NU: 1624, // Niue
  NZ: 5324700, // New Zealand
  OM: 5494691, // Oman
  PA: 4571189, // Panama
  PE: 34576665, // Peru
  PF: 282465, // French Polynesia
  PG: 10762817, // Papua New Guinea
  PH: 116786962, // Philippines
  PK: 255219554, // Pakistan
  PL: 36415130, // Poland
  PM: 5888, // Saint Pierre and Miquelon
  PN: 67, // Pitcairn Islands
  PR: 3184835, // Puerto Rico
  PS: 5413596, // Palestine
  PT: 11405627, // Portugal
  PW: 17663, // Palau
  PY: 7013078, // Paraguay
  QA: 2873401, // Qatar
  RE: 859959, // Reunion
  RO: 19042237, // Romania
  RS: 6549901, // Serbia
  RU: 143513328, // Russia
  RW: 14569341, // Rwanda
  SA: 36973555, // Saudi Arabia
  SB: 838645, // Solomon Islands
  SC: 122730, // Seychelles
  SD: 51662147, // Sudan
  SE: 10596620, // Sweden
  SG: 6111175, // Singapore
  SH: 6600, // Saint Helena
  SI: 2132979, // Slovenia
  SJ: 2572, // Svalbard and Jan Mayen
  SK: 5414429, // Slovakia
  SL: 8819794, // Sierra Leone
  SM: 34109, // San Marino
  SN: 18931966, // Senegal
  SO: 19654739, // Somalia
  SR: 639850, // Suriname
  SS: 12188788, // South Sudan
  ST: 240254, // São Tomé and Príncipe
  SV: 6365503, // El Salvador
  SX: 43923, // Sint Maarten
  SY: 25731836, // Syria
  SZ: 1256174, // Eswatini
  TC: 46855, // Turks and Caicos Islands
  TD: 21003705, // Chad
  TF: 0, // French Southern Territories
  TG: 8591626, // Togo
  TH: 71619863, // Thailand
  TJ: 10786734, // Tajikistan
  TK: 1411, // Tokelau
  TL: 1418517, // Timor-Leste
  TM: 7618847, // Turkmenistan
  TN: 12348573, // Tunisia
  TO: 103742, // Tonga
  TR: 85878556, // Turkey
  TT: 1367764, // Trinidad and Tobago
  TV: 9492, // Tuvalu
  TW: 23588932, // Taiwan
  TZ: 70545865, // Tanzania
  UA: 38980376, // Ukraine
  UG: 51384894, // Uganda
  UM: 300, // United States Minor Outlying Islands
  US: 341784857, // United States
  UY: 3384688, // Uruguay
  UZ: 37053428, // Uzbekistan
  VA: 825, // Vatican City
  VC: 99924, // Saint Vincent and the Grenadines
  VE: 28516896, // Venezuela
  VG: 39732, // British Virgin Islands
  VI: 103792, // United States Virgin Islands
  VN: 101598527, // Vietnam
  VU: 335169, // Vanuatu
  WF: 15289, // Wallis and Futuna
  WS: 219306, // Samoa
  XK: 1583956, // Kosovo
  YE: 41773878, // Yemen
  YT: 270372, // Mayotte
  ZA: 64747319, // South Africa
  ZM: 21913874, // Zambia
  ZW: 16950795, // Zimbabwe
};

module.exports = { COUNTRY_POPULATION };
