// routes/auth.js
// Handles: POST /api/auth/register and POST /api/auth/login

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { sql, poolPromise } = require('../config/db');
require('dotenv').config();

// ─────────────────────────────────────────────
// POST /api/auth/register
// Creates a new user account
// ─────────────────────────────────────────────
router.post('/register', async (req, res) => {
    try {
        const { name, email, password, weekly_hours } = req.body;

        // 1. Validate required fields
        if (!name || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Name, email, and password are required.'
            });
        }

        // 2. Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.'
            });
        }

        // 3. Validate password length
        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters.'
            });
        }

        const pool = await poolPromise;

        // 4. Check if email already exists
        const existingUser = await pool.request()
            .input('email', sql.NVarChar, email)
            .query('SELECT user_id FROM Users WHERE email = @email');

        if (existingUser.recordset.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists.'
            });
        }

        // 5. Hash the password (never store plain text passwords)
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);

        // 6. Insert new user into database
        const result = await pool.request()
            .input('name', sql.NVarChar, name)
            .input('email', sql.NVarChar, email)
            .input('password_hash', sql.NVarChar, password_hash)
            .input('weekly_hours', sql.Decimal, weekly_hours || 0)
            .query(`
        INSERT INTO Users (name, email, password_hash, weekly_hours)
        OUTPUT INSERTED.user_id, INSERTED.name, INSERTED.email
        VALUES (@name, @email, @password_hash, @weekly_hours)
      `);

        const newUser = result.recordset[0];

        // 7. Generate JWT token
        const token = jwt.sign(
            { id: newUser.user_id, email: newUser.email },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        // 8. Return success response
        res.status(201).json({
            success: true,
            message: 'Account created successfully!',
            token,
            user: {
                id: newUser.user_id,
                name: newUser.name,
                email: newUser.email
            }
        });

    } catch (err) {
        console.error('Register error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Please try again.'
        });
    }
});

// ─────────────────────────────────────────────
// POST /api/auth/login
// Logs in an existing user
// ─────────────────────────────────────────────
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // 1. Validate required fields
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        const pool = await poolPromise;

        // 2. Find user by email
        const result = await pool.request()
            .input('email', sql.NVarChar, email)
            .query('SELECT * FROM Users WHERE email = @email');

        if (result.recordset.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        const user = result.recordset[0];

        // 3. Compare password with hashed password
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        // 4. Generate JWT token
        const token = jwt.sign(
            { id: user.user_id, email: user.email },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        // 5. Return success response
        res.status(200).json({
            success: true,
            message: 'Login successful!',
            token,
            user: {
                id: user.user_id,
                name: user.name,
                email: user.email,
                weekly_hours: user.weekly_hours
            }
        });

    } catch (err) {
        console.error('Login error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Please try again.'
        });
    }
});

module.exports = router;