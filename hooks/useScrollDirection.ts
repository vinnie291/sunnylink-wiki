import { useState, useEffect, useRef } from 'react';

const SCROLL_THRESHOLD = 8;
const BOTTOM_BOUNCE_BUFFER = 4;

export function useScrollDirection() {
    const [scrollDirection, setScrollDirection] = useState<'up' | 'down' | null>(null);
    const directionRef = useRef<'up' | 'down' | null>(null);

    useEffect(() => {
        let lastScrollY = window.scrollY;
        let rafId = 0;

        const updateScrollDirection = () => {
            rafId = 0;
            const scrollY = window.scrollY;
            const currentDirection = directionRef.current;
            const scrollHeight = document.documentElement.scrollHeight;
            const maxScrollY = Math.max(0, scrollHeight - window.innerHeight);

            // Guard against top rubber-band overscroll and non-scrollable pages
            if (scrollY <= 0 || maxScrollY <= BOTTOM_BOUNCE_BUFFER) {
                if (currentDirection !== 'up') {
                    directionRef.current = 'up';
                    setScrollDirection('up');
                }
                lastScrollY = 0;
                return;
            }

            // Guard against bottom iOS Safari rubber-band overscroll
            if (scrollY + window.innerHeight >= scrollHeight - BOTTOM_BOUNCE_BUFFER) {
                lastScrollY = Math.min(scrollY, maxScrollY);
                return;
            }

            const delta = scrollY - lastScrollY;
            if (Math.abs(delta) < SCROLL_THRESHOLD) {
                return;
            }

            const direction = delta > 0 ? 'down' : 'up';
            if (direction !== currentDirection) {
                directionRef.current = direction;
                setScrollDirection(direction);
            }

            lastScrollY = scrollY;
        };

        const onScroll = () => {
            if (!rafId) {
                rafId = requestAnimationFrame(updateScrollDirection);
            }
        };

        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', onScroll);
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, []);

    return scrollDirection;
}
