"use client";

import dynamic from "next/dynamic";

function MapLoadingPlaceholder() {
    return (
        <div
            aria-label="Loading map"
            className="flex h-full min-h-48 w-full animate-pulse items-center justify-center rounded-2xl bg-[var(--rf-surface-muted)] text-xs font-medium text-[var(--rf-muted)]"
        >
            Loading map...
        </div>
    );
}

export const RouteMap = dynamic(
    () => import("@/components/route-map").then((mod) => mod.RouteMap),
    {
        ssr: false,
        loading: () => <MapLoadingPlaceholder />,
    },
);

export const DriverLiveMap = dynamic(
    () => import("@/components/driver-live-map").then((mod) => mod.DriverLiveMap),
    {
        ssr: false,
        loading: () => <MapLoadingPlaceholder />,
    },
);
