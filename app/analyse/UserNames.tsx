'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { renameUser } from './rename';
import styles from './dashboard.module.css';

const Names = createContext(new Map<string, string>());

export function UserNames({ labels, children }: {
    labels: { _id: string; name: string }[];
    children: ReactNode;
}) {
    const names = useMemo(() => new Map(labels.map(row => [row._id, row.name])), [labels]);
    return <Names.Provider value={names}>{children}</Names.Provider>;
}

export function UserName({ id }: { id: string }) {
    const name = useContext(Names).get(id);
    const [editing, setEditing] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    if (!id) return <code>Unknown</code>;

    return <div className={styles.identity}>
        {editing ? <form onSubmit={async event => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('name');
            setPending(true);
            try {
                const message = await renameUser(id, String(value ?? ''));
                setError(message);
                if (!message) setEditing(false);
            } catch {
                setError('Could not save the name. Try again.');
            } finally {
                setPending(false);
            }
        }}>
            <code>{id}</code>
            <input autoFocus aria-label="User name" name="name" defaultValue={name}
                maxLength={80} placeholder="User name" disabled={pending} />
            <div>
                <button disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
                <button type="button" disabled={pending} onClick={() => setEditing(false)}>Cancel</button>
            </div>
            {name && <small>Save a blank name to remove it.</small>}
            {error && <div role="alert">{error}</div>}
        </form> : <>
            <div>{name && <strong>{name}</strong>}<code title={id}>{id}</code></div>
            <button onClick={() => { setError(''); setEditing(true); }}>
                {name ? 'Edit name' : 'Add name'}
            </button>
        </>}
    </div>;
}
