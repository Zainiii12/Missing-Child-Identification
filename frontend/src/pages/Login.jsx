import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';
import AccountFields from '../components/AccountFields';

export default function Login({ signup = false }) {
    const { signIn } = useAuth();
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    async function submit(event) {
        event.preventDefault();
        setSubmitting(true);
        setError('');
        try {
            await signIn(Object.fromEntries(new FormData(event.currentTarget)), signup);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <main className="min-h-screen grid lg:grid-cols-2 bg-white">
            <div className="bg-gradient-to-br from-blue-900 via-blue-700 to-blue-600 text-white flex flex-col justify-center p-6 sm:p-12 lg:p-20">
                <div className="max-w-md lg:mx-auto">
                    <Link to="/" className="inline-flex items-center gap-3 font-black tracking-tight text-2xl">
                        <ShieldCheck size={36} /> MCIS
                    </Link>
                    <h1 className="hidden lg:block mt-12 text-5xl leading-tight font-bold tracking-tight">
                        Missing Child Identification System
                    </h1>
                    <p className="hidden lg:block mt-6 text-lg leading-relaxed text-blue-100">
                        Families can report a missing child and follow their case. Police officers review reports and investigate possible matches.
                    </p>
                </div>
            </div>
            <div className="flex items-center p-6 sm:p-12">
                <div className="w-full max-w-sm mx-auto">
                    <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
                        {signup ? 'Create a parent account' : 'Sign in to MCIS'}
                    </h2>
                    <p className="text-sm text-slate-500 mt-3 leading-relaxed">
                        {signup ? 'Parents and guardians can submit and track their own reports.'
                            : 'For parents, guardians, police officers and administrators.'}
                    </p>
                    <form key={String(signup)} onSubmit={submit} className="space-y-5 mt-8">
                        <AccountFields creating={signup} />
                        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
                        <button disabled={submitting} className="btn-primary w-full gap-2 py-3">
                            {submitting ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
                            <ArrowRight size={17} />
                        </button>
                    </form>
                    <div className="mt-7 pt-6 border-t text-sm text-slate-600">
                        {signup ? 'Already registered? ' : 'New parent or guardian? '}
                        <Link to={signup ? '/login' : '/signup'} onClick={() => setError('')}
                            className="font-semibold text-blue-700 hover:underline">
                            {signup ? 'Sign in' : 'Create an account'}
                        </Link>
                    </div>
                </div>
            </div>
        </main>
    );
}
