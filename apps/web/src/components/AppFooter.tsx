export function AppFooter() {
    const year = new Date().getFullYear();

    return (
        <footer className="border-t border-[var(--rf-border)] bg-[var(--rf-surface)] px-4 py-4 text-center text-xs text-[var(--rf-muted)]">
            <p>
                &copy; {year} <span className="font-semibold text-[var(--rf-midnight)]">RideFlow</span>. All rights reserved.
                <span className="mx-2 opacity-50">&middot;</span>
                Portfolio Demo
            </p>
        </footer>
    );
}
