import { validateRequiredEnv } from "./env";

describe("validateRequiredEnv", () => {
    const validBase: NodeJS.ProcessEnv = {
        DATABASE_URL: "postgresql://user:pass@localhost:5432/rideflow",
        JWT_ACCESS_SECRET: "dev-access-secret",
        JWT_REFRESH_SECRET: "dev-refresh-secret",
    };

    it("passes when all required keys are present in non-production", () => {
        expect(() => validateRequiredEnv(validBase)).not.toThrow();
    });

    it("throws listing every missing or blank required key", () => {
        expect(() =>
            validateRequiredEnv({
                DATABASE_URL: "   ",
            }),
        ).toThrow("DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET");
    });

    it("rejects short JWT secrets in production", () => {
        expect(() =>
            validateRequiredEnv({
                ...validBase,
                NODE_ENV: "production",
            }),
        ).toThrow("JWT_ACCESS_SECRET, JWT_REFRESH_SECRET");
    });

    it("passes in production with strong secrets", () => {
        expect(() =>
            validateRequiredEnv({
                DATABASE_URL: "postgresql://user:pass@db.example.com:5432/rideflow?sslmode=require",
                JWT_ACCESS_SECRET: "a".repeat(32),
                JWT_REFRESH_SECRET: "b".repeat(32),
                NODE_ENV: "production",
            }),
        ).not.toThrow();
    });
});
