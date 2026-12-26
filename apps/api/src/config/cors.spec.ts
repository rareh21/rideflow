import { getAllowedCorsOrigins } from "./cors";

describe("getAllowedCorsOrigins", () => {
    it("defaults to http://localhost:3000 when unset", () => {
        expect(getAllowedCorsOrigins(undefined)).toEqual(["http://localhost:3000"]);
    });

    it("defaults to http://localhost:3000 when blank or only commas", () => {
        expect(getAllowedCorsOrigins("")).toEqual(["http://localhost:3000"]);
        expect(getAllowedCorsOrigins(" , , ")).toEqual(["http://localhost:3000"]);
    });

    it("parses a single origin and removes trailing slashes", () => {
        expect(getAllowedCorsOrigins("https://rideflow.vercel.app/")).toEqual([
            "https://rideflow.vercel.app",
        ]);
    });

    it("parses comma-separated origins and trims whitespace", () => {
        expect(
            getAllowedCorsOrigins(
                " https://rideflow.vercel.app/ , https://staging.rideflow.app , http://localhost:3000 ",
            ),
        ).toEqual([
            "https://rideflow.vercel.app",
            "https://staging.rideflow.app",
            "http://localhost:3000",
        ]);
    });
});
