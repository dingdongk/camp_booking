# Graph Report - .  (2026-12-09)

## Corpus Check
- 18 files · ~77,457 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1007 nodes · 2261 edges · 66 communities (60 shown, 6 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 36 edges (avg confidence: 0.73)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Booking Capacity & Transactions
- Frontend API Client & Role Guard
- AI Tool Config & Logging
- Owner Campsite Routes & Schemas
- Public Campsite API Client
- Backend Core Dependencies
- DB Env & Pool Config
- OpenAPI Docs & Auth Routes
- Admin Announcements Page
- Camper/Owner Bookings API Client
- Frontend App TS Config
- Public Campsite Search Backend
- Favorites & Campsite Card
- Owner Campsite Types
- Owner Availability & Campsite Detail Page
- Frontend Dev Dependencies
- Admin Dashboard & Owner Booking Actions
- Frontend Node TS Config
- Backend Dev Dependencies
- Chat Widget
- Profile Service
- Backend Auth Middleware
- Profile Routes & Schemas
- Express App & Error Handling
- AI Tool Auth & Routes
- Owner Verification Routes
- Camper Reviews & Reports API
- Database Package Config
- File Storage Service
- Backend TS Config
- Owner Campsite Form
- Owner Dashboard & Badges
- Role Guard & Owner Dashboard Routes
- Lint Config
- Frontend Dependencies
- Verification Uploads
- Project Docs & Request Tracing
- Camper Reviews Backend Module
- Frontend Package Metadata
- Booking Schema Tests
- Review Moderation Page
- Owner Campsites Tests
- Owner Bookings Page
- Owner Verification Tests
- Social Icon Sprite
- Admin Reports Page
- Owner Dashboard Tests
- Admin Verification Page
- AI Chat Schemas
- Owner Profile Tests
- Express Type Augmentation
- Frontend TS Project Refs
- Docker AI Service
- Docker Frontend Service
- Favicon Logo
- vietcamp-ai Package

## God Nodes (most connected - your core abstractions)
1. `useFeedback()` - 55 edges
2. `fmtDate()` - 41 edges
3. `react` - 34 edges
4. `HttpError` - 22 edges
5. `pool` - 22 edges
6. `vnd()` - 20 edges
7. `initials()` - 20 edges
8. `env` - 20 edges
9. `api()` - 19 edges
10. `compilerOptions` - 18 edges

## Surprising Connections (you probably didn't know these)
- `AI Service Overview` --semantically_similar_to--> `Backend API Overview`  [INFERRED] [semantically similar]
  ai/README.md → backend/README.md
- `ChatPage()` --calls--> `useFeedback()`  [EXTRACTED]
  frontend/src/pages/public/ChatPage.tsx → frontend/src/components/ui/Feedback.tsx
- `docker-compose: migrate service` --references--> `Database / Supabase Project Overview`  [EXTRACTED]
  docker-compose.yml → database/README.md
- `AI Service Overview` --references--> `X-Request-ID Request Tracing`  [EXTRACTED]
  ai/README.md → backend/README.md
- `Frontend SPA Overview` --references--> `X-Request-ID Request Tracing`  [EXTRACTED]
  frontend/README.md → backend/README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Local Dev Stack (docker-compose)** — docker_compose_migrate_service, docker_compose_backend_service, docker_compose_ai_service, docker_compose_frontend_service [EXTRACTED 1.00]
- **X-Request-ID Tracing Across Services** — ai_readme_service_overview, backend_readme_api_overview, frontend_readme_spa_overview, concept_x_request_id_tracing [INFERRED 0.85]

## Communities (66 total, 6 thin omitted)

### Community 0 - "Booking Capacity & Transactions"
Cohesion: 0.06
Nodes (62): asUser(), withTransaction(), Closed, closeFinishedBookings(), msUntilNextRun(), run(), scheduleCloseFinishedBookings(), Schemas (+54 more)

### Community 1 - "Frontend API Client & Role Guard"
Cohesion: 0.08
Nodes (46): send(), tracedFetch(), blockOwnerFromPublic(), HOME, requireRole(), authFetch(), forgotPassword(), getAccessToken() (+38 more)

### Community 2 - "AI Tool Config & Logging"
Cohesion: 0.06
Nodes (49): get_tool_config(), Environment configuration for the backend tool catalog, loaded on first use., Read tool credentials at call time without exposing their values in errors., ToolConfig, JsonFormatter, log(), Structured application logs; payloads and exception messages are excluded., request_id() (+41 more)

### Community 3 - "Owner Campsite Routes & Schemas"
Cohesion: 0.07
Nodes (47): Queryable, campsitesRouter, campsiteBody, campsiteDayParams, campsiteIdParams, campsiteReviewParams, campsiteViewQuery, CATEGORIES (+39 more)

### Community 4 - "Public Campsite API Client"
Cohesion: 0.10
Nodes (26): DEFAULT_SEARCH, getFilterOptions(), getHome(), getOwnerCampsiteView(), listCampsites(), SearchParams, getFavoriteIds(), COLORS (+18 more)

### Community 5 - "Backend Core Dependencies"
Cohesion: 0.06
Nodes (32): author, dependencies, cors, express, helmet, jose, pg, @supabase/supabase-js (+24 more)

### Community 6 - "DB Env & Pool Config"
Cohesion: 0.12
Nodes (16): env, schema, pool, authUp, authUp, stamp, authUp, authUp (+8 more)

### Community 7 - "OpenAPI Docs & Auth Routes"
Cohesion: 0.15
Nodes (19): errorResponse, openApiDocument, authRouter, forgotPasswordBody, loginBody, registerBody, resetPasswordBody, forgotPassword() (+11 more)

### Community 8 - "Admin Announcements Page"
Cohesion: 0.12
Nodes (22): listAnnouncements(), listUsers(), Props, EMPTY, loader(), STATUS, EMPTY_FORM, loader() (+14 more)

### Community 9 - "Camper/Owner Bookings API Client"
Cohesion: 0.14
Nodes (17): cancelMyBooking(), confirmArrival(), createMyBooking(), getBookingDetail(), getBookingDraft(), listMyBookings(), getCampsiteDetail(), api() (+9 more)

### Community 10 - "Frontend App TS Config"
Cohesion: 0.08
Nodes (23): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+15 more)

### Community 11 - "Public Campsite Search Backend"
Cohesion: 0.17
Nodes (18): buildMonthCalendar(), CampsiteSearchFilters, getCampsiteDetail(), getFilterOptions(), getHome(), listCampsites(), monthYear(), photoUrl() (+10 more)

### Community 12 - "Favorites & Campsite Card"
Cohesion: 0.17
Nodes (18): listAllCampsites(), getCamperDashboard(), addFavorite(), listFavorites(), removeFavorite(), CampsiteCard(), FavButton(), ListingBadge() (+10 more)

### Community 13 - "Owner Campsite Types"
Cohesion: 0.12
Nodes (18): CampsiteFormData, CampsiteFull, CampsiteNearbyPlace, CampsiteOptions, CampsitePhoto, CampsiteStayOption, confirmAllActive(), listOwnerCampsites() (+10 more)

### Community 14 - "Owner Availability & Campsite Detail Page"
Cohesion: 0.20
Nodes (18): flagReview(), getOwnerAvailability(), replyToReview(), updateDaySettings(), AvailabilityPage(), loader(), CampsiteDetailPage(), photoStyle() (+10 more)

### Community 15 - "Frontend Dev Dependencies"
Cohesion: 0.10
Nodes (20): @types/node, @types/node, devDependencies, oxlint, tailwindcss, @tailwindcss/vite, @types/leaflet, @types/node (+12 more)

### Community 16 - "Admin Dashboard & Owner Booking Actions"
Cohesion: 0.17
Nodes (17): getAdminDashboard(), getCheckinDesk(), getOwnerBooking(), OwnerBookingAction, AdminDashboardPage(), loader(), STEP_CLS, loader() (+9 more)

### Community 17 - "Frontend Node TS Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+11 more)

### Community 18 - "Backend Dev Dependencies"
Cohesion: 0.11
Nodes (19): devDependencies, nodemon, supertest, tsx, @types/cors, @types/express, @types/pg, @types/supertest (+11 more)

### Community 19 - "Chat Widget"
Cohesion: 0.16
Nodes (14): CHAT_INTRO, CHAT_SUGGESTIONS, ChatMessage, getChatIntro(), ChatWidget(), HIDDEN_ON, openChatWidget(), ConfirmOptions (+6 more)

### Community 20 - "Profile Service"
Cohesion: 0.16
Nodes (16): getOwnerSiteCount(), changePassword(), getCamperProfile(), getOwnerProfile(), OwnerProfile, saveOwnerProfile(), loader(), NOTIFS (+8 more)

### Community 21 - "Backend Auth Middleware"
Cohesion: 0.17
Nodes (14): auth(), loadProfile(), optionalProfile(), Profile, Role, Status, camperBookingsRouter, publicCampsitesRouter (+6 more)

### Community 22 - "Profile Routes & Schemas"
Cohesion: 0.20
Nodes (14): changePasswordBody, ownerProfileBody, CamperProfileRow, changePassword(), getCamperProfile(), getOwnerProfile(), loadRow(), LOGO_EXT (+6 more)

### Community 23 - "Express App & Error Handling"
Cohesion: 0.26
Nodes (9): app, constraintMessages, DbError, errorHandler(), notFound(), requestLogger(), Level, log() (+1 more)

### Community 24 - "AI Tool Auth & Routes"
Cohesion: 0.18
Nodes (13): requireToolToken(), toolsRouter, availabilityQuery, campsiteIdParams, CATEGORIES, searchCampsitesQuery, AvailabilityRow, getAvailability() (+5 more)

### Community 25 - "Owner Verification Routes"
Cohesion: 0.18
Nodes (14): ownerVerificationRouter, documentInput, submitVerificationBody, verificationCampsiteParams, assertOwnedCampsite(), DocRow, DocStatus, Documents (+6 more)

### Community 26 - "Camper Reviews & Reports API"
Cohesion: 0.21
Nodes (12): createReview(), deleteReview(), listMyReports(), listMyReviews(), updateReview(), ReviewDialog(), loader(), STATUS (+4 more)

### Community 27 - "Database Package Config"
Cohesion: 0.12
Nodes (15): author, description, devDependencies, @electric-sql/pglite, supabase, keywords, license, name (+7 more)

### Community 28 - "File Storage Service"
Cohesion: 0.22
Nodes (9): client(), getFile(), publicUrl(), putFile(), removeFile(), submitVerification(), authUp, createdFiles (+1 more)

### Community 29 - "Backend TS Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, strict (+5 more)

### Community 30 - "Owner Campsite Form"
Cohesion: 0.20
Nodes (12): ApiError, CampsitePhotoInput, getCampsiteForm(), saveCampsite(), CampsiteFormPage(), DOC_STATUS, loader(), PHOTO_HUES (+4 more)

### Community 31 - "Owner Dashboard & Badges"
Cohesion: 0.31
Nodes (10): getOwnerDashboard(), BookingBadge(), VerBadge(), loader(), BookingStatus, ListingStatus, VerificationStatus, LST (+2 more)

### Community 32 - "Role Guard & Owner Dashboard Routes"
Cohesion: 0.18
Nodes (7): requireRole(), Role, ownerDashboardRouter, jwk, jwksServer, { port }, { query }

### Community 33 - "Lint Config"
Cohesion: 0.18
Nodes (10): typescript, plugins, rules, react/only-export-components, react/rules-of-hooks, $schema, typescript, oxc (+2 more)

### Community 34 - "Frontend Dependencies"
Cohesion: 0.18
Nodes (11): dependencies, leaflet, react, react-dom, react-leaflet, react-router-dom, leaflet, react (+3 more)

### Community 35 - "Verification Uploads"
Cohesion: 0.29
Nodes (9): getVerification(), submitVerification(), fetchPrivateFile(), fileUrl(), ACCEPTED_TYPES, DOC_STATUS, loader(), OwnerVerificationPage() (+1 more)

### Community 36 - "Project Docs & Request Tracing"
Cohesion: 0.27
Nodes (10): VietCamp Assistant System Prompt, AI Service Overview, Backend API Overview, X-Request-ID Request Tracing, Database / Supabase Project Overview, docker-compose: backend service, docker-compose: migrate service, Frontend HTML Entry Point (+2 more)

### Community 37 - "Camper Reviews Backend Module"
Cohesion: 0.27
Nodes (8): reviewsRouter, createReviewBody, reviewIdParams, updateReviewBody, createReview(), deleteReview(), listMyReviews(), updateReview()

### Community 38 - "Frontend Package Metadata"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, dev, lint, preview, type (+1 more)

### Community 39 - "Booking Schema Tests"
Cohesion: 0.25
Nodes (3): db, mkUser(), one()

### Community 40 - "Review Moderation Page"
Cohesion: 0.31
Nodes (8): listReviews(), inTab(), loader(), ReviewModerationPage(), Row, status(), Tab, TABS

### Community 41 - "Owner Campsites Tests"
Cohesion: 0.25
Nodes (5): authUp, invalidPhotoBase64, PNG_HEADER, stamp, validBody

### Community 42 - "Owner Bookings Page"
Cohesion: 0.36
Nodes (7): listMySiteOptions(), listOwnerBookings(), BookingsPage(), inTab(), loader(), Tab, TABS

### Community 43 - "Owner Verification Tests"
Cohesion: 0.29
Nodes (3): authUp, PDF_HEADER, stamp

### Community 44 - "Social Icon Sprite"
Cohesion: 0.29
Nodes (7): Bluesky Icon Symbol, Discord Icon Symbol, Documentation Icon Symbol, GitHub Icon Symbol, Generic Social/Contacts Icon Symbol, Shared UI Icon Sprite (icons.svg), X (Twitter) Icon Symbol

### Community 45 - "Admin Reports Page"
Cohesion: 0.33
Nodes (6): listReports(), loader(), ReportsPage(), STATUS, TABS, react

### Community 46 - "Owner Dashboard Tests"
Cohesion: 0.47
Nodes (5): authUp, createBooking(), releaseCompleted(), stamp, vnDay()

### Community 47 - "Admin Verification Page"
Cohesion: 0.47
Nodes (5): listVerificationRequests(), AdminVerificationPage(), loader(), stCls(), TABS

### Community 48 - "AI Chat Schemas"
Cohesion: 0.60
Nodes (4): ChatRequest, ChatResponse, ChatTurn, BaseModel

### Community 49 - "Owner Profile Tests"
Cohesion: 0.40
Nodes (4): authUp, PNG, stamp, validBody

## Knowledge Gaps
- **285 isolated node(s):** `CamperProfileRow`, `OwnerProfileBody`, `Row`, `OwnerProfile`, `Role` (+280 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Admin Reports Page` to `Lint Config`, `Frontend API Client & Role Guard`, `Verification Uploads`, `Public Campsite API Client`, `Admin Announcements Page`, `Review Moderation Page`, `Camper/Owner Bookings API Client`, `Owner Bookings Page`, `Favorites & Campsite Card`, `Owner Campsite Types`, `Owner Availability & Campsite Detail Page`, `Admin Verification Page`, `Chat Widget`, `Profile Service`, `Camper Reviews & Reports API`, `Owner Campsite Form`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **Why does `plugins` connect `Lint Config` to `Admin Reports Page`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **What connects `CamperProfileRow`, `OwnerProfileBody`, `Row` to the rest of the system?**
  _285 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Booking Capacity & Transactions` be split into smaller, more focused modules?**
  _Cohesion score 0.0595679012345679 - nodes in this community are weakly interconnected._
- **Should `Frontend API Client & Role Guard` be split into smaller, more focused modules?**
  _Cohesion score 0.07731694828469023 - nodes in this community are weakly interconnected._
- **Should `AI Tool Config & Logging` be split into smaller, more focused modules?**
  _Cohesion score 0.05817028027498678 - nodes in this community are weakly interconnected._
- **Should `Owner Campsite Routes & Schemas` be split into smaller, more focused modules?**
  _Cohesion score 0.06938775510204082 - nodes in this community are weakly interconnected._