// middleware/authMiddleware.js
// This file protects routes — only logged-in users can access them

const jwt = require('jsonwebtoken');
require('dotenv').config();

const authMiddleware = (req, res, next) => {
    // 1. Get the token from the request header
    const authHeader = req.headers['authorization'];

    // 2. Check if token exists
    if (!authHeader) {
        return res.status(401).json({
            success: false,
            message: 'Access denied. No token provided.'
        });
    }

    // 3. Token format is: "Bearer <token>" — extract just the token
    const token = authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Access denied. Invalid token format.'
        });
    }

    // 4. Verify the token is valid and not expired
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded; // Attach user info to the request
        next();             // Allow the request to continue
    } catch (err) {
        return res.status(403).json({
            success: false,
            message: 'Invalid or expired token. Please login again.'
        });
    }
};

module.exports = authMiddleware;