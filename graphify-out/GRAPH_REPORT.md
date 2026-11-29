# Graph Report - C:\Users\machi\Downloads\Booking Camping Website\camp_booking  (2026-11-29)

## Corpus Check
- 164 files · ~69,529 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 990 nodes · 2118 edges · 76 communities (66 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 24 edges (avg confidence: 0.71)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- campsites.service.ts
- test_tools.py
- session.ts
- useFeedback
- dependencies
- models.ts
- campsites.ts
- auth/routes.ts
- owner.ts
- compilerOptions
- profile/routes.ts
- bookings.service.ts
- devDependencies
- fmtDate
- devDependencies
- compilerOptions
- devDependencies
- pool.ts
- format.ts
- uploads.test.ts
- bookings.service.ts
- app.ts
- useFeedback
- verification.service.ts
- database/package.json
- pool.ts
- auth.ts
- fmtDate
- ChatWidget.tsx
- owner.ts
- backend/README.md
- compilerOptions
- owner.ts
- frontend/README.md
- core.db.test.ts
- Ai
- plugins
- Docker-Compose.Yml
- community.ts
- owner.ts
- src/routes.ts
- schema.test.mjs
- ReviewModerationPage.tsx
- owner-campsites.test.ts
- core.db.test.ts
- core.test.ts
- owner-verification.test.ts
- MapPage.tsx
- database
- useFeedback
- admin/VerificationPage.tsx
- schemas.py
- Backend REST API (Node.js + Express + TypeScript)
- Backend Types
- owner.ts
- frontend/tsconfig.json
- ai/README.md
- README.md
- Bluesky Icon
- Discord Icon
- Documentation Icon
- Generic Social Icon
- X (Twitter) Icon
- vietcamp-ai

## God Nodes (most connected - your core abstractions)
1. `useFeedback()` - 65 edges
2. `fmtDate()` - 47 edges
3. `react` - 34 edges
4. `vnd()` - 25 edges
5. `api()` - 25 edges
6. `initials()` - 21 edges
7. `env` - 19 edges
8. `pool` - 19 edges
9. `HttpError` - 18 edges
10. `compilerOptions` - 18 edges

## Surprising Connections (you probably didn't know these)
- `VietCamp Assistant System Instructions` --semantically_similar_to--> `Shared Supabase Project`  [INFERRED] [semantically similar]
  ai/app/instructions.md → database/README.md
- `backend` --references--> `typescript`  [EXTRACTED]
  backend/README.md → frontend/.oxlintrc.json
- `Backend-only REST API routing` --references--> `backend`  [EXTRACTED]
  frontend/README.md → backend/README.md
- `frontend` --references--> `backend`  [EXTRACTED]
  frontend/README.md → backend/README.md
- `frontend` --references--> `typescript`  [EXTRACTED]
  frontend/README.md → frontend/.oxlintrc.json

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Footer/Social Icon Sprite Set** — frontend_public_icons_bluesky_icon, frontend_public_icons_discord_icon, frontend_public_icons_documentation_icon, frontend_public_icons_social_icon, frontend_public_icons_x_icon [EXTRACTED 1.00]
- **Shared Supabase Testing Discipline** — database_readme_supabase_project, database_readme_seed_sql, backend_tests_auth_test, backend_tests_core_db_test [INFERRED 0.85]

## Communities (76 total, 10 thin omitted)

### Community 0 - "campsites.service.ts"
Cohesion: 0.06
Nodes (55): publicUrl(), asUser(), campsiteBody, campsiteDayParams, campsiteIdParams, campsiteViewQuery, CATEGORIES, daySettingsBody (+47 more)

### Community 1 - "test_tools.py"
Cohesion: 0.06
Nodes (49): get_tool_config(), Environment configuration for the backend tool catalog, loaded on first use., Read tool credentials at call time without exposing their values in errors., ToolConfig, JsonFormatter, log(), Structured application logs; payloads and exception messages are excluded., request_id() (+41 more)

### Community 2 - "session.ts"
Cohesion: 0.08
Nodes (41): send(), tracedFetch(), blockOwnerFromPublic(), HOME, requireRole(), authFetch(), forgotPassword(), getAccessToken() (+33 more)

### Community 3 - "useFeedback"
Cohesion: 0.13
Nodes (24): listAllCampsites(), getBookingDetail(), getCamperDashboard(), listMyReviews(), ReviewDialog(), ListingBadge(), ConfirmOptions, Feedback (+16 more)

### Community 4 - "dependencies"
Cohesion: 0.06
Nodes (32): author, dependencies, cors, express, helmet, jose, pg, @supabase/supabase-js (+24 more)

### Community 5 - "models.ts"
Cohesion: 0.12
Nodes (26): listAnnouncements(), listUsers(), BookingBadge(), VerBadge(), AnnouncementsPage(), EMPTY, loader(), STATUS (+18 more)

### Community 6 - "campsites.ts"
Cohesion: 0.14
Nodes (22): DEFAULT_SEARCH, getFilterOptions(), getHome(), getMapPoints(), listCampsites(), SearchParams, getFavoriteIds(), CampsiteCard() (+14 more)

### Community 7 - "auth/routes.ts"
Cohesion: 0.16
Nodes (19): errorResponse, openApiDocument, loadProfile(), forgotPasswordBody, loginBody, registerBody, resetPasswordBody, forgotPassword() (+11 more)

### Community 8 - "owner.ts"
Cohesion: 0.10
Nodes (25): api(), CampsiteFormData, CampsiteFull, CampsiteNearbyPlace, CampsiteOptions, CampsitePhoto, CampsiteStayOption, confirmAllActive() (+17 more)

### Community 9 - "compilerOptions"
Cohesion: 0.08
Nodes (23): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+15 more)

### Community 10 - "profile/routes.ts"
Cohesion: 0.15
Nodes (16): requireToolToken(), Schemas, validate(), toolsRouter, availabilityQuery, campsiteIdParams, CATEGORIES, searchCampsitesQuery (+8 more)

### Community 11 - "bookings.service.ts"
Cohesion: 0.21
Nodes (18): assertStatusChange(), vnToday(), bookingIdParams, bookingListQuery, checkinQuery, reasonBody, acceptBooking(), BookingFilter (+10 more)

### Community 12 - "devDependencies"
Cohesion: 0.10
Nodes (20): dependencies, leaflet, react, react-dom, react-leaflet, react-router-dom, name, private (+12 more)

### Community 13 - "fmtDate"
Cohesion: 0.15
Nodes (16): ownerBookingAction, CLS, Timeline(), NOTIFS, ProfilePage(), TABS, OwnerBookingDetailPage(), BookingsPage() (+8 more)

### Community 14 - "devDependencies"
Cohesion: 0.10
Nodes (20): @types/node, @types/node, devDependencies, oxlint, tailwindcss, @tailwindcss/vite, @types/leaflet, @types/node (+12 more)

### Community 15 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+11 more)

### Community 16 - "devDependencies"
Cohesion: 0.11
Nodes (19): devDependencies, nodemon, supertest, tsx, @types/cors, @types/express, @types/pg, @types/supertest (+11 more)

### Community 17 - "pool.ts"
Cohesion: 0.18
Nodes (11): env, schema, pool, Role, Status, authUp, authUp, stamp (+3 more)

### Community 18 - "format.ts"
Cohesion: 0.22
Nodes (16): getCampsiteDetail(), AvailabilityPage(), loader(), CampsiteDetailPage(), GALLERY_HUES, GALLERY_LABELS, loader(), photoStyle() (+8 more)

### Community 19 - "uploads.test.ts"
Cohesion: 0.16
Nodes (12): client(), getFile(), putFile(), removeFile(), submitVerification(), authUp, PNG, stamp (+4 more)

### Community 20 - "bookings.service.ts"
Cohesion: 0.14
Nodes (13): Actor, BookingFacts, BookingStatus, HOLDS_CAPACITY, NEXT, nightsBetween(), TIMESTAMP_COLUMN, totalPrice() (+5 more)

### Community 21 - "app.ts"
Cohesion: 0.26
Nodes (9): app, constraintMessages, DbError, errorHandler(), notFound(), requestLogger(), Level, log() (+1 more)

### Community 22 - "useFeedback"
Cohesion: 0.18
Nodes (14): getBooking(), listMyBookings(), BookingConfirmationPage(), loader(), inTab(), loader(), MyBookingsPage(), Tab (+6 more)

### Community 23 - "verification.service.ts"
Cohesion: 0.20
Nodes (13): documentInput, submitVerificationBody, verificationCampsiteParams, assertOwnedCampsite(), DocRow, DocStatus, Documents, EXT (+5 more)

### Community 24 - "database/package.json"
Cohesion: 0.12
Nodes (15): author, description, devDependencies, @electric-sql/pglite, supabase, keywords, license, name (+7 more)

### Community 25 - "pool.ts"
Cohesion: 0.22
Nodes (12): Queryable, release(), reserve(), authUp, createPendingBooking(), stamp, vnDay(), authUp (+4 more)

### Community 26 - "auth.ts"
Cohesion: 0.16
Nodes (12): auth(), Profile, authRouter, ownerBookingsRouter, ownerCheckinRouter, campsitesRouter, ownerVerificationRouter, filesRouter (+4 more)

### Community 27 - "fmtDate"
Cohesion: 0.22
Nodes (13): getAdminDashboard(), getBookingDraft(), AdminDashboardPage(), loader(), STEP_CLS, BookingPage(), loader(), arrivalText() (+5 more)

### Community 28 - "ChatWidget.tsx"
Cohesion: 0.19
Nodes (11): CHAT_INTRO, CHAT_SUGGESTIONS, ChatMessage, getChatIntro(), ChatWidget(), HIDDEN_ON, openChatWidget(), FeedbackProvider() (+3 more)

### Community 29 - "owner.ts"
Cohesion: 0.21
Nodes (13): getOwnerSiteCount(), changePassword(), getCamperProfile(), getOwnerProfile(), OwnerProfile, saveOwnerProfile(), loader(), loader() (+5 more)

### Community 30 - "backend/README.md"
Cohesion: 0.14
Nodes (13): Built-in AI tool catalog, Authentication middleware, backend, Chat session service, Domain services, Express, Node ESM, Node.js (+5 more)

### Community 31 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, strict (+5 more)

### Community 32 - "owner.ts"
Cohesion: 0.20
Nodes (12): ApiError, CampsitePhotoInput, getCampsiteForm(), saveCampsite(), CampsiteFormPage(), DOC_STATUS, loader(), PHOTO_HUES (+4 more)

### Community 33 - "frontend/README.md"
Cohesion: 0.15
Nodes (12): Admin area, Backend-only REST API routing, Camper area, frontend, Mocked frontend chat, Owner area, Public area, React (+4 more)

### Community 34 - "core.db.test.ts"
Cohesion: 0.27
Nodes (7): withTransaction(), Closed, closeFinishedBookings(), msUntilNextRun(), run(), scheduleCloseFinishedBookings(), authUp

### Community 35 - "Ai"
Cohesion: 0.18
Nodes (11): Stateless Python AI service, Backend-to-AI chat transport (not implemented), Cloud Run, ContextVar, Gemini, Google ADK, pytest, AI X-Request-ID propagation (+3 more)

### Community 36 - "plugins"
Cohesion: 0.18
Nodes (10): typescript, plugins, rules, react/only-export-components, react/rules-of-hooks, $schema, typescript, oxc (+2 more)

### Community 37 - "Docker-Compose.Yml"
Cohesion: 0.20
Nodes (11): ai service, backend service, database/README.md, DATABASE_URL migration target, Development source bind mounts, frontend service, gcloud application default credentials mount, migrate service (+3 more)

### Community 38 - "community.ts"
Cohesion: 0.27
Nodes (8): listFavorites(), listMyReports(), FavoritesPage(), loader(), loader(), MyReportsPage(), STATUS, Report

### Community 39 - "owner.ts"
Cohesion: 0.29
Nodes (9): getVerification(), submitVerification(), fetchPrivateFile(), fileUrl(), ACCEPTED_TYPES, DOC_STATUS, loader(), OwnerVerificationPage() (+1 more)

### Community 40 - "src/routes.ts"
Cohesion: 0.24
Nodes (7): requireRole(), Role, BookingRow, SELECT, ownerDashboardRouter, getDashboard(), SiteRow

### Community 41 - "schema.test.mjs"
Cohesion: 0.25
Nodes (3): db, mkUser(), one()

### Community 42 - "ReviewModerationPage.tsx"
Cohesion: 0.31
Nodes (8): listReviews(), inTab(), loader(), ReviewModerationPage(), Row, status(), Tab, TABS

### Community 43 - "owner-campsites.test.ts"
Cohesion: 0.25
Nodes (5): authUp, invalidPhotoBase64, PNG_HEADER, stamp, validBody

### Community 44 - "core.db.test.ts"
Cohesion: 0.29
Nodes (7): VietCamp Assistant System Instructions, Supabase Direct Connection (IPv6-only), migrate Container, PGlite Schema Test, supabase/seed.sql, Supabase Session Pooler Connection, Shared Supabase Project

### Community 45 - "core.test.ts"
Cohesion: 0.29
Nodes (4): jwk, jwksServer, { port }, { query }

### Community 46 - "owner-verification.test.ts"
Cohesion: 0.29
Nodes (3): authUp, PDF_HEADER, stamp

### Community 47 - "MapPage.tsx"
Cohesion: 0.29
Nodes (5): COLORS, DiscoveryMap(), pin, SiteMap(), MapPoint

### Community 48 - "database"
Cohesion: 0.33
Nodes (5): Connection string: use the Session pooler, not Direct connection, database, Running migrations, Seed data (`supabase/seed.sql`, dev/test only, disabled here), ⚠️ The whole team shares one real Supabase project

### Community 49 - "useFeedback"
Cohesion: 0.40
Nodes (5): listReports(), loader(), ReportsPage(), STATUS, TABS

### Community 50 - "admin/VerificationPage.tsx"
Cohesion: 0.47
Nodes (5): listVerificationRequests(), AdminVerificationPage(), loader(), stCls(), TABS

### Community 51 - "schemas.py"
Cohesion: 0.60
Nodes (4): ChatRequest, ChatResponse, ChatTurn, BaseModel

### Community 53 - "Backend REST API (Node.js + Express + TypeScript)"
Cohesion: 0.50
Nodes (4): frontend/index.html Entry Point, Favicon Link Tag, #root Mount Div + main.tsx, VietCamp Favicon Logo Mark

### Community 55 - "owner.ts"
Cohesion: 0.67
Nodes (3): getOwnerAvailability(), listOwnerCampsites(), loader()

## Knowledge Gaps
- **313 isolated node(s):** `CampsiteBody`, `CampsiteRow`, `CampsiteViewRow`, `OwnerCampsiteRow`, `PhotoInput` (+308 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `useFeedback` to `owner.ts`, `session.ts`, `plugins`, `models.ts`, `campsites.ts`, `owner.ts`, `ReviewModerationPage.tsx`, `fmtDate`, `useFeedback`, `admin/VerificationPage.tsx`, `format.ts`, `useFeedback`, `fmtDate`, `ChatWidget.tsx`, `owner.ts`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **Why does `typescript` connect `plugins` to `frontend/README.md`, `backend/README.md`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Why does `plugins` connect `plugins` to `useFeedback`?**
  _High betweenness centrality (0.094) - this node is a cross-community bridge._
- **What connects `CampsiteBody`, `CampsiteRow`, `CampsiteViewRow` to the rest of the system?**
  _313 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `campsites.service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06240084611316764 - nodes in this community are weakly interconnected._
- **Should `test_tools.py` be split into smaller, more focused modules?**
  _Cohesion score 0.05901639344262295 - nodes in this community are weakly interconnected._
- **Should `session.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08245981830887492 - nodes in this community are weakly interconnected._

## Update limitations

Four SQL files could not be structurally extracted because tree_sitter_sql is not installed. Existing SQL/document context is retained where available. Semantic extraction used a host subagent; measured token usage was not exposed by the agent tool. Zero counters above are placeholders, not a claim of zero LLM usage.
