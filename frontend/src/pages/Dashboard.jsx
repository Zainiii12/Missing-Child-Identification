import React, { useState, useEffect } from 'react';
import { Users, Search, Clock, CheckCircle, FilePlus, FileText, RefreshCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import CaseCard from '../components/CaseCard';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
    iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const GeocodedMap = ({ childrenData }) => {
    const [markers, setMarkers] = useState([]);
    useEffect(() => {
        let active = true;
        const run = async () => {
            if (!childrenData?.length) return;
            const locs = [...new Set(childrenData.map(c => c.last_seen_location).filter(Boolean))];
            const out = [];
            for (const loc of locs) {
                try {
                    await new Promise(r => setTimeout(r, 600));
                    if (!active) return;
                    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(loc)}`);
                    const data = await res.json();
                    if (data?.length > 0) out.push({ location: loc, lat: +data[0].lat, lon: +data[0].lon, count: childrenData.filter(c => c.last_seen_location === loc).length });
                } catch (_) {}
            }
            if (active) setMarkers(out);
        };
        run();
        return () => { active = false; };
    }, [childrenData]);

    return (
        <div className="h-[340px] rounded-xl overflow-hidden border border-slate-200">
            <MapContainer center={[20.5937, 78.9629]} zoom={4} style={{ height: '100%', width: '100%' }}>
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {markers.map((m, i) => (
                    <Marker key={i} position={[m.lat, m.lon]}>
                        <Popup><strong>{m.location}</strong><br />{m.count} case(s)</Popup>
                    </Marker>
                ))}
            </MapContainer>
        </div>
    );
};

const StatCard = ({ icon: Icon, label, value, bg, iconColor }) => (
    <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 90, damping: 14 }}
        whileHover={{ y: -3, boxShadow: '0 12px 32px rgba(0,0,0,0.1)' }}
        className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-wrap items-start gap-3 cursor-default"
    >
        <div className={`p-3 rounded-xl ${bg}`}>
            <Icon className={`w-5 h-5 ${iconColor}`} />
        </div>
        <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
            <h3 className="text-3xl font-black text-slate-800">{value}</h3>
        </div>
    </motion.div>
);

const titles = { parent: 'Parent dashboard', officer: 'Officer dashboard', admin: 'Admin dashboard' };
const lists = { parent: 'My reports', officer: 'Assigned and submitted cases', admin: 'All cases' };
const pageSize = 10;

export default function Dashboard() {
    const { user } = useAuth();
    const admin = user.role === 'admin';
    const [params, setParams] = useSearchParams();
    const caseId = params.get('case') || '';
    const [filter, setFilter] = useState(caseId);
    const [page, setPage] = useState(0);
    const [revision, setRevision] = useState(0);
    const [records, setRecords] = useState([]);
    const [accounts, setAccounts] = useState([]);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [mapOpen, setMapOpen] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFilter(caseId);
        setPage(0);
    }, [caseId]);

    useEffect(() => {
        const controller = new AbortController();
        const config = { signal: controller.signal };
        setLoading(true);
        setFailed(false);
        const query = { skip: page * pageSize, limit: pageSize + 1, q: caseId };
        const requests = [api.get('children', { ...config, params: query })];
        if (admin) requests.push(api.get('users', config), api.get('reports', config));
        Promise.all(requests).then(([cases, users, metrics]) => {
            if (controller.signal.aborted) return;
            setRecords(cases.data);
            if (!cases.data.length && page > 0) setPage(page - 1);
            if (admin) {
                setAccounts(users.data);
                setStats(metrics.data);
            }
        }).catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [admin, caseId, page, revision]);

    function reload() {
        setRevision(value => value + 1);
    }

    function search(value) {
        setPage(0);
        setParams(value.trim() ? { case: value.trim() } : {});
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-center gap-4">
                <h1 className="text-2xl font-bold tracking-tight">{titles[user.role]}</h1>
                <Link to="/register" className="btn-primary gap-2"><FilePlus size={17} /> Report a missing child</Link>
            </div>
            {admin && stats && (
                <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                    <StatCard icon={Users} label="Total cases" value={stats.total_children} bg="bg-blue-50" iconColor="text-blue-600" />
                    <StatCard icon={Clock} label="Open cases" value={stats.missing_count} bg="bg-yellow-50" iconColor="text-yellow-700" />
                    <StatCard icon={CheckCircle} label="Children found" value={stats.found_count} bg="bg-emerald-50" iconColor="text-emerald-700" />
                    <StatCard icon={Search} label="AI searches" value={stats.total_searches} bg="bg-indigo-50" iconColor="text-indigo-700" />
                </div>
            )}
            <section className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3">
                    <h2 className="font-bold text-lg">{lists[user.role]}</h2>
                    <button onClick={reload} disabled={loading} className="text-blue-700 flex gap-2 items-center text-sm font-semibold">
                        <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
                    </button>
                </div>
                <form className="flex gap-2 items-center" onSubmit={event => { event.preventDefault(); search(filter); }}>
                    <input type="search" aria-label="Search by case ID or name" placeholder="Case ID or child’s name"
                        value={filter} onChange={e => setFilter(e.target.value)} className="input-field bg-white" maxLength={255} />
                    <button className="border bg-white rounded-xl p-3 text-blue-700" aria-label="Search cases"><Search size={18} /></button>
                    {caseId && <button type="button" className="text-sm font-semibold text-blue-700 whitespace-nowrap" onClick={() => search('')}>Show all</button>}
                </form>
                {loading ? (
                    <p role="status" className="text-slate-500 p-6">Loading cases…</p>
                ) : failed ? (
                    <p role="alert" className="card p-6 text-red-700">Could not load cases. Please refresh.</p>
                ) : records.length ? (
                    records.slice(0, pageSize).map(child => (
                        <CaseCard key={child.id} child={child} accounts={accounts} reload={reload} />
                    ))
                ) : (
                    <div className="card p-10 text-center text-slate-500">
                        <FileText size={32} className="text-blue-500 mx-auto mb-4" />
                        {caseId ? 'No matching cases.' : user.role === 'parent'
                            ? 'Your reports and their latest status will appear here.' : 'No cases to display.'}
                    </div>
                )}
                {(page > 0 || records.length > pageSize) && (
                    <div className="flex items-center justify-between text-sm font-semibold">
                        <button disabled={page === 0 || loading} className="text-blue-700 disabled:text-slate-400" onClick={() => setPage(page - 1)}>Previous</button>
                        <span>Page {page + 1}</span>
                        <button disabled={records.length <= pageSize || loading} className="text-blue-700 disabled:text-slate-400" onClick={() => setPage(page + 1)}>Next</button>
                    </div>
                )}
            </section>
            {admin && stats && (
                <details className="card p-5" onToggle={event => setMapOpen(event.currentTarget.open)}>
                    <summary className="font-bold cursor-pointer">Incident map</summary>
                    <div className="mt-4">{mapOpen && <GeocodedMap childrenData={stats.children} />}</div>
                </details>
            )}
        </div>
    );
}
