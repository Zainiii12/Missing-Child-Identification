import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Register from './pages/Register';
import Search from './pages/Search';
import Reports from './pages/Reports';
import Accounts from './pages/Accounts';
import Landing from './pages/Landing';

function PortalRoutes() {
    const { user } = useAuth();
    const dashboard = <Navigate to="/dashboard" replace />;
    return (
        <Routes>
            <Route path="/" element={user ? dashboard : <Landing />} />
            <Route path="/login" element={user ? dashboard : <Login />} />
            <Route path="/signup" element={user ? dashboard : <Login signup />} />
            <Route element={<ProtectedRoute />}>
                <Route element={<Layout />}>
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/register" element={<Register />} />
                    <Route element={<ProtectedRoute allowedRoles={['officer', 'admin']} />}>
                        <Route path="/search" element={<Search />} />
                    </Route>
                    <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                        <Route path="/reports" element={<Reports />} />
                        <Route path="/users" element={<Accounts />} />
                    </Route>
                </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <Toaster position="top-right" />
                <PortalRoutes />
            </AuthProvider>
        </BrowserRouter>
    );
}
