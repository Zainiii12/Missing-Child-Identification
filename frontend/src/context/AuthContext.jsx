import React, { createContext, useContext, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const roleLabel = {
    parent: 'Parent / Guardian',
    officer: 'Police Officer',
    admin: 'Administrator',
};

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));
    const navigate = useNavigate();

    useEffect(() => {
        const controller = new AbortController();
        if (localStorage.getItem('token')) {
            api.get('auth/me', { signal: controller.signal })
                .then(({ data }) => setUser(data))
                .catch(() => setUser(null))
                .finally(() => {
                    if (!controller.signal.aborted) setLoading(false);
                });
        }
        function onStorage(event) {
            if (event.key === 'token' || event.key === null) window.location.reload();
        }
        window.addEventListener('storage', onStorage);
        return () => {
            controller.abort();
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    async function signIn(fields, signup) {
        const response = signup
            ? await api.post('auth/signup', fields, { silent: true })
            : await api.post('auth/login', new URLSearchParams(fields), { silent: true });
        localStorage.setItem('token', response.data.access_token);
        setUser(response.data.user);
        navigate('/dashboard', { replace: true });
    }

    function logout() {
        for (const key of ['token', 'role', 'username']) localStorage.removeItem(key);
        setUser(null);
        navigate('/login', { replace: true });
    }

    return (
        <AuthContext.Provider value={{ user, signIn, logout, loading }}>
            {loading ? <div className="p-10 text-center text-slate-600">Loading your account…</div> : children}
        </AuthContext.Provider>
    );
}
