'use client';

import { useCallback, useEffect, useMemo, useState, type RefCallback } from 'react';

export interface UseProgressiveListOptions {
    initialCount?: number;
    batchSize?: number;
    mustIncludeIndex?: number;
    resetKey?: string;
}

export interface UseProgressiveListResult<T> {
    visibleItems: T[];
    hasMore: boolean;
    loadMoreRef: RefCallback<HTMLElement>;
}

const DEFAULT_INITIAL_COUNT = 18;
const DEFAULT_BATCH_SIZE = 24;
const OBSERVER_ROOT_MARGIN = '900px 0px';

export function useProgressiveList<T>(
    items: T[],
    options: UseProgressiveListOptions = {}
): UseProgressiveListResult<T> {
    const initialCount = options.initialCount ?? DEFAULT_INITIAL_COUNT;
    const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    const mustIncludeIndex = options.mustIncludeIndex ?? -1;
    const resetKey = options.resetKey ?? '';

    const minRequired = Math.max(
        initialCount,
        mustIncludeIndex >= 0 ? mustIncludeIndex + 4 : 0
    );

    const [prevResetKey, setPrevResetKey] = useState(resetKey);
    const [count, setCount] = useState(() => minRequired);
    const [sentinel, setSentinel] = useState<HTMLElement | null>(null);

    if (prevResetKey !== resetKey) {
        setPrevResetKey(resetKey);
        setCount(minRequired);
    }

    const effectiveCount = Math.max(count, minRequired);
    const clampedCount = Math.min(effectiveCount, items.length);
    const hasMore = clampedCount < items.length;

    const loadMoreRef = useCallback<RefCallback<HTMLElement>>((node) => {
        setSentinel(node);
    }, []);

    useEffect(() => {
        if (!hasMore) return;

        // Gracefully reveal all items in environments without IntersectionObserver.
        if (typeof IntersectionObserver === 'undefined') {
            const timerId = setTimeout(() => {
                setCount(items.length);
            }, 0);
            return () => clearTimeout(timerId);
        }

        if (!sentinel) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setCount((prev) => Math.min(items.length, Math.max(prev, minRequired) + batchSize));
                }
            },
            { rootMargin: OBSERVER_ROOT_MARGIN, threshold: 0 }
        );

        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [hasMore, sentinel, items.length, minRequired, batchSize, effectiveCount]);

    const visibleItems = useMemo(
        () => items.slice(0, clampedCount),
        [items, clampedCount]
    );

    return {
        visibleItems,
        hasMore,
        loadMoreRef,
    };
}
