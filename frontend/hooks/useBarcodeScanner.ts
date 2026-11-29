import { useEffect, useRef } from 'react';

interface UseBarcodeScannerProps {
    onScan: (barcode: string) => void;
    enabled?: boolean;
}

export function useBarcodeScanner({ onScan, enabled = true }: UseBarcodeScannerProps) {
    const buffer = useRef('');
    const lastKeyTime = useRef<number>(0);
    const SCAN_INTERVAL = 30; // ms threshold between keystrokes typical for scanner

    useEffect(() => {
        if (!enabled) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
            
            const now = performance.now();
            const timeDiff = now - lastKeyTime.current;

            if (timeDiff > SCAN_INTERVAL) {
                // Not rapid. Evaluate as first char of a potential scan.
                if (e.key.length === 1) {
                    buffer.current = e.key;
                } else {
                    buffer.current = '';
                }
            } else {
                // Key pressed rapidly -> scanner
                if (e.key === 'Enter') {
                    if (buffer.current.length >= 3) {
                        const scanned = buffer.current;
                        e.preventDefault();
                        e.stopPropagation();
                        onScan(scanned);
                    }
                    buffer.current = '';
                } else if (e.key.length === 1) {
                    // Prevent this fast character from hitting form fields
                    e.preventDefault();
                    e.stopPropagation();
                    buffer.current += e.key;
                }
            }

            lastKeyTime.current = now;
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [onScan, enabled]);
}
