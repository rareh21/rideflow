const REQUIRED_ENV_KEYS = [
    "DATABASE_URL",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
] as const;

const MIN_PROD_SECRET_LENGTH = 32;

export function validateRequiredEnv(
    env: NodeJS.ProcessEnv = process.env,
): void {
    const missing = REQUIRED_ENV_KEYS.filter((key) => {
        const value = env[key];
        return !value || value.trim().length === 0;
    });

    if (missing.length > 0) {
        throw new Error(
            `Missing required environment variable(s): ${missing.join(", ")}`,
        );
    }

    if (env.NODE_ENV === "production") {
        const weakSecrets = (["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"] as const).filter(
            (key) => (env[key] ?? "").trim().length < MIN_PROD_SECRET_LENGTH,
        );

        if (weakSecrets.length > 0) {
            throw new Error(
                `Production secret(s) must be at least ${MIN_PROD_SECRET_LENGTH} characters: ${weakSecrets.join(", ")}`,
            );
        }
    }
}
