import { z } from 'zod'
import { forgotPasswordBody, loginBody, registerBody, resetPasswordBody } from '../modules/auth/schemas.js'
import { createBookingBody } from '../modules/bookings/schemas.js'
import { campsiteBody } from '../modules/owner/campsites.schemas.js'

const schema = (s: z.ZodType) => z.toJSONSchema(s, { target: 'openapi-3.0' })

const errorResponse = {
  description: 'Error',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
    },
  },
}

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VietCamp API',
    version: '1.0.0',
    description: 'Backend REST API. Request/response schemas for the auth module are generated from the zod schemas in modules/auth/schemas.ts.',
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Auth' }, { name: 'Me' }, { name: 'Uploads' }, { name: 'Health' }, { name: 'AI Tools' }, { name: 'Owner Campsites' }, { name: 'Bookings (test utility)' }, { name: 'Chat (test utility, live GCP cost)' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      LoginBody: schema(loginBody),
      RegisterBody: schema(registerBody),
      ForgotPasswordBody: schema(forgotPasswordBody),
      ResetPasswordBody: schema(resetPasswordBody),
      ErrorResponse: {
        type: 'object',
        properties: { error: { type: 'string' }, message: { type: 'string' } },
        required: ['error', 'message'],
      },
      SessionUser: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          role: { type: 'string', enum: ['camper', 'owner', 'admin'] },
          status: { type: 'string', enum: ['active', 'suspended'] },
          fullName: { type: 'string' },
        },
        required: ['id', 'role', 'status', 'fullName'],
      },
      LoginResponse: {
        type: 'object',
        properties: {
          accessToken: { type: 'string', description: 'JWT, valid for about an hour.' },
          expiresAt: { type: 'integer', description: 'Unix timestamp the access token expires at.' },
          user: { $ref: '#/components/schemas/SessionUser' },
        },
        required: ['accessToken', 'user'],
      },
      PublicCampsite: {
        type: 'object',
        description: 'The AI Built-in Tool Catalog surface (public_campsites) - listed campsites only.',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          province: { type: 'string' },
          district: { type: 'string', nullable: true },
          address: { type: 'string' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          category: { type: 'string', enum: ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] },
          description: { type: 'string' },
          areaHa: { type: 'number', nullable: true },
          basePriceVnd: { type: 'integer' },
          maxCapacity: { type: 'integer' },
          services: { type: 'array', items: { type: 'string' } },
          isActive: { type: 'boolean' },
          ownerBusinessName: { type: 'string', nullable: true },
          verificationStatus: { type: 'string' },
          isVerified: { type: 'boolean' },
          reviewCount: { type: 'integer' },
          avgRating: { type: 'number', nullable: true },
          avgCleanliness: { type: 'number', nullable: true },
          avgInfrastructure: { type: 'number', nullable: true },
          facilities: { type: 'array', items: { type: 'string' } },
          accessibility: { type: 'array', items: { type: 'string' } },
          coverPhotoPath: { type: 'string', nullable: true },
        },
      },
      AvailabilityDay: {
        type: 'object',
        properties: {
          day: { type: 'string', format: 'date' },
          capacity: { type: 'integer' },
          booked: { type: 'integer' },
          remaining: { type: 'integer' },
          isClosed: { type: 'boolean' },
        },
        required: ['day', 'capacity', 'booked', 'remaining', 'isClosed'],
      },
      CampsiteBody: schema(campsiteBody),
      CreateBookingBody: schema(createBookingBody),
      Campsite: {
        type: 'object',
        description: "The owner's own view of one of their campsites (GET/POST/PUT response).",
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          province: { type: 'string' },
          district: { type: 'string', nullable: true },
          address: { type: 'string' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          category: { type: 'string', enum: ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] },
          description: { type: 'string' },
          areaHa: { type: 'number', nullable: true },
          basePriceVnd: { type: 'integer' },
          maxCapacity: { type: 'integer' },
          services: { type: 'array', items: { type: 'string' } },
          listingStatus: { type: 'string', enum: ['draft', 'listed', 'hidden'] },
          amenityIds: { type: 'array', items: { type: 'integer' } },
          photos: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string' },
                url: { type: 'string' },
                isCover: { type: 'boolean' },
                sortOrder: { type: 'integer' },
              },
            },
          },
          stayOptions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                description: { type: 'string', nullable: true },
                priceVnd: { type: 'integer' },
                sortOrder: { type: 'integer' },
              },
            },
          },
          nearbyPlaces: {
            type: 'array',
            items: {
              type: 'object',
              properties: { name: { type: 'string' }, distanceLabel: { type: 'string' } },
            },
          },
        },
      },
      CampsiteOptions: {
        type: 'object',
        description: 'Form options for creating/editing a campsite.',
        properties: {
          provinces: { type: 'array', items: { type: 'string' } },
          categories: {
            type: 'array',
            items: { type: 'object', properties: { value: { type: 'string' }, label: { type: 'string' } } },
          },
          amenities: {
            type: 'object',
            properties: {
              facility: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } } },
              accessibility: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } } },
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Liveness check',
        responses: { '200': { description: 'OK', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } } },
      },
    },
    '/api/v1/me': {
      get: {
        tags: ['Me'],
        summary: 'The signed-in user',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'The current profile', content: { 'application/json': { schema: { $ref: '#/components/schemas/SessionUser' } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in with email and password',
        description: 'On success, also sets the `vc_refresh` HttpOnly cookie used by /auth/refresh. The cookie is never returned in the response body.',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginBody' } } } },
        responses: {
          '200': { description: 'Signed in', content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginResponse' } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Create a camper or owner account',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterBody' } } } },
        responses: {
          '201': { description: 'Account created' },
          '400': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/api/v1/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Issue a new access token from the vc_refresh cookie',
        description: 'No request body — reads the `vc_refresh` cookie set by /auth/login. Only usable from a browser with the cookie attached.',
        responses: {
          '200': { description: 'New access token', content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginResponse' } } } },
          '401': errorResponse,
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke the current session',
        security: [{ bearerAuth: [] }],
        responses: {
          '204': { description: 'Signed out' },
          '401': errorResponse,
        },
      },
    },
    '/api/v1/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Request a password-reset email',
        description: 'Always returns 200, even for an email that is not registered, so the response cannot be used to find out which emails exist.',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ForgotPasswordBody' } } } },
        responses: { '200': { description: 'Always returned' } },
      },
    },
    '/api/v1/files/{bucket}/{path}': {
      get: {
        tags: ['Uploads'],
        summary: 'Read a file from a private bucket',
        description:
          'Only verification-docs and report-evidence are served this way; campsite-photos is public and is read ' +
          "directly from the `url` an upload returned. `path` may itself contain further '/' segments.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'bucket', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'path', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'The file bytes, with a matching Content-Type' },
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Set a new password',
        description: 'The bearer token is the recovery access token from the password-reset email link, not a normal session token.',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ResetPasswordBody' } } } },
        responses: {
          '204': { description: 'Password changed' },
          '400': errorResponse,
          '401': errorResponse,
        },
      },
    },
    '/internal/tools/search-campsites': {
      get: {
        tags: ['AI Tools'],
        summary: 'AI Built-in Tool Catalog: search listed campsites',
        description: 'Not called by the frontend - authenticated with TOOL_API_TOKEN, not a user JWT (BR-AI-06).',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'province', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string', enum: ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] } },
          { name: 'guests', in: 'query', schema: { type: 'integer' } },
          { name: 'maxPriceVnd', in: 'query', schema: { type: 'integer' } },
          { name: 'services', in: 'query', description: 'Comma-separated, e.g. "Firewood delivery,Kayak hire"', schema: { type: 'string' } },
          { name: 'verifiedOnly', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'description', in: 'query', description: 'Free-text, matched against the description column', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Up to 20 matching campsites', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/PublicCampsite' } } } } },
          '400': errorResponse,
          '401': errorResponse,
        },
      },
    },
    '/internal/tools/search-candidates': {
      post: {
        tags: ['AI Tools'],
        summary: 'WP23: lexical candidate search with a validated condition DSL',
        description: 'Not called by the frontend - authenticated with TOOL_API_TOKEN. Ranks listed campsites by ' +
          'full-text match against `lexicalTerms`, filtered by `conditions` (a static field/operator allowlist ' +
          'compiled to parameterized SQL - never raw text from the AI).',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  lexicalTerms: { type: 'array', items: { type: 'string' }, maxItems: 12 },
                  conditions: { type: 'array', maxItems: 20, items: { type: 'object' } },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Candidate campsite ids ranked by lexical relevance (null rank when no lexicalTerms given)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    candidates: {
                      type: 'array',
                      items: { type: 'object', properties: { campsiteId: { type: 'string', format: 'uuid' }, lexicalRank: { type: 'number', nullable: true } } },
                    },
                  },
                },
              },
            },
          },
          '400': errorResponse,
          '401': errorResponse,
        },
      },
    },
    '/internal/tools/campsites/hydrate': {
      post: {
        tags: ['AI Tools'],
        summary: 'WP23: batch-read current facts for campsites and check hard conditions against them',
        description: 'Not called by the frontend - authenticated with TOOL_API_TOKEN. Always reads PostgreSQL at ' +
          'call time; `checkedAt` on each result is the read timestamp, not a guarantee the data stays unchanged.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['campsiteIds'],
                properties: {
                  campsiteIds: { type: 'array', items: { type: 'string', format: 'uuid' }, minItems: 1, maxItems: 100 },
                  conditions: { type: 'array', maxItems: 20, items: { type: 'object' } },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'One result per requested id, in order; current is null if the id is missing, draft, or hidden',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    results: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          campsiteId: { type: 'string', format: 'uuid' },
                          current: { nullable: true, allOf: [{ $ref: '#/components/schemas/PublicCampsite' }] },
                          conditionChecks: {
                            type: 'array',
                            items: { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string' }, passed: { type: 'boolean' }, actual: {} } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '400': errorResponse,
          '401': errorResponse,
        },
      },
    },
    '/internal/tools/campsites/{id}': {
      get: {
        tags: ['AI Tools'],
        summary: 'AI Built-in Tool Catalog: get one listed campsite',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'The campsite', content: { 'application/json': { schema: { $ref: '#/components/schemas/PublicCampsite' } } } },
          '401': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/internal/tools/campsites/{id}/availability': {
      get: {
        tags: ['AI Tools'],
        summary: 'AI Built-in Tool Catalog: day-by-day availability',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          '200': { description: 'One row per day in [from, to)', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/AvailabilityDay' } } } } },
          '400': errorResponse,
          '401': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/owner/campsites': {
      get: {
        tags: ['Owner Campsites'],
        summary: "List the owner's campsites",
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'The owner campsite list',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    sites: { type: 'array', items: { $ref: '#/components/schemas/Campsite' } },
                    confirmedCount: { type: 'integer' },
                    lastConfirmed: { type: 'string', format: 'date-time', nullable: true },
                  },
                },
              },
            },
          },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
      post: {
        tags: ['Owner Campsites'],
        summary: 'Create a campsite',
        description: 'Each owner account can only have one campsite — a second POST returns 409 campsite_limit_reached.',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CampsiteBody' } } } },
        responses: {
          '201': {
            description: 'Campsite created',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    skippedPhotos: { type: 'array', items: { type: 'object', properties: { index: { type: 'integer' }, reason: { type: 'string' } } } },
                  },
                },
              },
            },
          },
          '400': errorResponse,
          '401': errorResponse,
          '403': { description: 'listingStatus was "hidden" — only an admin can hide a campsite', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '409': { description: 'campsite_limit_reached — the owner already has a campsite', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/v1/owner/campsites/options': {
      get: {
        tags: ['Owner Campsites'],
        summary: 'Form options for creating/editing a campsite (provinces, categories, amenities)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Form options', content: { 'application/json': { schema: { $ref: '#/components/schemas/CampsiteOptions' } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/api/v1/owner/campsites/confirm-active': {
      post: {
        tags: ['Owner Campsites'],
        summary: 'Confirm all of the owner\'s listed campsites are still active',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Number of campsites confirmed', content: { 'application/json': { schema: { type: 'object', properties: { confirmed: { type: 'integer' } } } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/api/v1/owner/campsites/{id}/active': {
      patch: {
        tags: ['Owner Campsites'],
        summary: 'Set whether a campsite is actively taking bookings',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { isActive: { type: 'boolean' } }, required: ['isActive'] } } } },
        responses: {
          '200': { description: 'Updated', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/owner/campsites/{id}': {
      get: {
        tags: ['Owner Campsites'],
        summary: 'Get one of the owner\'s campsites',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'The campsite', content: { 'application/json': { schema: { $ref: '#/components/schemas/Campsite' } } } },
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
      put: {
        tags: ['Owner Campsites'],
        summary: 'Update a campsite',
        description: 'Child rows (photos, stay options, nearby places, amenities) are replaced wholesale with the submitted set.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CampsiteBody' } } } },
        responses: {
          '200': {
            description: 'Updated',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    skippedPhotos: { type: 'array', items: { type: 'object', properties: { index: { type: 'integer' }, reason: { type: 'string' } } } },
                  },
                },
              },
            },
          },
          '400': errorResponse,
          '401': errorResponse,
          '403': { description: 'listingStatus was "hidden" — only an admin can hide a campsite', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '404': errorResponse,
        },
      },
      delete: {
        tags: ['Owner Campsites'],
        summary: 'Take a campsite off the listing',
        description: "Soft-delete only — sets listingStatus back to draft. Fails if the campsite has active bookings. Owners can't hard-delete (admin-only, separate work).",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Removed from the listing', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
          '409': { description: 'has_active_bookings — cancel or complete them first', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/v1/owner/campsites/{id}/view': {
      get: {
        tags: ['Owner Campsites'],
        summary: "Owner-only self-preview of a campsite (never the public detail page)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'month', in: 'query', required: true, description: 'YYYY-MM', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Site detail, owner info, reviews and a month calendar — see campsites.service.ts#getCampsiteView for the exact shape', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/owner/campsites/{id}/calendar': {
      get: {
        tags: ['Owner Campsites'],
        summary: "A campsite's booking calendar for one month",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'month', in: 'query', required: true, description: 'YYYY-MM', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Days with capacity/bookings and the bookings overlapping the month — see campsites.service.ts#getCalendar for the exact shape', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/owner/campsites/{id}/days/{date}': {
      put: {
        tags: ['Owner Campsites'],
        summary: 'Close a day or override its capacity',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'date', in: 'path', required: true, schema: { type: 'string', format: 'date' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { capacityOverride: { type: 'integer', nullable: true }, isClosed: { type: 'boolean' } },
                required: ['capacityOverride', 'isClosed'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'Updated', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
          '409': { description: 'The change would violate a DB capacity/inventory constraint', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/v1/bookings': {
      post: {
        tags: ['Bookings (test utility)'],
        summary: 'Create a booking by camper email and campsite name',
        description: 'TEMPORARY test/seed utility to help test owner-side features — not the real camper booking flow, not gated by auth, will be removed once the real camper booking feature ships.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateBookingBody' },
              example: { camperEmail: 'camper@example.com', campsiteName: 'Mua Cave', checkIn: '2026-12-10', checkOut: '2026-12-12', guests: 2 },
            },
          },
        },
        responses: {
          '201': {
            description: 'Booking created',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    ref: { type: 'string' },
                    status: { type: 'string' },
                    campsiteId: { type: 'string', format: 'uuid' },
                    camperId: { type: 'string', format: 'uuid' },
                  },
                },
              },
            },
          },
          '400': errorResponse,
          '404': errorResponse,
          '409': { description: 'not_enough_places — no capacity left for those dates', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/v1/chat': {
      post: {
        tags: ['Chat (test utility, live GCP cost)'],
        summary: 'Send one message to the WP23 ADK campsite agent',
        description: 'TEMPORARY test utility to manually try the real pipeline end to end: this ' +
          'backend forwards the message to the AI service, whose agent may call back into this ' +
          "backend's /internal/tools/* routes (search-candidates, campsite-chunks/resolve, " +
          'campsites/hydrate) before answering. Not gated by auth, not the real camper chat ' +
          'feature. Each call makes real Gemini/embedding/Vector Search/Ranking API requests on ' +
          'GCP and incurs real (small) cost.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  message: { type: 'string', example: 'Find a campsite near a waterfall, 400,000 to 600,000 VND, for 4 guests, with toilets' },
                  history: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: { role: { type: 'string', enum: ['user', 'assistant'] }, content: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'The agent reply',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    reply: { type: 'string' },
                    filters: { type: 'object' },
                    campsite_ids: { type: 'array', items: { type: 'string' } },
                  },
                },
              },
            },
          },
          '503': { description: 'AI_SERVICE_URL/AI_SERVICE_TOKEN not configured, or the AI service is unavailable', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
  },
}
