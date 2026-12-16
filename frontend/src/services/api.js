import axios from 'axios';
import toast from 'react-hot-toast';

const base = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ||
    (import.meta.env.DEV || window.location.port === '8000' ? '' : 'http://localhost:8000');
const api = axios.create({ baseURL: base + '/api/' });

api.interceptors.request.use(config => {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = 'Bearer ' + token;
    return config;
});

export function errorMessage(error) {
    const detail = error.response?.data?.detail;
    if (Array.isArray(detail)) return detail.map(item => item.msg).join('. ');
    if (typeof detail === 'string') return detail;
    return 'Could not complete the request. Please try again.';
}

api.interceptors.response.use(response => response, error => {
    const request = error.config;
    if (error.response?.status === 401 && request?.url !== 'auth/login') {
        if (request?.headers.Authorization === 'Bearer ' + localStorage.getItem('token')) {
            localStorage.removeItem('token');
            window.location.replace('/login');
        }
    } else if (!request?.silent && !axios.isCancel(error)) {
        toast.error(errorMessage(error));
    }
    return Promise.reject(error);
});

export default api;
