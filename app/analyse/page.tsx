import React from 'react';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { UserNames, UserName } from './UserNames';
import { countLinks, getRoastAnalytics, getUserLabels } from '@/lib/db';

import {
    ADMIN_SESSION_COOKIE,
    getAdminSessionValue,
    isAdminSession
} from '@/lib/admin-auth';

import AdminDocuments from '@/components/AdminDocuments';
import styles from './dashboard.module.css';

async function authenticateAdmin(formData: FormData) {
    'use server';

    const password = formData.get('password');
    const sessionValue = getAdminSessionValue();

    if (
        sessionValue &&
        password === process.env.ADMIN_PASSWORD
    ) {
        const cookieStore = await cookies();

        cookieStore.set(
            ADMIN_SESSION_COOKIE,
            sessionValue,
            {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                path: '/',
                maxAge: 60 * 60 * 8
            }
        );

        redirect('/analyse');
    }

    redirect('/analyse?error=invalid');
}

async function logoutAdmin() {
    'use server';

    const cookieStore = await cookies();

    cookieStore.set(
        ADMIN_SESSION_COOKIE,
        '',
        {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
            path: '/',
            expires: new Date(0)
        }
    );

    revalidatePath('/analyse');

    redirect('/analyse');
}

const brand = <a href="/" className={styles.brand}><b>R</b> RoastBro</a>;

export default async function Analyse({ searchParams }: {
    searchParams: Promise<{ error?: string }>;
}) {
    const session = (await cookies()).get(ADMIN_SESSION_COOKIE);
    if (!isAdminSession(session?.value)) {
        const invalid = (await searchParams).error === 'invalid';
        return <main className={styles.login}>
            <form action={authenticateAdmin}>
                {brand}
                <h1>Admin sign in</h1>
                <p>View response activity and saved links.</p>
                <label htmlFor="password">Password</label>
                <input id="password" type="password" name="password" autoComplete="current-password" required />
                {invalid && <p role="alert">Incorrect password. Try again.</p>}
                <button>Sign in →</button>
            </form>
        </main>;
    }

    const data = await Promise.all([getRoastAnalytics(), countLinks(), getUserLabels()]).catch(() => null);
    return <main className={styles.shell}>
        <header><div>{brand}<span>Admin</span>
            <form action={logoutAdmin}><button>Sign out</button></form>
        </div></header>
        <div className={styles.wrap}>
            <div className={styles.title}><h1>Activity overview</h1><a href="/analyse">↻ Refresh</a></div>
            <UserNames labels={data?.[2] ?? []}>
            {data ? <Overview stats={data[0]} links={data[1]} /> :
                <p role="alert">Couldn’t load totals. Check the database connection and refresh.</p>}
            <AdminDocuments />
            </UserNames>
        </div>
    </main>;
}

function Overview({ stats, links }: {
    stats: Awaited<ReturnType<typeof getRoastAnalytics>>;
    links: number;
}) {
    const days = Array.from({ length: 7 }, (_, i) => {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() - 6 + i);
        const key = date.toISOString().slice(0, 10);
        const count = stats.dailyUniqueUsers.find(day => day.date === key)?.count ?? 0;
        return { key, count, label: date.toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' }) };
    });
    const peak = Math.max(1, ...days.map(day => day.count));
    const metrics = [
        ['Total responses', stats.totalRoasts],
        ['Unique users', stats.uniqueUsers],
        ['Today', stats.roastsGeneratedToday],
        ['Last 7 days', stats.roastsGeneratedLast7Days],
        ['Created links', links]
    ] as const;
    return <>
        <div className={styles.metrics}>
            {metrics.map(([label, value]) => <div key={label}>{label}<strong>{value.toLocaleString('en')}</strong></div>)}
        </div>
        <div className={styles.panels}>
            <section><h2>Daily unique users</h2>
                <div className={styles.chart}>{days.map(day =>
                    <div key={day.key} title={day.key}>
                        <b>{day.count}</b>
                        <i style={{ height: 3 + 72 * day.count / peak }} />
                        {day.label}
                    </div>)}
                </div>
            </section>
            <section><h2>Responses per user</h2>
                <div className={styles.users}>
                    {!stats.roastsPerUser.length && <p>No responses yet.</p>}
                    {stats.roastsPerUser.map(({ userId, count }) =>
                        <div key={userId}><UserName id={userId} /><b>{count}</b></div>)}
                </div>
            </section>
        </div>
    </>;
}
