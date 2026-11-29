'use client';

import { auth } from '@/lib/firebase';
import { onAuthStateChanged, type User } from 'firebase/auth';

export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const currentUser = auth.currentUser || await new Promise<User | null>(resolve => {
        let unsubscribe = () => {};
        unsubscribe = onAuthStateChanged(auth, user => {
            unsubscribe();
            resolve(user);
        });
    });
    if (currentUser) {
        headers.set('Authorization', `Bearer ${await currentUser.getIdToken()}`);
    }

    return fetch(input, {
        ...init,
        headers,
        credentials: 'same-origin',
    });
}
