import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { importX509, jwtVerify } from 'jose';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dispatchSosAlert, resolveWebhookConfig } from './src/utils/sosDispatch.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase project ID from provisioned config
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(firebaseConfigPath)) {
  const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { projectId?: string };
  firebaseProjectId = parsed.projectId ?? '';
}

const BOOTSTRAP_ADMIN_EMAIL = 'vishupatel9766@gmail.com';
const PORT = Number(process.env.PORT || 3000);

// Cache Google Firebase public x509 certs
let cachedCerts: Record<string, string> = {};
let certsFetchedAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now - certsFetchedAt < 3600_000 && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys: ${resp.status}`);
  }
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsFetchedAt = now;
  return cachedCerts;
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  if (!firebaseProjectId) {
    throw new Error('Firebase projectId is not configured.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed bearer token.');
  }
  const headerJson = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
    kid?: string;
    alg?: string;
  };
  if (!headerJson.kid || headerJson.alg !== 'RS256') {
    throw new Error('Invalid token header.');
  }
  const certs = await getFirebasePublicCerts();
  const pem = certs[headerJson.kid];
  if (!pem) {
    throw new Error('Unknown signing key ID.');
  }
  const key = await importX509(pem, 'RS256');
  const { payload } = await jwtVerify(token, key, {
    audience: firebaseProjectId,
    issuer: `https://securetoken.google.com/${firebaseProjectId}`,
  });

  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('Token missing subject.');
  }
  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: payload.email_verified === true,
  };
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verified email required.' });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized request.',
    });
  }
}

// Input schemas
const SosDispatchSchema = z.object({
  eventId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  userName: z.string().min(1).max(80),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  addressLabel: z.string().min(1).max(200),
  note: z.string().max(500).default(''),
  contacts: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        phone: z.string().min(7).max(20),
        email: z.string().email().max(120),
      })
    )
    .max(10),
});

const NearbySafetySchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().min(200).max(5000).default(2500),
});

const AdminAuditVerifySchema = z.object({
  action: z.string().min(2).max(80),
  targetCollection: z.string().min(2).max(60),
  targetId: z.string().min(1).max(128),
  decision: z.enum(['verified', 'rejected', 'resolved', 'dismissed']),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  });

  const sosLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'SOS rate limit reached. Please use emergency dial 112/1091 directly.' },
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const mapsKeyConfigured = Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY);
    const webhookStatus = resolveWebhookConfig(process.env.SOS_WEBHOOK_URL);
    res.json({
      status: 'ok',
      firebaseConfigured: Boolean(firebaseProjectId),
      mapsConfigured: mapsKeyConfigured,
      externalSmsWebhookConfigured: webhookStatus.valid,
      sosMode: webhookStatus.valid ? 'firebase_and_webhook' : 'firebase_backend',
      policeDispatchIntegrated: false,
      serverTime: new Date().toISOString(),
    });
  });

  // Protected SOS dispatch endpoint: built-in Firebase/backend delivery + optional HTTPS webhook relay
  app.post('/api/sos/dispatch', sosLimiter, requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = SosDispatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid SOS dispatch payload.', issues: parsed.error.issues });
      return;
    }

    const data = parsed.data;
    const result = await dispatchSosAlert(
      {
        eventId: data.eventId,
        uid: req.user?.uid,
        userName: data.userName,
        lat: data.lat,
        lng: data.lng,
        addressLabel: data.addressLabel,
        note: data.note,
        contacts: data.contacts,
      },
      { webhookUrl: process.env.SOS_WEBHOOK_URL }
    );

    res.json(result);
  });

  // Server-side proxy for Google Places API (New) Nearby Search to avoid CORS trap (CF1)
  app.post('/api/places/nearby-safety', async (req: Request, res: Response) => {
    const parsed = NearbySafetySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid coordinates for nearby safety search.' });
      return;
    }
    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.json({ places: [], source: 'directory_only' });
      return;
    }

    try {
      const { lat, lng, radiusMeters } = parsed.data;
      const resp = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.nationalPhoneNumber',
        },
        body: JSON.stringify({
          includedTypes: ['police', 'hospital', 'subway_station'],
          maxResultCount: 8,
          locationRestriction: {
            circle: {
              center: { latitude: lat, longitude: lng },
              radius: radiusMeters,
            },
          },
        }),
      });

      if (resp.status === 429) {
        res.status(429).json({ error: 'Google Maps Places quota reached.', status: 'RESOURCE_EXHAUSTED' });
        return;
      }

      if (!resp.ok) {
        res.json({ places: [], source: 'directory_fallback', status: resp.status });
        return;
      }

      const payload = (await resp.json()) as {
        places?: Array<{
          id?: string;
          displayName?: { text?: string };
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
          types?: string[];
          nationalPhoneNumber?: string;
        }>;
      };

      const normalized = (payload.places ?? [])
        .filter((p) => p.location?.latitude != null && p.location?.longitude != null)
        .map((p) => ({
          id: p.id ?? `gplace-${Math.random().toString(36).slice(2, 8)}`,
          name: p.displayName?.text ?? 'Nearby Support Point',
          address: p.formattedAddress ?? 'Address provided by Google Maps',
          phone: p.nationalPhoneNumber,
          lat: p.location!.latitude!,
          lng: p.location!.longitude!,
          type: p.types?.includes('police')
            ? 'police'
            : p.types?.includes('hospital')
              ? 'hospital'
              : 'metro',
          source: 'google_places',
        }));

      res.json({ places: normalized, source: 'google_places' });
    } catch {
      res.json({ places: [], source: 'directory_fallback' });
    }
  });

  // Admin-only server verification gate
  app.post('/api/admin/audit-verify', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.user?.email !== BOOTSTRAP_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    const parsed = AdminAuditVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audit payload.' });
      return;
    }
    res.json({
      verifiedBy: req.user.email,
      verifiedAt: new Date().toISOString(),
      ...parsed.data,
    });
  });

  // Vite dev middleware vs static production bundle
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aashraya server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
