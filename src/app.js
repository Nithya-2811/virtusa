import express from 'express';
import cors from 'cors';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import apiRouter from './routes/api.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Request ID and correlation tracking middleware
app.use((req, res, next) => {
    req.id = req.headers['x-request-id'] || crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
const publicDir = path.join(__dirname, '../public');
app.use(express.static(publicDir));

// Serve docs and bills
const docsDir = path.join(__dirname, '../docs');
app.use('/docs', express.static(docsDir));

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'UP',
        service: 'UC-14 Telecom Self-Care Modular Monolith',
        timestamp: new Date().toISOString()
    });
});

// Mount API Gateway routes
app.use('/api/v1', apiRouter);

// Fallback route for SPA
app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/docs/')) {
        return next();
    }
    res.sendFile(path.join(publicDir, 'index.html'));
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error(`[${req.id}] Unhandled error:`, err);
    res.status(err.status || 500).json({
        success: false,
        error: err.message || 'Internal Server Error',
        requestId: req.id,
        timestamp: new Date().toISOString()
    });
});

export default app;
