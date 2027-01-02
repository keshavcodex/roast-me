'use client';

import { useEffect, useState } from 'react';
import { MODE_LABELS, type ResponseMode } from '@/lib/context';
import { UserName } from '@/app/analyse/UserNames';
import styles from '@/app/analyse/dashboard.module.css';

interface Entry {
    recipientName?: string;
    request: string;
    response?: string;
    userId?: string;
    mode: ResponseMode;
    createdAt: string;
    url?: string;
    language?: string;
    intensity?: number;
}

const size = 15;

export default function AdminDocuments() {
    const [links, setLinks] = useState(false);
    return <section className={styles.library}>
        <nav aria-label="Activity records">
            <button aria-pressed={!links} onClick={() => setLinks(false)}>Responses</button>
            <button aria-pressed={links} onClick={() => setLinks(true)}>Created links</button>
        </nav>
        <Records key={String(links)} links={links} />
    </section>;
}

function Records({ links }: { links: boolean }) {
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState<{ documents: Entry[]; hasMore: boolean }>();
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const params = new URLSearchParams({
            section: links ? 'links' : 'responses',
            q: search, skip: String(page * size), limit: String(size)
        });
        const timer = setTimeout(async () => {
            try {
                const res = await fetch('/api/v1/admin/documents?' + params, {
                    signal: controller.signal, cache: 'no-store'
                });
                if (res.status === 401) {
                    window.location.reload();
                    return;
                }
                if (!res.ok) throw new Error();
                const data = await res.json();
                if (!controller.signal.aborted) setResult(data);
            } catch {
                if (!controller.signal.aborted) setFailed(true);
            }
        }, search ? 250 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [links, page, retry, search]);

    function changePage(next: number) {
        setResult(undefined);
        setFailed(false);
        setPage(next);
    }

    return <>
        <input type="search" aria-label="Search records" maxLength={100}
            placeholder={links ? 'Search links' : 'Search responses'}
            value={search} onChange={event => { changePage(0); setSearch(event.target.value); }} />
        {failed ? <p role="alert">Couldn’t load records. <button onClick={() => {
            setFailed(false); setRetry(retry + 1);
        }}>Retry</button></p> : !result ? <p role="status">Loading…</p> : <>
            {!result.documents.length && <p>{search ? 'No matching records.' :
                links ? 'Links will appear here when someone uses Share link.' : 'No responses yet.'}</p>}
            {result.documents.map((entry, i) => <Row key={entry.url ?? entry.createdAt + i} entry={entry} />)}
            {(page > 0 || result.hasMore) && <footer>
                <button disabled={!page} onClick={() => changePage(page - 1)}>Previous</button>
                Page {page + 1}
                <button disabled={!result.hasMore} onClick={() => changePage(page + 1)}>Next</button>
            </footer>}
        </>}
    </>;
}

function Row({ entry }: { entry: Entry }) {
    const [status, setStatus] = useState('Copy link');
    const url = entry.url;
    return <article className={styles.row}>
        <div>
            <strong>{entry.recipientName ? 'To ' + entry.recipientName : 'Unnamed recipient'}</strong>
            <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(undefined, {
                dateStyle: 'medium', timeStyle: 'short'
            })}</time>
        </div>
        <div>
            <span>{MODE_LABELS[entry.mode] || 'Unknown'}</span>
            {url && <small>{entry.language} · {entry.intensity}/5</small>}
            <p>{entry.request || 'No message'}</p>
            {!url && <details><summary>View response</summary>
                <p>{entry.response}</p>
            </details>}
            {entry.userId && <UserName id={entry.userId} />}
            {status === 'Select link' && <input readOnly aria-label="Saved link" value={url}
                onFocus={event => event.target.select()} />}
        </div>
        {url && <div className={styles.actions}>
            <button onClick={async () => {
                try { await navigator.clipboard.writeText(url); setStatus('Copied'); }
                catch { setStatus('Select link'); }
            }}>{status}</button>
            <a href={url} target="_blank" rel="noreferrer">Open ↗</a>
        </div>}
    </article>;
}
