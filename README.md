<img src="mark.svg" width="56" alt="">

# Karta trgovina

[Otvori kartu · Open the map](https://marinolinic.github.io/karta-trgovina/)

Pretražite prehrambene trgovine u Hrvatskoj po lancu, mjestu, adresi, veličini ili županiji. Usporedite udjele po županijama i financijske rezultate za 2025.

Croatian grocery map with English labels available via **EN**. The map covers 4,878 listings across 20 grocery networks and all 21 counties. **Prikaži više** adds METRO, Tisak and iNovine to the map. These 774 optional listings are excluded from grocery statistics.

![Karta trgovina on desktop](docs/screenshots/map.png)

## Run locally

Download the repository and open [index.html](index.html) in a modern browser. No build, account or API key is needed. The overview, filters, directory and comparisons work offline. Street detail requires WebGL and sends tile requests for the viewed area to OpenFreeMap. The language choice stays in browser storage when available.

Press **/** to search and **Esc** to return. On mobile, tap chain pills above the map to legend-check or filter networks, or use **Lanci i filtri** and **Popis**. Open **Županije** to pick a county or **Financije 2025.** to compare companies.

The store list uses Croatian alphabetical order by town and street. Turn off **In view only** to keep your place in the full results while panning the map.

<img src="docs/screenshots/county-mobile.png" width="310" alt="County sales share ranges on mobile">

## Data

- **Locations.** [stores.js](stores.js) combines retailer directories, [NajCijena](https://najcijena.hr/), [Cijene](https://cijene.dev/) branch lists, [Ultra gros](https://ultragros.hr/clanice/), [Lehem](https://lehem.hr/) and [DGU address data](https://geoportal.dgu.hr/services/atom/ad/xml). The base snapshot is from 22 December 2026 and the regional supplement from 23 December. See the collection scripts for retailer URLs and manual matches.
- **Jadranka trgovina.** The [regional supplement](jadranka.json) includes 18 grocery locations, seven of them seasonal, from the [retailer directory](https://jadranka-trgovina.com/radno-vrijeme-i-lokacije-trgovina/) checked on 1 January 2027. The rebuild reads this checked-in supplement.
- **Coverage.** A listing may be seasonal, outdated or approximate. The map flags 52 grocery entries with uncertain operating status. Some locations share coordinates. Addresses without a reliable map position were omitted. Lighter solid dots indicate unconfirmed locations. Dot sizes use format groups. Ten entries link to published areas, including leased premises.
- **NewMip.** Trgovina Krk absorbed NewMip on 18 June 2026. For comparison with the 2025 charts, the map groups the former network separately using the successor’s 126-series identifiers through 126424. This is a reconstruction. Each included branch counts once. The NTL layer excludes separately mapped member chains.
- **County shares.** [AZTN, pp. 12–16](https://www.aztn.hr/ea/wp-content/uploads/2026/09/Prikaz-stanja-trgovina-na-malo-RH-2025-1.pdf#page=12) reports 2025 turnover ranges for each county’s five leading grocers. Bars run from zero to the upper bound. The separate location chart divides each network’s listing count by all mapped grocery listings in that county, independent of filters.
- **Financials.** [finance.js](finance.js) uses FINA Info.BIZ 2025 filings (and keeps filing URLs for provenance) while linking each retailer in the table to its website. Two annual changes use filing totals from CompanyWall. Net margin is net result divided by total revenue. Revenue per location is a company average using AZTN’s 2025 network size, which can differ from the current map. Dashes mark missing figures. Individual outlet accounts were unavailable.

## Rebuild and check

Run `python validate.py` with Python 3.12 to check the published files. Only a refresh requires the dependencies below. Run from the repository root with a fresh cache directory. The address and boundary downloads can be large.

```sh
python -m pip install -r requirements.txt
python region.py .cache/base
python shares.py .cache/base
python regional_a.py .cache/a
python regional_b.py .cache/b
python refresh.py .cache/base
python validate.py
```

The regional scripts write intermediate JSON files. Review omissions in their output and `.cache/b/unresolved.json`. Check format IDs, address corrections and merged branches before replacing a published snapshot. The AZTN parser targets the 2025 report. Update financial figures and both languages manually for a new year.

[Report a correction](https://github.com/MarinoLinic/karta-trgovina/issues) with the chain, address and a public source. Please omit personal details.

## Credits and reuse

Original project code and documentation use [MIT + NO CLAUDE (MITNC-1.0)](LICENSE). Third-party software, fonts, map layers, store data and financial records retain their own terms. This repository does not grant blanket redistribution or commercial rights to those materials.

© EuroGeographics for the administrative boundaries. [Eurostat GISCO NUTS 2024](https://ec.europa.eu/eurostat/en/web/gisco/geodata/statistical-units) boundaries are simplified for this non-commercial map. Check the [Cijene terms](https://www.cijene.dev/pricing/) before commercial use. Regional features come from [Natural Earth](https://www.naturalearthdata.com/). Street tiles use [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

[Leaflet](vendor/Leaflet-LICENSE.txt) · [MapLibre GL JS](vendor/MapLibre-LICENSE.txt) · [Manrope](vendor/Manrope-OFL.txt)
