// routes/progress.js
// Handles weekly progress logging and tracking

const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');

// ─────────────────────────────────────────────
// GET /api/progress
// Get all progress logs for the logged-in user
// ─────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
    try {
        const pool = await poolPromise;

        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT 
          pl.log_id,
          pl.week_date,
          pl.actual_hours,
          pl.expected_hours,
          pl.actual_level,
          s.name  AS skill_name,
          s.category,
          -- Calculate progress percentage
          CASE 
            WHEN pl.expected_hours > 0 
            THEN ROUND((pl.actual_hours / pl.expected_hours) * 100, 1)
            ELSE 0 
          END AS progress_percentage
        FROM Progress_Logs pl
        INNER JOIN Skills s ON pl.skill_id = s.skill_id
        WHERE pl.user_id = @user_id
        ORDER BY pl.week_date DESC
      `);

        res.status(200).json({
            success: true,
            count: result.recordset.length,
            data: result.recordset
        });

    } catch (err) {
        console.error('Get progress error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not fetch progress logs.'
        });
    }
});

// ─────────────────────────────────────────────
// GET /api/progress/summary
// Get a summary of progress per skill
// ─────────────────────────────────────────────
router.get('/summary', authMiddleware, async (req, res) => {
    try {
        const pool = await poolPromise;

        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT 
          s.name                        AS skill_name,
          s.category,
          COUNT(pl.log_id)              AS total_weeks_logged,
          SUM(pl.actual_hours)          AS total_actual_hours,
          SUM(pl.expected_hours)        AS total_expected_hours,
          MAX(pl.actual_level)          AS latest_level,
          ROUND(
            AVG(
              CASE WHEN pl.expected_hours > 0
              THEN (pl.actual_hours / pl.expected_hours) * 100
              ELSE 0 END
            ), 1
          )                             AS avg_progress_percentage
        FROM Progress_Logs pl
        INNER JOIN Skills s ON pl.skill_id = s.skill_id
        WHERE pl.user_id = @user_id
        GROUP BY s.name, s.category
        ORDER BY avg_progress_percentage DESC
      `);

        res.status(200).json({
            success: true,
            data: result.recordset
        });

    } catch (err) {
        console.error('Get summary error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not fetch summary.'
        });
    }
});

// ─────────────────────────────────────────────
// POST /api/progress
// Log a new weekly progress entry
// ─────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { skill_id, week_date, actual_hours, expected_hours, actual_level } = req.body;

        // Validate required fields
        if (!skill_id || !week_date || actual_hours === undefined) {
            return res.status(400).json({
                success: false,
                message: 'skill_id, week_date, and actual_hours are required.'
            });
        }

        // Validate hours are not negative
        if (actual_hours < 0 || expected_hours < 0) {
            return res.status(400).json({
                success: false,
                message: 'Hours cannot be negative.'
            });
        }

        const pool = await poolPromise;

        // Check if log already exists for this skill + week
        const existing = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .input('skill_id', sql.Int, skill_id)
            .input('week_date', sql.Date, week_date)
            .query(`
        SELECT log_id FROM Progress_Logs
        WHERE user_id  = @user_id
          AND skill_id = @skill_id
          AND week_date = @week_date
      `);

        if (existing.recordset.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'A log for this skill and week already exists. Use update instead.'
            });
        }

        // Insert new progress log
        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .input('skill_id', sql.Int, skill_id)
            .input('week_date', sql.Date, week_date)
            .input('actual_hours', sql.Decimal, parseFloat(actual_hours) || 0)
            .input('expected_hours', sql.Decimal, parseFloat(expected_hours) || 0)
            .input('actual_level', sql.Decimal, parseFloat(actual_level) || 0)
            .query(`
        INSERT INTO Progress_Logs 
          (user_id, skill_id, week_date, actual_hours, expected_hours, actual_level)
        OUTPUT
          INSERTED.log_id,
          INSERTED.week_date,
          INSERTED.actual_hours,
          INSERTED.expected_hours,
          INSERTED.actual_level
        VALUES 
          (@user_id, @skill_id, @week_date, 
           @actual_hours, @expected_hours, @actual_level)
      `);

        res.status(201).json({
            success: true,
            message: 'Progress logged successfully!',
            data: result.recordset[0]
        });

    } catch (err) {
        console.error('Log progress error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not log progress.'
        });
    }
});

// ─────────────────────────────────────────────
// PUT /api/progress/:id
// Update an existing progress log
// ─────────────────────────────────────────────
router.put('/:id', authMiddleware, async (req, res) => {
    try {
        const { actual_hours, expected_hours, actual_level } = req.body;
        const log_id = req.params.id;
        const pool = await poolPromise;

        // Check ownership
        const check = await pool.request()
            .input('log_id', sql.Int, log_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT log_id FROM Progress_Logs 
        WHERE log_id = @log_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Log not found or access denied.'
            });
        }

        await pool.request()
            .input('log_id', sql.Int, log_id)
            .input('user_id', sql.Int, req.user.id)
            .input('actual_hours', sql.Decimal, parseFloat(actual_hours) || 0)
            .input('expected_hours', sql.Decimal, parseFloat(expected_hours) || 0)
            .input('actual_level', sql.Decimal, parseFloat(actual_level) || 0)
            .query(`
        UPDATE Progress_Logs SET
          actual_hours   = @actual_hours,
          expected_hours = @expected_hours,
          actual_level   = @actual_level
        WHERE log_id = @log_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Progress log updated successfully!'
        });

    } catch (err) {
        console.error('Update progress error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not update progress log.'
        });
    }
});

// ─────────────────────────────────────────────
// DELETE /api/progress/:id
// Delete a progress log
// ─────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const log_id = req.params.id;
        const pool = await poolPromise;

        // Check ownership
        const check = await pool.request()
            .input('log_id', sql.Int, log_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT log_id FROM Progress_Logs 
        WHERE log_id = @log_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Log not found or access denied.'
            });
        }

        await pool.request()
            .input('log_id', sql.Int, log_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        DELETE FROM Progress_Logs 
        WHERE log_id = @log_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Progress log deleted successfully!'
        });

    } catch (err) {
        console.error('Delete progress error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not delete progress log.'
        });
    }
});

module.exports = router;