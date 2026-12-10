# Foundation decisions

- **Local first.** Windows provided Python 3.12 and Node 24. The GitHub repository returned zero refs when inspected. Development began on feat/foundation with that URL as origin.
- **Seeded snapshot.** A Sunday as-of date avoids a partial week. Calibrating the historical routine queue's nine-day readiness-to-slot lead produced a 21-day median from source records. The snapshot produces a backlog of 516, above the optional 300-referral example. Capacity and timing in the model use the generated records.
- **Bounded architecture.** SQLite and a Python daily queue keep the decision journey readable for an initial solo maintainer. A FastAPI static mount serves the built demo on the same port as the API. A single model and one driver support both preview and deep mode.
- **Optional intent provider.** Model use is opt-in with AFTERIF_LLM variables. The classifier picks an allowlisted operation with a deterministic fallback. Numeric outputs and narration stay in Python.
- **Catalogue and governance.** The shared routine pool uses temporary coverage, intake acceleration and eligible cancellation recovery. Redistribution, permanent recruitment, overtime and real workflows remain outside this catalogue. Independent seeds and operational gates control approval in the local demo.
- **UI.** The workspace uses a warm light canvas with a pine navigation rail, locally bundled Inter, keyboard-ready dialogs, and a table view alongside each chart.
