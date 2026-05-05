// routes/goals.js
// Handles all CRUD operations for Goals

const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');

// ─────────────────────────────────────────────
// GET /api/goals
// Get all goals for the logged-in user
// ─────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
    try {
        const pool = await poolPromise;

        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT 
          goal_id,
          title,
          description,
          target_level,
          deadline,
          status
        FROM Goals
        WHERE user_id = @user_id
        ORDER BY deadline ASC
      `);

        res.status(200).json({
            success: true,
            count: result.recordset.length,
            data: result.recordset
        });

    } catch (err) {
        console.error('Get goals error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not fetch goals.'
        });
    }
});

// ─────────────────────────────────────────────
// POST /api/goals
// Create a new goal
// ─────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { title, description, target_level, deadline, status } = req.body;

        // Validate required fields
        if (!title || !deadline) {
            return res.status(400).json({
                success: false,
                message: 'Title and deadline are required.'
            });
        }

        const pool = await poolPromise;

        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .input('title', sql.NVarChar, title)
            .input('description', sql.NVarChar, description || '')
            .input('target_level', sql.Decimal, parseFloat(target_level) || 0)
            .input('deadline', sql.Date, deadline)
            .input('status', sql.NVarChar, status || 'In Progress')
            .query(`
        INSERT INTO Goals 
          (user_id, title, description, target_level, deadline, status)
        OUTPUT 
          INSERTED.goal_id,
          INSERTED.title,
          INSERTED.description,
          INSERTED.target_level,
          INSERTED.deadline,
          INSERTED.status
        VALUES 
          (@user_id, @title, @description, @target_level, @deadline, @status)
      `);

        res.status(201).json({
            success: true,
            message: 'Goal created successfully!',
            data: result.recordset[0]
        });

    } catch (err) {
        console.error('Create goal error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not create goal.'
        });
    }
});

// ─────────────────────────────────────────────
// PUT /api/goals/:id
// Update an existing goal
// ─────────────────────────────────────────────
router.put('/:id', authMiddleware, async (req, res) => {
    try {
        const { title, description, target_level, deadline, status } = req.body;
        const goal_id = req.params.id;

        // Validate required fields
        if (!title || !deadline) {
            return res.status(400).json({
                success: false,
                message: 'Title and deadline are required.'
            });
        }

        const pool = await poolPromise;

        // Make sure the goal belongs to this user
        const check = await pool.request()
            .input('goal_id', sql.Int, goal_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT goal_id FROM Goals 
        WHERE goal_id = @goal_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Goal not found or access denied.'
            });
        }

        // Update the goal
        await pool.request()
            .input('goal_id', sql.Int, goal_id)
            .input('user_id', sql.Int, req.user.id)
            .input('title', sql.NVarChar, title)
            .input('description', sql.NVarChar, description || '')
            .input('target_level', sql.NVarChar, target_level || '')
            .input('deadline', sql.Date, deadline)
            .input('status', sql.NVarChar, status || 'In Progress')
            .query(`
        UPDATE Goals SET
          title        = @title,
          description  = @description,
          target_level = @target_level,
          deadline     = @deadline,
          status       = @status
        WHERE goal_id = @goal_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Goal updated successfully!'
        });

    } catch (err) {
        console.error('Update goal error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not update goal.'
        });
    }
});

// ─────────────────────────────────────────────
// DELETE /api/goals/:id
// Delete a goal
// ─────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const goal_id = req.params.id;
        const pool = await poolPromise;

        // Make sure the goal belongs to this user
        const check = await pool.request()
            .input('goal_id', sql.Int, goal_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT goal_id FROM Goals 
        WHERE goal_id = @goal_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Goal not found or access denied.'
            });
        }

        // Delete the goal
        await pool.request()
            .input('goal_id', sql.Int, goal_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        DELETE FROM Goals 
        WHERE goal_id = @goal_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Goal deleted successfully!'
        });

    } catch (err) {
        console.error('Delete goal error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not delete goal.'
        });
    }
});

module.exports = router;