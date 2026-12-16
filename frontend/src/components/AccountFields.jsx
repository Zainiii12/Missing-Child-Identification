import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function AccountFields({ creating = false }) {
    const [visible, setVisible] = useState(false);
    return (
        <>
            {creating && (
                <label className="block text-sm font-semibold text-slate-700">
                    Full name
                    <input className="input-field mt-2 font-normal" name="name" autoComplete="name"
                        minLength={2} maxLength={120} required />
                </label>
            )}
            <label className="block text-sm font-semibold text-slate-700">
                Username
                <input className="input-field mt-2 font-normal" name="username" autoComplete="username"
                    autoCapitalize="none" spellCheck={false} maxLength={100} required
                    pattern={creating ? '[a-zA-Z0-9_.@\\-]{3,100}' : undefined}
                    title={creating ? 'Use 3–100 letters, numbers, dots, underscores, @ or hyphens.' : undefined} />
            </label>
            <div className="text-sm font-semibold text-slate-700">
                <label htmlFor="account-password">Password</label>
                <div className="relative mt-2">
                    <input className="input-field pr-12 font-normal" name="password" id="account-password"
                        type={visible ? 'text' : 'password'} autoComplete={creating ? 'new-password' : 'current-password'}
                        minLength={creating ? 8 : undefined} maxLength={creating ? 128 : undefined} required />
                    <button type="button" className="absolute inset-y-0 right-3 text-slate-500"
                        aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>
                        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                </div>
                {creating && <p className="text-xs font-normal mt-2 text-slate-500">Use at least 8 characters.</p>}
            </div>
        </>
    );
}
