import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, FilePlus, Search, FileText, Users, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth, roleLabel } from '../context/AuthContext';

export default function Layout() {
    const { user, logout } = useAuth();
    const [open, setOpen] = useState(false);
    const location = useLocation();
    const menu = [
        { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
        { to: '/register', icon: FilePlus, label: 'Report a missing child' },
    ];
    if (user.role !== 'parent') menu.push({ to: '/search', icon: Search, label: 'AI face matching' });
    if (user.role === 'admin') {
        menu.push({ to: '/users', icon: Users, label: 'Users & officers' },
            { to: '/reports', icon: FileText, label: 'Search reports' });
    }

    return (
        <div className="flex min-h-screen bg-slate-50">
            {open && <button aria-label="Close navigation" className="fixed inset-0 z-40 lg:hidden bg-slate-900/40"
                onClick={() => setOpen(false)} />}
            <aside className={'w-64 flex flex-col shrink-0 bg-white border-r fixed h-screen top-0 z-50 lg:sticky lg:translate-x-0 transition-transform ' +
                (open ? 'translate-x-0' : '-translate-x-full')}>
                <div className="flex items-center justify-between p-6">
                    <Link to="/dashboard" onClick={() => setOpen(false)}
                        className="flex gap-3 items-center text-xl font-extrabold tracking-tight text-slate-900">
                        <span className="bg-blue-600 p-2 rounded-xl text-white"><ShieldCheck size={22} /></span> MCIS
                    </Link>
                    <button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close"><X /></button>
                </div>
                <nav className="p-3 flex-1 space-y-1">
                    {menu.map(({ to, label, icon: Icon }) => (
                        <NavLink key={to} to={to} onClick={() => setOpen(false)}
                            className={({ isActive }) => 'flex items-center gap-3 p-3 rounded-xl text-sm font-semibold ' +
                                (isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50')}>
                            <Icon size={18} />{label}
                        </NavLink>
                    ))}
                </nav>
                <div className="border-t p-5 space-y-3">
                    <div>
                        <p className="text-sm font-semibold truncate">{user.name}</p>
                        <p className="text-xs text-slate-500 truncate">@{user.username}</p>
                    </div>
                    <button onClick={logout} className="text-sm text-slate-600 flex items-center gap-2 hover:text-red-600">
                        <LogOut size={16} /> Sign out
                    </button>
                </div>
            </aside>
            <main className="flex-1 min-w-0">
                <header className="h-16 bg-white px-4 sm:px-8 border-b flex items-center gap-4">
                    <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu /></button>
                    <span className="font-semibold text-slate-700 text-sm">{menu.find(item => item.to === location.pathname)?.label}</span>
                    <span className="ml-auto text-xs text-blue-700 font-semibold">{roleLabel[user.role]}</span>
                </header>
                <div className="max-w-7xl mx-auto p-4 sm:p-8"><Outlet /></div>
            </main>
        </div>
    );
}
