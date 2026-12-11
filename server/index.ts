import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { initDatabase } from './db';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import roleRoutes from './routes/roleRoutes';
import paymentRoutes from './routes/paymentRoutes';
import budgetRoutes from './routes/budgetRoutes';
import vendorRoutes from './routes/vendorRoutes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Uploads static directory
const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'vvk-engg',
    host: req.hostname,
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/vendors', vendorRoutes);

// Serve frontend in production
const publicDir = path.resolve(process.cwd(), 'dist/public');
if (fs.existsSync(publicDir)) {
  console.log('[VVK Server] Serving production static files from', publicDir);
  app.use(express.static(publicDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.json({ message: 'VVK Engineering CRM API running. Vite client is in development mode.' });
  });
}

// Global error handler
app.use((err: any, req: any, res: any, next: any) => {
  console.error('[VVK Engineering Server Error]', err);
  res.status(500).json({ success: false, message: err.message || 'Internal server error' });
});

// Start Server
async function start() {
  try {
    await initDatabase();
    app.listen(PORT, () => {
      console.log(`===============================================`);
      console.log(`  VVK Engineering / Payments Portal            `);
      console.log(`  Server listening on http://0.0.0.0:${PORT}   `);
      console.log(`  Subdomain target: vvkenggpayments.vvkindustries.com`);
      console.log(`===============================================`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
