const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const env = require('./config/env');
const routes = require('./routes');
const errors = require('./middleware/errors');
const requestId = require('./lib/request-id');
const { pool } = require('./db');
const app = express();

app.disable('x-powered-by');
app.use(requestId);
app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = new Set(env.CLIENT_ORIGIN.split(',').map(value => value.trim()).filter(Boolean));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    const error = new Error('Origin is not allowed by CORS.'); error.status = 403; return callback(error);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600
}));
// Apply the request limit before parsing bodies so abusive clients cannot
// consume JSON/urlencoded parsing work without first passing the limiter.
app.use(rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, message: { success: false, message: 'Request limit reached. Please slow down.' } }));
app.use(express.json({ limit: '1mb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '32kb', parameterLimit: 100 }));
app.get('/', (req, res) => res.json({ name: 'DevMind AI API', status: 'online', docs: '/health' }));
app.get('/health', (req, res) => res.json({ success: true, status: 'ok', service: 'devmind-api', requestId: req.requestId }));
app.get('/ready', async (req, res) => {
  if (app.locals.isShuttingDown) return res.status(503).json({ success: false, status: 'shutting_down', requestId: req.requestId });
  try {
    await pool.query('SELECT 1');
    res.json({ success: true, status: 'ready', database: 'connected', pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: pool.options.max }, requestId: req.requestId });
  } catch {
    res.status(503).json({ success: false, status: 'not_ready', database: 'unavailable', requestId: req.requestId });
  }
});
app.use('/api', routes);
app.use((req, res) => res.status(404).json({ success: false, message: 'Endpoint not found.' }));
app.use(errors);
module.exports = app;
