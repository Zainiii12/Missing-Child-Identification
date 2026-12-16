import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { UserPlus } from 'lucide-react';
import { roleLabel } from '../context/AuthContext';
import AccountFields from '../components/AccountFields';
import api from '../services/api';

export default function Accounts() {
    const [accounts, setAccounts] = useState([]);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [filter, setFilter] = useState('');

    useEffect(() => {
        api.get('users').then(({ data }) => setAccounts(data)).catch(() => setFailed(true));
    }, []);

    async function createOfficer(event) {
        event.preventDefault();
        const form = event.currentTarget;
        setBusy(true);
        try {
            const { data } = await api.post('users/officers', Object.fromEntries(new FormData(form)));
            setAccounts(current => [data, ...current]);
            form.reset();
            setFilter('');
            toast.success('Officer account created');
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    }

    async function toggle(account) {
        if (account.active) {
            const effect = account.role === 'officer' ? ' Their assigned cases will become unassigned.' : '';
            if (!window.confirm('Disable access for ' + account.username + '?' + effect)) return;
        }
        setBusy(true);
        try {
            const { data } = await api.patch('users/' + account.id, { active: !account.active });
            setAccounts(current => current.map(item => item.id === account.id ? data : item));
            toast.success(data.active ? 'Account enabled' : 'Account disabled');
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    }

    const visible = accounts.filter(a =>
        [a.name, a.username, a.role].some(value => value.toLowerCase().includes(filter.toLowerCase().trim()))
    );

    return (
        <div className="space-y-6">
            <h1 className="text-2xl font-bold tracking-tight">Users & officers</h1>
            <div className="grid gap-6 items-start xl:grid-cols-[1fr_320px]">
                <section className="card">
                    <div className="p-5 border-b">
                        <input type="search" className="input-field" aria-label="Filter accounts"
                            placeholder="Search by name, username or role" value={filter} onChange={e => setFilter(e.target.value)} />
                    </div>
                    {failed && <p className="p-5 text-red-700">Could not load accounts.</p>}
                    {!failed && !visible.length && <p className="p-5 text-slate-500">No accounts to display.</p>}
                    {visible.map(account => (
                        <div key={account.id} className="p-5 flex flex-wrap gap-4 items-center border-b last:border-0 text-sm">
                            <div className="flex-1 min-w-32 break-words">
                                <h3 className="font-semibold">{account.name}</h3>
                                <p className="text-slate-500">@{account.username}</p>
                            </div>
                            <div className="w-36">
                                <p>{roleLabel[account.role]}</p>
                                <p className={account.active ? 'text-emerald-700' : 'text-red-700'}>{account.active ? 'Active' : 'Disabled'}</p>
                            </div>
                            <div className="w-20">
                                {account.role !== 'admin' && (
                                    <button disabled={busy} onClick={() => toggle(account)}
                                        className="border rounded-lg px-3 py-2 font-semibold hover:bg-slate-50">
                                        {account.active ? 'Disable' : 'Enable'}
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </section>
                <form onSubmit={createOfficer} className="card p-6 space-y-5">
                    <h2 className="font-bold text-lg">New police officer</h2>
                    <AccountFields creating />
                    <button className="btn-primary w-full gap-2" disabled={busy}>
                        <UserPlus size={17} /> Create officer
                    </button>
                </form>
            </div>
        </div>
    );
}
