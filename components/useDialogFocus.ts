import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

export function useDialogFocus<T extends HTMLElement>(open: boolean, onClose: () => void) {
	const dialogRef = useRef<T>(null);

	useEffect(() => {
		if (!open) return;
		const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		const frame = requestAnimationFrame(() => {
			const first = dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE);
			(first ?? dialogRef.current)?.focus();
		});
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key !== 'Tab' || !dialogRef.current) return;
			const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
				.filter((element) => element.getClientRects().length > 0);
			if (!focusable.length) {
				event.preventDefault();
				dialogRef.current.focus();
				return;
			}
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
				event.preventDefault();
				first.focus();
			}
		};
		document.addEventListener('keydown', handleKeyDown);
		return () => {
			cancelAnimationFrame(frame);
			document.body.style.overflow = previousOverflow;
			document.removeEventListener('keydown', handleKeyDown);
			requestAnimationFrame(() => {
				if (previousFocus?.isConnected) previousFocus.focus();
			});
		};
	}, [open, onClose]);

	return dialogRef;
}
