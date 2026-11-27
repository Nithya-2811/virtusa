import app from './app.js';
import { seedDatabase } from './db/seed.js';
import { schedulerWorker } from './workers/scheduler.worker.js';

const PORT = process.env.PORT || 3000;

// Initialize and seed database
try {
    seedDatabase();
} catch (err) {
    console.error('Error during database initialization/seed:', err);
}

// Start background workers
schedulerWorker.start(30000); // Check scheduled events every 30s

// Start HTTP server
const server = app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`UC-14 Telecom Self-Care Portal is running on port ${PORT}`);
    console.log(`- Web App (Customer/Agent/Admin/Test Control): http://localhost:${PORT}`);
    console.log(`- REST API Gateway: http://localhost:${PORT}/api/v1`);
    console.log(`- API Documentation: http://localhost:${PORT}/docs/openapi.yaml`);
    console.log(`=======================================================`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('Shutting down server gracefully...');
    schedulerWorker.stop();
    server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
    console.log('Received SIGINT. Shutting down...');
    schedulerWorker.stop();
    server.close(() => process.exit(0));
});
