const DEFAULT_CORS_ORIGINS = ["http://localhost:3000"];

export function getAllowedCorsOrigins(
    rawOrigins: string | undefined = process.env.CORS_ORIGIN,
): string[] {
    if (!rawOrigins) {
        return DEFAULT_CORS_ORIGINS;
    }

    const parsed = rawOrigins
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter((origin) => origin.length > 0);

    return parsed.length > 0 ? parsed : DEFAULT_CORS_ORIGINS;
}
