# Shop data for the starting area

- `nycu-shops.json`: 28 shops to visit around NYCU Guangfu campus, without dishes. Written by `node tools/nycu_candidates.mjs`. It is a draft and is not part of the site.
- Campus hours and days off: the university's [winter break timetable](https://ga.nycu.edu.tw/userfiles/gach/files/20261221155211113.pdf), updated 2026-12-21, valid 2026-12-28 to 2027-02-14. After that the hours count as unknown.
- Positions, and hours off campus: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Say so on the site when this data goes live.
- Dishes and prices come from the visit form (`visit-form/`). `node tools/visits.mjs <answers.json>` checks them and writes `site/data/area.json`. English dish names go in `nycu-english.json` as `{"中文": "English"}`.
- No Google Maps data.
