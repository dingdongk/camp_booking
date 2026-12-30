import { z } from 'zod'
import { adminCampsiteEdit, adminCampsiteListing, adminCampsiteView } from '../modules/admin/campsites.schemas.js'
import { dashboardResponse } from '../modules/admin/dashboard.service.js'
import { adminReportAction, adminReportsView } from '../modules/admin/reports.schemas.js'
import { adminReviewAction, adminReviewsView } from '../modules/admin/reviews.schemas.js'
import { adminUserCreate, adminUserEdit, adminUserView, adminUsersList } from '../modules/admin/users.schemas.js'
import { reviewVerificationBody, verificationListResponse } from '../modules/admin/verification.schemas.js'
import { forgotPasswordBody, loginBody, registerBody, resetPasswordBody } from '../modules/auth/schemas.js'
import { createBookingBody as createBookingBodyLegacy } from '../modules/bookings/schemas.js'
import { campsiteBody } from '../modules/owner/campsites.schemas.js'
import { createBookingBody } from '../modules/camper/bookings.schemas.js'
import { createReviewBody, updateReviewBody } from '../modules/community/reviews.schemas.js'
import { createReportBody } from '../modules/community/reports.schemas.js'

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

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VietCamp API',
    version: '1.0.0',
    description: 'Backend REST API. Request/response schemas for the auth module are generated from the zod schemas in modules/auth/schemas.ts.',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Auth' },
    { name: 'Admin' },
    { name: 'Me' },
    { name: 'Uploads' },
    { name: 'Health' },
    { name: 'AI Tools' },
    { name: 'Owner Campsites' },
    { name: 'Bookings' },
    { name: 'Bookings (test utility)' },
    { name: 'Reviews' },
    { name: 'Reports' },
    { name: 'Favorites' },
    { name: 'Campsites' },
    { name: 'Chat (test utility, live GCP cost)' },
  ],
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
      CampsiteBody: schema(campsiteBody),
      CreateBookingBodyLegacy: schema(createBookingBodyLegacy),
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
      CreateBookingBody: schema(createBookingBody),
      CreateReviewBody: schema(createReviewBody),
      UpdateReviewBody: schema(updateReviewBody),
      CreateReportBody: schema(createReportBody),
      CampsiteSummary: {
        type: 'object',
        description: 'Search results, home page featured/recommended lists, favorites and similar campsites all share this shape.',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          prov: { type: 'string' },
          addr: { type: 'string' },
          owner: { type: 'string' },
          price: { type: 'integer', description: 'Base price per night, VND.' },
          cap: { type: 'integer' },
          rating: { type: 'number' },
          nrev: { type: 'integer' },
          clean: { type: 'number' },
          infra: { type: 'number' },
          ver: { type: 'string', enum: ['approved', 'pending', 'rejected', 'none'] },
          listing: { type: 'string', enum: ['listed'] },
          active: { type: 'boolean' },
          cat: { type: 'string', enum: ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] },
          area: { type: 'string' },
          photos: {
            type: 'array',
            items: { type: 'object', properties: { url: { type: 'string' }, isCover: { type: 'boolean' } } },
          },
          since: { type: 'string', description: 'Month and year the listing was created, e.g. "Jan 2026".' },
          desc: { type: 'string' },
          fac: { type: 'array', items: { type: 'string' } },
          srv: { type: 'array', items: { type: 'string' } },
          acc: { type: 'array', items: { type: 'string' } },
          lat: { type: 'number' },
          lng: { type: 'number' },
          district: { type: 'string' },
          near: { type: 'array', items: { type: 'string' } },
          stay: {
            type: 'array',
            description: 'Each item is [name, description, priceVnd].',
            items: { type: 'array' },
          },
          placesLeft: { type: 'integer' },
        },
      },
      FilterOptions: {
        type: 'object',
        properties: {
          provinces: { type: 'array', items: { type: 'string' } },
          facilities: { type: 'array', items: { type: 'string' } },
          accessibility: { type: 'array', items: { type: 'string' } },
          categories: { type: 'array', items: { type: 'string' } },
        },
        required: ['provinces', 'facilities', 'accessibility', 'categories'],
      },
      CampsiteDetailResponse: {
        type: 'object',
        properties: {
          site: { $ref: '#/components/schemas/CampsiteSummary' },
          owner: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              joined: { type: 'string', description: 'Month and year the owner joined, e.g. "Jan 2026".' },
              siteCount: { type: 'integer', description: 'Number of listed campsites by this owner.' },
            },
          },
          reviews: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                bookingId: { type: 'string', format: 'uuid' },
                siteId: { type: 'string', format: 'uuid' },
                userId: { type: 'string', format: 'uuid' },
                rating: { type: 'integer' },
                clean: { type: 'integer' },
                infra: { type: 'integer' },
                date: { type: 'string', format: 'date' },
                text: { type: 'string' },
                author: { type: 'string' },
                ownerReply: { type: 'string', nullable: true },
              },
            },
          },
          similar: { type: 'array', items: { $ref: '#/components/schemas/CampsiteSummary' } },
          calendar: {
            type: 'array',
            description: 'One entry per day of the requested month.',
            items: {
              type: 'object',
              properties: {
                date: { type: 'string', format: 'date' },
                day: { type: 'integer' },
                cap: { type: 'integer' },
                booked: { type: 'integer' },
                left: { type: 'integer' },
                closed: { type: 'boolean' },
                past: { type: 'boolean' },
                kind: { type: 'string', enum: ['off', 'free', 'part'] },
              },
            },
          },
        },
      },
      CamperBooking: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          ref: { type: 'string' },
          siteId: { type: 'string', format: 'uuid' },
          camperId: { type: 'string', format: 'uuid' },
          from: { type: 'string', format: 'date' },
          to: { type: 'string', format: 'date' },
          guests: { type: 'integer' },
          status: { type: 'string', enum: ['pending', 'confirmed', 'rejected', 'cancelled', 'arrived', 'checked_in', 'completed'] },
          created: { type: 'string', format: 'date' },
          arrival: { type: 'string' },
          gear: { type: 'string' },
          note: { type: 'string' },
          arrived: { type: 'boolean' },
          checkedIn: { type: 'boolean' },
          checkedOut: { type: 'boolean' },
          reviewed: { type: 'boolean' },
          reason: { type: 'string', description: 'Owner rejection or cancellation reason, when present.' },
          site: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              name: { type: 'string' },
              addr: { type: 'string' },
              prov: { type: 'string' },
              ver: { type: 'string' },
              owner: { type: 'string' },
              price: { type: 'integer' },
              cap: { type: 'integer' },
              rating: { type: 'number' },
            },
          },
          ownerPhone: { type: 'string' },
          nights: { type: 'integer' },
          total: { type: 'integer', description: 'Total price, VND.' },
          actions: {
            type: 'object',
            properties: {
              cancel: { type: 'boolean' },
              arrive: { type: 'boolean' },
              checkout: { type: 'boolean' },
              review: { type: 'boolean' },
              rebook: { type: 'boolean' },
              checkin: { type: 'boolean' },
              complete: { type: 'boolean' },
            },
          },
        },
      },
      BookingDetailResponse: {
        type: 'object',
        properties: {
          booking: { $ref: '#/components/schemas/CamperBooking' },
          timeline: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                note: { type: 'string' },
                state: { type: 'string', enum: ['done', 'current', 'todo'] },
              },
            },
          },
          placesLeft: { type: 'integer' },
        },
      },
      MyReview: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          bookingId: { type: 'string', format: 'uuid' },
          siteId: { type: 'string', format: 'uuid' },
          userId: { type: 'string', format: 'uuid' },
          rating: { type: 'integer' },
          clean: { type: 'integer' },
          infra: { type: 'integer' },
          date: { type: 'string', format: 'date' },
          status: { type: 'string', enum: ['visible', 'hidden', 'deleted'] },
          flagged: { type: 'boolean' },
          text: { type: 'string' },
          siteName: { type: 'string' },
          siteAddr: { type: 'string' },
          bookingRef: { type: 'string' },
        },
      },
      MyReport: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          ref: { type: 'string' },
          siteId: { type: 'string', format: 'uuid' },
          siteName: { type: 'string' },
          userId: { type: 'string', format: 'uuid' },
          cat: { type: 'string', description: 'Human-readable report category label.' },
          date: { type: 'string', format: 'date-time' },
          status: { type: 'string', enum: ['pending', 'info', 'resolved', 'rejected', 'withdrawn'] },
          file: { type: 'string', description: 'Attached evidence file name, or "None".' },
          text: { type: 'string' },
          reply: { type: 'string' },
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
    '/api/v1/me/bookings': {
      get: {
        tags: ['Bookings'],
        summary: 'List the signed-in camper\'s booking history',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'All bookings made by this camper', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/CamperBooking' } } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
      post: {
        tags: ['Bookings'],
        summary: 'Create a booking',
        description:
          'arrivalWindow must be one of: "Before 14:00", "14:00 - 17:00", "17:00 - 20:00", "After 20:00". ' +
          'gear must be one of: "I bring my own tent", "I need to rent a tent", "Campervan / car".',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateBookingBody' },
              example: {
                campsiteId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
                checkIn: '2026-03-10',
                checkOut: '2026-03-12',
                guests: 2,
                contactName: 'Nguyen Van A',
                contactPhone: '0901234567',
                contactEmail: 'camper@example.com',
                arrivalWindow: 'Before 14:00',
                gear: 'I bring my own tent',
                note: 'Arriving by car.',
              },
            },
          },
        },
        responses: {
          '201': { description: 'Booking created', content: { 'application/json': { schema: { $ref: '#/components/schemas/CamperBooking' } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/me/bookings/{id}': {
      get: {
        tags: ['Bookings'],
        summary: 'Get one booking, with its status timeline',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Booking detail', content: { 'application/json': { schema: { $ref: '#/components/schemas/BookingDetailResponse' } } } },
          '401': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/me/bookings/{id}/cancel': {
      post: {
        tags: ['Bookings'],
        summary: 'Cancel a pending or confirmed booking',
        description: 'No request body - the camper does not need to give a reason to cancel their own booking.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Cancelled', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '404': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/api/v1/me/bookings/{id}/arrive': {
      post: {
        tags: ['Bookings'],
        summary: 'Confirm arrival at the campsite',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Arrival confirmed', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '404': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/api/v1/me/reviews': {
      get: {
        tags: ['Reviews'],
        summary: 'List the signed-in camper\'s own reviews',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Own reviews, plus completed stays still awaiting a review',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    reviews: { type: 'array', items: { $ref: '#/components/schemas/MyReview' } },
                    awaiting: { type: 'array', items: { $ref: '#/components/schemas/CamperBooking' } },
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
        tags: ['Reviews'],
        summary: 'Write a review for a completed stay',
        description: 'Only allowed within 30 days of check-out.',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateReviewBody' } } } },
        responses: {
          '201': { description: 'Review created', content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/api/v1/me/reviews/{id}': {
      put: {
        tags: ['Reviews'],
        summary: 'Edit a review',
        description: 'Only allowed within 30 days of posting.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateReviewBody' } } } },
        responses: {
          '200': { description: 'Review updated', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '404': errorResponse,
          '409': errorResponse,
        },
      },
      delete: {
        tags: ['Reviews'],
        summary: 'Soft-delete a review',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Review removed', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/me/reports': {
      get: {
        tags: ['Reports'],
        summary: 'List the signed-in camper\'s own campsite reports',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Own reports', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/MyReport' } } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
      post: {
        tags: ['Reports'],
        summary: 'Report a campsite',
        description:
          'category must be one of: inactive, overcrowding, inaccurate_info, other. ' +
          'Blocked with 409 report_pending while this camper already has a pending report for the same campsite.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateReportBody' },
              example: {
                campsiteId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
                category: 'inaccurate_info',
                body: 'The listed photos do not match the actual campsite - the lake shown is not accessible from this site.',
              },
            },
          },
        },
        responses: {
          '201': { description: 'Report submitted', content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } } },
          '400': errorResponse,
          '401': errorResponse,
          '403': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/api/v1/me/reports/{id}/withdraw': {
      patch: {
        tags: ['Reports'],
        summary: 'Withdraw your pending campsite report',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 204: { description: 'Report withdrawn' }, 400: errorResponse, 401: errorResponse, 403: errorResponse, 404: errorResponse, 409: errorResponse },
      },
    },
    '/api/v1/me/favorites/ids': {
      get: {
        tags: ['Favorites'],
        summary: 'List favorited campsite IDs',
        description: 'Returns an empty array when not signed in as a camper - no error is raised.',
        security: [{ bearerAuth: [] }, {}],
        responses: {
          '200': { description: 'Campsite IDs', content: { 'application/json': { schema: { type: 'array', items: { type: 'string', format: 'uuid' } } } } },
        },
      },
    },
    '/api/v1/me/favorites': {
      get: {
        tags: ['Favorites'],
        summary: 'List favorited campsites',
        description: 'Returns an empty array when not signed in as a camper - no error is raised.',
        security: [{ bearerAuth: [] }, {}],
        responses: {
          '200': { description: 'Favorited campsites', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/CampsiteSummary' } } } } },
        },
      },
      post: {
        tags: ['Favorites'],
        summary: 'Favorite a campsite',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', properties: { campsiteId: { type: 'string', format: 'uuid' } }, required: ['campsiteId'] } } },
        },
        responses: {
          '200': { description: 'Favorited', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
        },
      },
    },
    '/api/v1/me/favorites/{campsiteId}': {
      delete: {
        tags: ['Favorites'],
        summary: 'Unfavorite a campsite',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'campsiteId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Unfavorited', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/api/v1/campsites': {
      get: {
        tags: ['Campsites'],
        summary: 'Search listed campsites',
        parameters: [
          { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date', example: '2026-03-10' } },
          { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date', example: '2026-03-12' } },
          { name: 'guests', in: 'query', schema: { type: 'integer' } },
          {
            name: 'province',
            in: 'query',
            description: 'Free-text province name set by the owner - not a fixed code enum. List current as of writing this doc; call GET /campsites/options for the live list.',
            schema: {
              type: 'string',
              enum: ['Ba Ria - Vung Tau', 'Binh Duong', 'Ha Nam', 'Ha Noi', 'Ha Tinh', 'Hai Phong', 'Hoa Binh', 'Hung Yen', 'Lam Dong (Da Lat)', 'Ninh Binh', 'Quang Ninh', 'Vung Tau'],
            },
          },
          { name: 'keyword', in: 'query', schema: { type: 'string' } },
          { name: 'minPrice', in: 'query', schema: { type: 'integer' } },
          { name: 'maxPrice', in: 'query', schema: { type: 'integer' } },
          { name: 'minRating', in: 'query', schema: { type: 'number' } },
          { name: 'minCapacity', in: 'query', schema: { type: 'integer' } },
          { name: 'category', in: 'query', schema: { type: 'string', enum: ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] } },
          { name: 'verification', in: 'query', schema: { type: 'string', enum: ['approved', 'unverified', 'pending', 'rejected', 'none'] } },
          {
            name: 'facilities',
            in: 'query',
            description:
              'Comma-separated, e.g. "Wi-Fi,Parking". Values come from the amenities table, not a fixed code enum. ' +
              'List current as of writing this doc; call GET /campsites/options for the live list. ' +
              'Valid values as of writing: BBQ area, Campfire area, Drinking water, Electricity, Hot showers, Lifeguard on duty, On-site shop, Parking, Tent rental, Toilets, Wi-Fi.',
            schema: { type: 'string' },
          },
          {
            name: 'accessibility',
            in: 'query',
            description:
              'Comma-separated, e.g. "Wheelchair accessible path". Values come from the amenities table, not a fixed code enum. ' +
              'List current as of writing this doc; call GET /campsites/options for the live list. ' +
              'Valid values as of writing: Family friendly, Step-free washrooms, Vehicle access to pitch, Wheelchair accessible path.',
            schema: { type: 'string' },
          },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['rel', 'plo', 'phi', 'rate', 'cap'] } },
        ],
        responses: {
          '200': { description: 'Matching campsites', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/CampsiteSummary' } } } } },
          '400': errorResponse,
        },
      },
    },
    '/api/v1/campsites/options': {
      get: {
        tags: ['Campsites'],
        summary: 'Search filter options',
        responses: {
          '200': { description: 'Available provinces, facilities, accessibility options and categories', content: { 'application/json': { schema: { $ref: '#/components/schemas/FilterOptions' } } } },
        },
      },
    },
    '/api/v1/campsites/home': {
      get: {
        tags: ['Campsites'],
        summary: 'Home page content',
        responses: {
          '200': {
            description: 'Featured and recommended campsites, top destinations and recent testimonials',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    featured: { type: 'array', items: { $ref: '#/components/schemas/CampsiteSummary' } },
                    recommended: { type: 'array', items: { $ref: '#/components/schemas/CampsiteSummary' } },
                    destinations: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, count: { type: 'integer' }, photoUrl: { type: 'string', nullable: true }, photoUrls: { type: 'array', items: { type: 'string' } } } } },
                    testimonials: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/campsites/{id}': {
      get: {
        tags: ['Campsites'],
        summary: 'Get full campsite details',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'month', in: 'query', description: 'YYYY-MM, defaults to the current month', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Campsite detail', content: { 'application/json': { schema: { $ref: '#/components/schemas/CampsiteDetailResponse' } } } },
          '400': errorResponse,
          '404': errorResponse,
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
              schema: { $ref: '#/components/schemas/CreateBookingBodyLegacy' },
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
        tags: ['Chat'],
        summary: 'Send a message to the AI campsite assistant (Camper, authenticated)',
        description: 'Real Camper chat: requires a valid Bearer token (click Authorize above). ' +
          'Backend loads prior history for sessionId from Supabase (never trusts client-sent ' +
          'history), forwards the conversation to the AI service, and persists both the user ' +
          'message and the reply. Omit sessionId on the first call to start a new session; pass ' +
          'the sessionId returned here on later calls to keep context. Each call makes real ' +
          'Gemini/embedding/Vector Search/Ranking API requests on GCP and incurs real (small) cost.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  sessionId: { type: 'string', format: 'uuid', description: 'Omit to start a new session.' },
                  message: { type: 'string', example: 'Find a campsite near a waterfall, 400,000 to 600,000 VND, for 4 guests, with toilets' },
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
                    sessionId: { type: 'string', format: 'uuid' },
                  },
                },
              },
            },
          },
          '401': { description: 'Missing or invalid Bearer token', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '404': { description: 'sessionId does not exist or belongs to another camper', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '503': { description: 'AI_SERVICE_URL/AI_SERVICE_TOKEN not configured, or the AI service is unavailable', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
  },
}
