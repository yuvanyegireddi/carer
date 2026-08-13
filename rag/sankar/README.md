# Ask Hospilot

An intentionally small, inspectable retrieval service for the assessment. It uses SQLite and a schema-aware intent planner with whitelisted SQL templates. The planner is deterministic: unsupported questions are refused instead of allowing an LLM to invent data, tables, or numbers. Each response includes the generated SQL and retrieved rows so the reasoning is visible.

## Run

Requires Python 3.9+ and no third-party packages.

```bash
python app.py --serve
```

Then send a question:

```bash
curl -X POST http://127.0.0.1:8000/ask -H "Content-Type: application/json" -d "{\"question\":\"How many ICU beds are free?\"}"
```

The same program can be used as a CLI: `python app.py which wards have the highest bed occupancy`.

## Architecture and choices

`app.py` creates a local SQLite database and seeds a small, deterministic fixture on first run. A question is normalized and classified into a supported intent (bed availability, occupancy, bed status, staffing, or supplies). The selected parameterized SQL template runs against SQLite; the response contains `answer`, `sql`, and `rows`. Ward names are extracted only as SQL parameters, never interpolated into SQL.

The supplied production schema has no data rows, so the fixture is necessary for a runnable assessment. Its tables and fields mirror the relevant schema concepts. In a production deployment, the seed function would be replaced by a read-only connection to the hospital database and the fixture would be loaded from a sanitized snapshot.

## Improvements

With more time I would add schema introspection, a larger intent test suite, query timeouts/row limits, authentication at the service boundary, and an optional LLM classifier constrained to the same intent/parameter contract. I would also add freshness timestamps and audit logging for every answer.
