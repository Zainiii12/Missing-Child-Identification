import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import api from '../services/api';

export default function CasePhoto({ child, className }) {
    const [url, setUrl] = useState(null);

    useEffect(() => {
        const controller = new AbortController();
        let objectUrl;
        setUrl(null);
        if (child.image_path) {
            api.get('children/' + child.id + '/photo', {
                responseType: 'blob', signal: controller.signal, silent: true,
            }).then(({ data }) => {
                if (controller.signal.aborted) return;
                objectUrl = URL.createObjectURL(data);
                setUrl(objectUrl);
            }).catch(() => {});
        }
        return () => {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [child.id, child.image_path]);

    return url ? <img className={className} src={url} alt={child.name} /> : (
        <div className={className + ' grid place-items-center bg-slate-100 text-slate-400'}>
            <ImageOff size={20} aria-label="Photo unavailable" />
        </div>
    );
}
