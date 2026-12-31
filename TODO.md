# TODO

## Next

- [x] Trace list page, using `GET /api/traces`
- [ ] Single-trace waterfall, using `GET /api/traces/:traceId`, including spans whose parent never arrived
- [ ] "Clear traces" button and endpoint, because the database only grows

## Once the UI is in use

- [ ] Search, filters and paging: only the newest 100 traces are listed
- [ ] Store `traceState`, span flags, dropped counts, scope attributes and `schemaUrl`: they are ignored today
- [ ] Database migrations, before the first change to the `spans` table

## Before a deployed version

- [ ] Project keys: every span goes to the `local` project today
- [ ] Lower body limit: a 3 MB request with a million empty spans used about 2 GB of memory
- [ ] Configurable allowed hosts: `/api` only answers on `localhost` and `127.0.0.1`
- [ ] Private links for sharing a trace

## Only if needed

- [ ] gRPC: SDKs can use `http/protobuf` instead
