import { z } from 'zod'
import { adminCampsiteEdit, adminCampsiteListing, adminCampsiteView } from '../modules/admin/campsites.schemas.js'
import { dashboardResponse } from '../modules/admin/dashboard.service.js'
import { adminReportAction, adminReportsView } from '../modules/admin/reports.schemas.js'
import { adminReviewAction, adminReviewsView } from '../modules/admin/reviews.schemas.js'
import { adminUserCreate, adminUserEdit, adminUserView, adminUsersList } from '../modules/admin/users.schemas.js'
import { reviewVerificationBody, verificationListResponse } from '../modules/admin/verification.schemas.js'
import { forgotPasswordBody, loginBody, registerBody, resetPasswordBody } from '../modules/auth/schemas.js'

// zod has a built-in JSON Schema generator; 'openapi-3.0' shapes it as an OpenAPI Schema Object directly.
const schema = (s: z.ZodType) => z.toJSONSchema(s, { target: 'openapi-3.0' })

const adminCampsitePathId = { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } }

const adminUserPathId = { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } }

const errorResponse = {
  description: 'Error',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
    },
  },
}

// Convention for new modules: add their zod schemas to components.schemas and a path entry here,
// in the same change that adds the route — see .claude/todolist (Swagger task) for the rationale.
export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VietCamp API',
    version: '1.0.0',
    description: 'Backend REST API. Request/response schemas for the auth module are generated from the zod schemas in modules/auth/schemas.ts.',
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Auth' }, { name: 'Admin' }, { name: 'Me' }, { name: 'Uploads' }, { name: 'Health' }, { name: 'AI Tools' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      AdminDashboard: schema(dashboardResponse),
      AdminReports: schema(adminReportsView),
      AdminReportAction: schema(adminReportAction),
      AdminReviews: schema(adminReviewsView),
      AdminReviewAction: schema(adminReviewAction),
      AdminUser: schema(adminUserView),
      AdminUsersList: schema(adminUsersList),
      AdminUserCreate: schema(adminUserCreate),
      AdminUserEdit: schema(adminUserEdit),
      AdminCampsite: schema(adminCampsiteView),
      AdminCampsiteEdit: schema(adminCampsiteEdit),
      AdminCampsiteListing: schema(adminCampsiteListing),
      AdminVerificationList: schema(verificationListResponse),
      AdminVerificationDecision: schema(reviewVerificationBody),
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
    '/api/v1/admin/dashboard': {
      get: {
        tags: ['Admin'],
        summary: 'Get platform dashboard statistics',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Platform totals, moderation queues and booking trends',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminDashboard' } } },
          },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/api/v1/admin/campsites': {
      get: {
        tags: ['Admin'],
        summary: 'List all campsite listings with owner and verification status',
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: 'query', name: 'q', schema: { type: 'string' }, description: 'Campsite, owner or province' },
          { in: 'query', name: 'listing', schema: { type: 'string', enum: ['listed', 'draft', 'hidden'] } },
          { in: 'query', name: 'verification', schema: { type: 'string', enum: ['none', 'pending', 'approved', 'rejected'] } },
        ],
        responses: {
          200: {
            description: 'Campsites',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/AdminCampsite' } } } },
          },
          400: errorResponse, 401: errorResponse, 403: errorResponse,
        },
      },
    },
    '/api/v1/admin/campsites/{id}': {
      parameters: [adminCampsitePathId],
      get: {
        tags: ['Admin'],
        summary: 'View any campsite, including drafts and hidden listings',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Campsite details', content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminCampsite' } } } },
          400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse,
        },
      },
      patch: {
        tags: ['Admin'],
        summary: 'Correct campsite details',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminCampsiteEdit' } } },
        },
        responses: { 204: { description: 'Updated' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Permanently delete a campsite without booking history',
        security: [{ bearerAuth: [] }],
        responses: { 204: { description: 'Deleted' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse },
      },
    },
    '/api/v1/admin/campsites/{id}/listing': {
      parameters: [adminCampsitePathId],
      patch: {
        tags: ['Admin'],
        summary: 'Change campsite listing visibility',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminCampsiteListing' } } },
        },
        responses: { 204: { description: 'Listing status updated' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse },
      },
    },
    '/api/v1/admin/users': {
      get: {
        tags: ['Admin'],
        summary: 'List users with search, role, status and pagination',
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: 'query', name: 'q', schema: { type: 'string', maxLength: 160 } },
          { in: 'query', name: 'role', schema: { type: 'string', enum: ['camper', 'owner', 'admin'] } },
          { in: 'query', name: 'status', schema: { type: 'string', enum: ['active', 'suspended'] } },
          { in: 'query', name: 'page', schema: { type: 'integer', minimum: 1, default: 1 } },
        ],
        responses: {
          200: { description: 'User page and account totals', content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminUsersList' } } } },
          400: errorResponse, 401: errorResponse, 403: errorResponse,
        },
      },
      post: {
        tags: ['Admin'],
        summary: 'Create a Supabase Auth account and VietCamp profile',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminUserCreate' } } } },
        responses: {
          201: { description: 'Account created', content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } }, required: ['id'] } } } },
          400: errorResponse, 401: errorResponse, 403: errorResponse, 409: errorResponse, 502: errorResponse,
        },
      },
    },
    '/api/v1/admin/users/{id}': {
      parameters: [adminUserPathId],
      get: {
        tags: ['Admin'],
        summary: 'View account details',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Account details', content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminUser' } } } },
          400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse,
        },
      },
      patch: {
        tags: ['Admin'],
        summary: 'Edit account details, change role or suspend/reactivate',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminUserEdit' } } } },
        responses: { 204: { description: 'Account updated' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse, 502: errorResponse },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Permanently delete a user without platform history',
        security: [{ bearerAuth: [] }],
        responses: { 204: { description: 'Account deleted' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse, 502: errorResponse },
      },
    },
    '/api/v1/admin/reports': {
      get: {
        tags: ['Admin'],
        summary: 'List reported campsites and their current status',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Reports', content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminReports' } } } },
          401: errorResponse, 403: errorResponse,
        },
      },
    },
    '/api/v1/admin/reports/{id}': {
      parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } }],
      patch: {
        tags: ['Admin'],
        summary: 'Resolve, reject, request information or hide the reported campsite',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminReportAction' } } } },
        responses: { 204: { description: 'Action saved and reporter notification recorded' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse },
      },
    },
    '/api/v1/admin/reviews': {
      get: {
        tags: ['Admin'],
        summary: 'List reviews with moderation status and booking verification',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Reviews', content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminReviews' } } } },
          401: errorResponse, 403: errorResponse,
        },
      },
    },
    '/api/v1/admin/reviews/{id}': {
      parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } }],
      patch: {
        tags: ['Admin'],
        summary: 'Hide, restore or dismiss the flag on a review',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminReviewAction' } } } },
        responses: { 204: { description: 'Review updated' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse },
      },
    },
    '/api/v1/admin/verification': {
      get: {
        tags: ['Admin'],
        summary: 'List campsite verification requests and documents',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Verification queue',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminVerificationList' } } },
          },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/api/v1/admin/verification/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Approve, reject or reopen the latest campsite verification request',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminVerificationDecision' } } },
        },
        responses: {
          204: { description: 'Decision saved' },
          400: errorResponse,
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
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
  },
}
