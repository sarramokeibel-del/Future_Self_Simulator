// routes/plans.js
// Handles Plans CRUD + automatic Scenario calculation

const express = require('express');
const router = express.Router();
const { sql, poolPromise } = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');

// ─────────────────────────────────────────────
// Helper: Calculate Scenario from user skills + hours/week
// ─────────────────────────────────────────────
function calculateScenario(userSkills, hoursPerWeek) {
    if (!userSkills || userSkills.length === 0) {
        return {
            estimated_time: 0,
            success_probability: 100,
            risk_level: 'Low'
        };
    }

    let maxWeeks = 0;

    for (const skill of userSkills) {
        const levelsNeeded = 10 - (skill.current_level || 0);
        const weeklyGain = (skill.weekly_rate || 1) * (hoursPerWeek / 10);
        const weeksNeeded = weeklyGain > 0 ? levelsNeeded / weeklyGain : 999;
        if (weeksNeeded > maxWeeks) maxWeeks = weeksNeeded;
    }

    const estimatedWeeks = Math.ceil(maxWeeks);

    const riskLevel =
        estimatedWeeks <= 26 ? 'Low' :
            estimatedWeeks <= 52 ? 'Medium' : 'High';

    const successProb = Math.max(
        10,
        Math.min(100, 100 - (estimatedWeeks - 20) * 1.5)
    );

    return {
        estimated_time: estimatedWeeks,
        success_probability: parseFloat(successProb.toFixed(1)),
        risk_level: riskLevel
    };
}

// ─────────────────────────────────────────────
// GET /api/plans
// Get all plans for the logged-in user
// ─────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
    try {
        const pool = await poolPromise;

        const result = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT 
          p.plan_id,
          p.name,
          p.hours_per_week,
          p.focus_area,
          s.scenario_id,
          s.estimated_time,
          s.success_probability,
          s.risk_level
        FROM Plans p
        LEFT JOIN Scenarios s ON p.plan_id = s.plan_id
        WHERE p.user_id = @user_id
        ORDER BY p.plan_id DESC
      `);

        res.status(200).json({
            success: true,
            count: result.recordset.length,
            data: result.recordset
        });

    } catch (err) {
        console.error('Get plans error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not fetch plans.'
        });
    }
});

// ─────────────────────────────────────────────
// POST /api/plans
// Create a new plan + auto-generate its scenario
// ─────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { name, hours_per_week, focus_area } = req.body;

        // Validate required fields
        if (!name || !hours_per_week) {
            return res.status(400).json({
                success: false,
                message: 'Plan name and hours_per_week are required.'
            });
        }

        if (hours_per_week <= 0 || hours_per_week > 168) {
            return res.status(400).json({
                success: false,
                message: 'hours_per_week must be between 1 and 168.'
            });
        }

        const pool = await poolPromise;

        // 1. Create the plan
        const planResult = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .input('name', sql.NVarChar, name)
            .input('hours_per_week', sql.Decimal, parseFloat(hours_per_week))
            .input('focus_area', sql.NVarChar, focus_area || '')
            .query(`
        INSERT INTO Plans (user_id, name, hours_per_week, focus_area)
        OUTPUT INSERTED.plan_id, INSERTED.name, 
               INSERTED.hours_per_week, INSERTED.focus_area
        VALUES (@user_id, @name, @hours_per_week, @focus_area)
      `);

        const newPlan = planResult.recordset[0];

        // 2. Get user's skills to calculate scenario
        const skillsResult = await pool.request()
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT current_level, weekly_rate 
        FROM User_Skills 
        WHERE user_id = @user_id
      `);

        // 3. Calculate scenario automatically
        const scenario = calculateScenario(
            skillsResult.recordset,
            parseFloat(hours_per_week)
        );

        // 4. Save scenario to database
        const scenarioResult = await pool.request()
            .input('plan_id', sql.Int, newPlan.plan_id)
            .input('estimated_time', sql.Int, scenario.estimated_time)
            .input('success_probability', sql.Decimal, scenario.success_probability)
            .input('risk_level', sql.NVarChar, scenario.risk_level)
            .query(`
        INSERT INTO Scenarios 
          (plan_id, estimated_time, success_probability, risk_level)
        OUTPUT 
          INSERTED.scenario_id,
          INSERTED.estimated_time,
          INSERTED.success_probability,
          INSERTED.risk_level
        VALUES 
          (@plan_id, @estimated_time, @success_probability, @risk_level)
      `);

        res.status(201).json({
            success: true,
            message: 'Plan created and scenario calculated successfully!',
            data: {
                plan: newPlan,
                scenario: scenarioResult.recordset[0]
            }
        });

    } catch (err) {
        console.error('Create plan error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not create plan.'
        });
    }
});

// ─────────────────────────────────────────────
// DELETE /api/plans/:id
// Delete a plan and its scenario
// ─────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const plan_id = req.params.id;
        const pool = await poolPromise;

        // Check ownership
        const check = await pool.request()
            .input('plan_id', sql.Int, plan_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        SELECT plan_id FROM Plans 
        WHERE plan_id = @plan_id AND user_id = @user_id
      `);

        if (check.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Plan not found or access denied.'
            });
        }

        // Delete scenario first (FK constraint)
        await pool.request()
            .input('plan_id', sql.Int, plan_id)
            .query('DELETE FROM Scenarios WHERE plan_id = @plan_id');

        // Then delete plan
        await pool.request()
            .input('plan_id', sql.Int, plan_id)
            .input('user_id', sql.Int, req.user.id)
            .query(`
        DELETE FROM Plans 
        WHERE plan_id = @plan_id AND user_id = @user_id
      `);

        res.status(200).json({
            success: true,
            message: 'Plan and its scenario deleted successfully!'
        });

    } catch (err) {
        console.error('Delete plan error:', err.message);
        res.status(500).json({
            success: false,
            message: 'Server error. Could not delete plan.'
        });
    }
});

module.exports = router;