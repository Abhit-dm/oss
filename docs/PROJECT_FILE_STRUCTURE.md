# OSS Project File Structure

- `src/`: web client feature and prototype files.
- `server/`: backend/API, auth, repositories, migrations and tests.
- `server/migrations/`: numbered additive schema migrations.
- `server/tests/`: PGlite and HTTP integration tests.
- `docs/`: architecture, API, database, security, testing and tracker documentation.
- `android-business-owner/`: Kotlin/Compose Business Owner source scaffold.
- `android-super-admin/`: Kotlin/Compose Super Admin source scaffold.
- `android-delivery-boy/`: Kotlin/Compose Delivery Boy source scaffold.
- `dist/`, `dist-server/`, `node_modules/`: generated dependencies/build output.

Do not move files without updating imports and build paths.
