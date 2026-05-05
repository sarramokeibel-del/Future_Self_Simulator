// frontend/js/api.js
// Central file for all API calls — used by every page

const API_BASE = '/api';

// ── Token Helpers ─────────────────────────────────────
const Auth = {
    getToken: () => localStorage.getItem('fss_token'),
    getUser: () => JSON.parse(localStorage.getItem('fss_user') || '{}'),
    setSession: (token, user) => {
        localStorage.setItem('fss_token', token);
        localStorage.setItem('fss_user', JSON.stringify(user));
    },
    clearSession: () => {
        localStorage.removeItem('fss_token');
        localStorage.removeItem('fss_user');
    },
    isLoggedIn: () => !!localStorage.getItem('fss_token')
};

// ── Base Fetch Wrapper ────────────────────────────────
async function apiFetch(endpoint, options = {}) {
    const token = Auth.getToken();

    const headers = {
        'Content-Type': 'application/json',
        ...(token && { 'Authorization': `Bearer ${token}` }),
        ...options.headers
    };

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers
    });

    const data = await response.json();

    // If token expired → redirect to login
    if (response.status === 403) {
        Auth.clearSession();
        window.location.href = '/index.html';
        return;
    }

    return { ok: response.ok, status: response.status, data };
}

// ── API Methods ───────────────────────────────────────
const API = {

    // Auth
    register: (body) => apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
    login: (body) => apiFetch('/auth/login', { method: 'POST', body: JSON.stringify(body) }),

    // Goals
    getGoals: () => apiFetch('/goals'),
    createGoal: (body) => apiFetch('/goals', { method: 'POST', body: JSON.stringify(body) }),
    updateGoal: (id, body) => apiFetch(`/goals/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    deleteGoal: (id) => apiFetch(`/goals/${id}`, { method: 'DELETE' }),

    // Skills
    getAllSkills: () => apiFetch('/skills'),
    getMySkills: () => apiFetch('/skills/my-skills'),
    addMySkill: (body) => apiFetch('/skills/my-skills', { method: 'POST', body: JSON.stringify(body) }),
    updateMySkill: (id, body) => apiFetch(`/skills/my-skills/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    deleteMySkill: (id) => apiFetch(`/skills/my-skills/${id}`, { method: 'DELETE' }),

    // Plans
    getPlans: () => apiFetch('/plans'),
    createPlan: (body) => apiFetch('/plans', { method: 'POST', body: JSON.stringify(body) }),
    deletePlan: (id) => apiFetch(`/plans/${id}`, { method: 'DELETE' }),

    // Progress
    getProgress: () => apiFetch('/progress'),
    getSummary: () => apiFetch('/progress/summary'),
    logProgress: (body) => apiFetch('/progress', { method: 'POST', body: JSON.stringify(body) }),
    updateProgress: (id, body) => apiFetch(`/progress/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    deleteProgress: (id) => apiFetch(`/progress/${id}`, { method: 'DELETE' }),
};

// ── Guard: Redirect to login if not authenticated ─────
function requireAuth() {
    if (!Auth.isLoggedIn()) {
        window.location.href = '/index.html';
    }
}

// ── Guard: Redirect to dashboard if already logged in ─
function redirectIfLoggedIn() {
    if (Auth.isLoggedIn()) {
        window.location.href = '/dashboard.html';
    }
}