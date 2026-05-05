// server.js
const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();

// ── Middleware ──────────────────────────────────────
app.use(cors());
app.use(express.json());

// ── Serve Frontend Files ────────────────────────────
app.use(express.static(path.join(__dirname, '../frontend')));

// ── API Routes ──────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/goals', require('./routes/goals'));
app.use('/api/skills', require('./routes/skills'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/progress', require('./routes/progress'));

// ── Start Server ────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});

// ── Initialize DB ────────────────────────────────────
require('./config/db');