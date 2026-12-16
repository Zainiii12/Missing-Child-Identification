import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, MapPin, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import CasePhoto from './CasePhoto';

export const stages = {
    pending_verification: { name: 'Pending Verification', color: 'bg-yellow-100 text-yellow-900' },
    under_investigation: { name: 'Under Investigation', color: 'bg-blue-100 text-blue-800' },
    possible_match: { name: 'Possible Match Found', color: 'bg-orange-100 text-orange-900' },
    found: { name: 'Child Found', color: 'bg-emerald-100 text-emerald-800' },
    closed: { name: 'Case Closed', color: 'bg-slate-800 text-white' },
};

const actions = {
    pending_verification: ['Verify report', 'under_investigation'],
    under_investigation: ['Mark possible match', 'possible_match'],
    possible_match: ['Confirm child found', 'found'],
    found: ['Close case', 'closed'],
};

function Progress({ status }) {
    const step = Object.keys(stages).indexOf(status);
    return (
        <ol aria-label="Case progress" className="flex flex-col sm:flex-row gap-2 sm:gap-1 mt-5">
            {Object.entries(stages).map(([key, stage], index) => (
                <li key={key} aria-current={index === step ? 'step' : undefined}
                    className={'sm:flex-1 flex items-center gap-2 sm:flex-col sm:items-start text-xs ' +
                        (index <= step ? 'text-slate-800 font-semibold' : 'text-slate-500')}>
                    <div className={'sm:w-full w-2 h-2 sm:h-1 rounded-full ' +
                        (index <= step ? 'bg-blue-600' : 'bg-slate-200')} />
                    {stage.name}
                </li>
            ))}
        </ol>
    );
}

export default function CaseCard({ child, accounts, reload }) {
    const { user } = useAuth();
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);
    const admin = user.role === 'admin';
    const canInvestigate = admin || (user.role === 'officer' && child.officer_id === user.id);
    const stage = stages[child.status];
    const action = actions[child.status];
    const path = 'register/' + child.id;
    const reporter = accounts.find(account => account.id === child.reporter_id);

    async function change(request, message) {
        setBusy(true);
        try {
            await request();
            toast.success(message);
        } catch {
            // Refresh stale assignments or status after a conflict.
        } finally {
            setBusy(false);
            reload();
        }
    }

    function updateStatus(next) {
        if (next === 'found' && !window.confirm('Have you confirmed the child’s identity and recovery?')) return;
        if (next === 'closed' && !window.confirm('Close this case? The family can still view it.')) return;
        change(() => api.patch(path + '/status', new URLSearchParams({ new_status: next })), stages[next].name);
    }

    async function copyId() {
        try {
            await navigator.clipboard.writeText(child.id);
            setCopied(true);
        } catch {
            toast.error('Select the case ID and copy it manually.');
        }
    }

    return (
        <article className="card p-5 sm:p-6">
            <div className="flex gap-4 items-start">
                <CasePhoto child={child} className="w-16 h-20 sm:w-24 sm:h-28 rounded-xl object-cover shrink-0" />
                <div className="min-w-0 flex-1 break-words">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                        <h3 className="text-lg font-bold">{child.name}</h3>
                        <span className={'text-xs font-semibold rounded-full px-3 py-1 ' + stage.color}>{stage.name}</span>
                    </div>
                    <p className="text-sm text-slate-600 mt-1">Age {child.age} · <span className="capitalize">{child.gender}</span></p>
                    <div className="mt-2 flex gap-1 items-center text-sm">
                        <MapPin size={15} className="shrink-0 text-slate-400" />
                        <p className="min-w-0">{child.last_seen_location}</p>
                    </div>
                    <div className="mt-2 flex items-center flex-wrap gap-1.5 text-xs text-slate-500">
                        <span>Case ID</span>
                        <code className="text-slate-700 break-all select-all">{child.id}</code>
                        <button onClick={copyId} aria-label="Copy case ID" title="Copy case ID" className="text-blue-700 p-1">
                            {copied ? <Check size={15} /> : <Copy size={15} />}
                        </button>
                    </div>
                </div>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500 mt-4">
                <span>Filed {new Date(child.created_at).toLocaleDateString()}</span>
                <span>Updated {new Date(child.updated_at).toLocaleString()}</span>
                {admin && <span>Reported by {reporter ? '@' + reporter.username : 'legacy account'}</span>}
            </div>
            {user.role === 'parent' && <Progress status={child.status} />}
            {canInvestigate && (
                <div className="mt-5 pt-4 border-t border-slate-100 space-y-4">
                    <div className="text-sm text-slate-600 break-words">
                        <strong>Guardian contact</strong> · {child.contact_number} {child.contact_email}
                    </div>
                    {admin && (
                        <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">
                            Assigned officer
                            <select className="input-field sm:max-w-xs font-normal" disabled={busy}
                                value={child.officer_id || ''} onChange={e => {
                                    const officer_id = e.target.value || null;
                                    change(() => api.patch(path + '/assignment', { officer_id }), 'Assignment updated');
                                }}>
                                <option value="">Unassigned</option>
                                {accounts.filter(a => a.role === 'officer' && a.active).map(a => (
                                    <option key={a.id} value={a.id}>{a.name} (@{a.username})</option>
                                ))}
                            </select>
                            {!accounts.some(a => a.role === 'officer' && a.active) && (
                                <Link to="/users" className="text-blue-700 hover:underline">Add an officer</Link>
                            )}
                        </label>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
                        {action && <button disabled={busy} className="btn-primary" onClick={() => updateStatus(action[1])}>
                            {action[0]}
                        </button>}
                        {child.status === 'under_investigation' && <Link className="text-blue-700 hover:underline" to="/search">AI face matching</Link>}
                        {child.status === 'possible_match' && <button disabled={busy} className="text-blue-700 hover:underline"
                            onClick={() => updateStatus('under_investigation')}>Reject match</button>}
                        {admin && <button className="text-red-700 ml-auto flex items-center gap-1.5" disabled={busy}
                            onClick={() => {
                                if (window.confirm('Permanently delete this report and its photo?')) {
                                    change(() => api.delete(path), 'Report deleted');
                                }
                            }}>
                            <Trash2 size={15} /> Delete
                        </button>}
                    </div>
                </div>
            )}
        </article>
    );
}
