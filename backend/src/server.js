require('dotenv').config();
const { connectDB } = require('./config/db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 5000);

async function startServer() {
  try {
    await connectDB();
    const app = createApp();
    app.listen(PORT, () => {
      console.log(`QR Album API server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
