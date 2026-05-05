// routes/skills.js
// Handles Skills library + User_Skills (linking skills to users)

const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');

// ─────────────────────────────────────────────
// GET /api/skills
// Get all skills from the library
// ─────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
    try {
        const pool = await poolPromise;

        const result = await pool.request()
            .query(`
        SELECT skill_id, name, category, difficulty_level
        FROM Skills
        ORDER BY category, name
      `);

        res.status(200).json({
            success: true,
            count: result.recordset.length,
            data: result.recordset
        });

    } catch (err) {
        console.error('Get skills error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not fetch skills.'
        });
    }
});

// ─────────────────────────────────────────────
// GET /api/skills/my-skills
// Get all skills linked to the logged-in user
// ─────────────────────────────────────────────
router.get('/my-skills', authMiddleware, async (req, res) => {
    try {
        const pool = await poolPromise;

        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT 
          us.us_id,
          us.skill_id,
          s.name        AS skill_name,
          s.category,
          s.difficulty_level,
          us.current_level,
          us.weekly_rate
        FROM User_Skills us
        INNER JOIN Skills s ON us.skill_id = s.skill_id
        WHERE us.user_id = @user_id
        ORDER BY s.category, s.name
      `);

        res.status(200).json({
            success: true,
            count: result.recordset.length,
            data: result.recordset
        });

    } catch (err) {
        console.error('Get user skills error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not fetch your skills.'
        });
    }
});

// ─────────────────────────────────────────────
// POST /api/skills/my-skills
// Add a skill to the logged-in user's profile
// ─────────────────────────────────────────────
router.post('/my-skills', authMiddleware, async (req, res) => {
    try {
        const { skill_id, current_level, weekly_rate } = req.body;

        // Validate required fields
        if (!skill_id) {
            return res.status(400).json({
                success: false,
                message: 'skill_id is required.'
            });
        }

        const pool = await poolPromise;

        // Check if skill already added by this user
        const existing = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .input('skill_id', sql.Int, skill_id)
            .query(`
        SELECT us_id FROM User_Skills 
        WHERE user_id = @user_id AND skill_id = @skill_id
      `);

        if (existing.recordset.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'You already have this skill in your profile.'
            });
        }

        // Add the skill
        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .input('skill_id', sql.Int, skill_id)
            .input('current_level', sql.Decimal, parseFloat(current_level) || 0)
            .input('weekly_rate', sql.Decimal, parseFloat(weekly_rate) || 0)
            .query(`
        INSERT INTO User_Skills (user_id, skill_id, current_level, weekly_rate)
        OUTPUT 
          INSERTED.us_id,
          INSERTED.skill_id,
          INSERTED.current_level,
          INSERTED.weekly_rate
        VALUES (@user_id, @skill_id, @current_level, @weekly_rate)
      `);

        res.status(201).json({
            success: true,
            message: 'Skill added to your profile successfully!',
            data: result.recordset[0]
        });

    } catch (err) {
        console.error('Add user skill error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not add skill.'
        });
    }
});

// ─────────────────────────────────────────────
// PUT /api/skills/my-skills/:id
// Update a user's skill level or weekly rate
// ─────────────────────────────────────────────
router.put('/my-skills/:id', authMiddleware, async (req, res) => {
    try {
        const { current_level, weekly_rate } = req.body;
        const us_id = req.params.id;

        const pool = await poolPromise;

        // Make sure this skill belongs to the user
        const check = await pool.request()
            .input('us_id', sql.Int, us_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT us_id FROM User_Skills 
        WHERE us_id = @us_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Skill not found or access denied.'
            });
        }

        await pool.request()
            .input('us_id', sql.Int, us_id)
            .input('user_id', sql.Int, req.user.id)
            .input('current_level', sql.Decimal, parseFloat(current_level) || 0)
            .input('weekly_rate', sql.Decimal, parseFloat(weekly_rate) || 0)
            .query(`
        UPDATE User_Skills SET
          current_level = @current_level,
          weekly_rate   = @weekly_rate
        WHERE us_id = @us_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Skill updated successfully!'
        });

    } catch (err) {
        console.error('Update skill error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not update skill.'
        });
    }
});

// ─────────────────────────────────────────────
// DELETE /api/skills/my-skills/:id
// Remove a skill from the user's profile
// ─────────────────────────────────────────────
router.delete('/my-skills/:id', authMiddleware, async (req, res) => {
    try {
        const us_id = req.params.id;
        const pool = await poolPromise;

        // Make sure this skill belongs to the user
        const check = await pool.request()
            .input('us_id', sql.Int, us_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT us_id FROM User_Skills 
        WHERE us_id = @us_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Skill not found or access denied.'
            });
        }

        await pool.request()
            .input('us_id', sql.Int, us_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        DELETE FROM User_Skills 
        WHERE us_id = @us_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Skill removed from your profile successfully!'
        });

    } catch (err) {
        console.error('Delete skill error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not remove skill.'
        });
    }
});

module.exports = router;