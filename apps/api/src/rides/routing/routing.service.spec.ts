import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";

import { GoogleRoutesProvider } from "./google-routes.provider";

const MOCK_API_KEY = "test-google-api-key";

function makeResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: () => Promise.resolve(body),
    } as unknown as Response;
}

function buildConfigStub(apiKey: string | null) {
    return {
        get: jest.fn((key: string) =>
            key === "GOOGLE_MAPS_API_KEY" ? (apiKey ?? undefined) : undefined,
        ),
    };
}

async function buildProvider(
    apiKey: string | null = MOCK_API_KEY,
): Promise<GoogleRoutesProvider> {
    const module: TestingModule = await Test.createTestingModule({
        providers: [
            GoogleRoutesProvider,
            { provide: ConfigService, useValue: buildConfigStub(apiKey) },
        ],
    }).compile();

    return module.get<GoogleRoutesProvider>(GoogleRoutesProvider);
}

const ORIGIN = { latitude: 17.47, longitude: 78.35 };
const DEST = { latitude: 17.4512, longitude: 78.3858 };

describe("GoogleRoutesProvider", () => {
    let fetchSpy: jest.SpyInstance;

    beforeEach(() => {
        fetchSpy = jest.spyOn(global, "fetch");
    });

    afterEach(() => {
        fetchSpy.mockRestore();
    });

    // ---- Missing API key ---------------------------------------------------

    it("returns calculated fallback route when GOOGLE_MAPS_API_KEY is missing", async () => {
        const provider = await buildProvider(null);

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.distanceKm).toBeGreaterThanOrEqual(0.5);
        expect(result.durationMinutes).toBeGreaterThanOrEqual(1);
        expect(result.encodedPolyline).toBeUndefined();
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    // ---- Strategy 1: Google Routes API v2 ----------------------------------

    it("returns correct distanceKm from distanceMeters", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 14800,
                        duration: "1920s",
                        polyline: { encodedPolyline: "abc123" },
                    },
                ],
            }),
        );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.distanceKm).toBe(14.8);
    });

    it("converts duration seconds to minutes using Math.ceil", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 5000,
                        duration: "1921s",
                        polyline: { encodedPolyline: "xyz" },
                    },
                ],
            }),
        );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.durationMinutes).toBe(33);
    });

    it("returns at least 1 minute for very short durations", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 100,
                        duration: "30s",
                        polyline: { encodedPolyline: "short" },
                    },
                ],
            }),
        );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.durationMinutes).toBeGreaterThanOrEqual(1);
    });

    it("extracts encodedPolyline from the response", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 8000,
                        duration: "600s",
                        polyline: { encodedPolyline: "encoded_poly_string" },
                    },
                ],
            }),
        );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.encodedPolyline).toBe("encoded_poly_string");
    });

    it("returns undefined encodedPolyline when absent in response", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 8000,
                        duration: "600s",
                    },
                ],
            }),
        );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.encodedPolyline).toBeUndefined();
    });

    // ---- Fallback chain ----------------------------------------------------

    it("falls back to legacy Google Directions API when Routes v2 fails", async () => {
        const provider = await buildProvider();

        fetchSpy
            .mockResolvedValueOnce(makeResponse({ error: "unavailable" }, 503))
            .mockResolvedValueOnce(
                makeResponse({
                    status: "OK",
                    routes: [
                        {
                            overview_polyline: { points: "legacy_poly" },
                            legs: [
                                {
                                    distance: { value: 6200 },
                                    duration: { value: 910 },
                                },
                            ],
                        },
                    ],
                }),
            );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result).toEqual({
            distanceKm: 6.2,
            durationMinutes: 16,
            encodedPolyline: "legacy_poly",
        });
    });

    it("falls back to OSRM when both Google APIs fail", async () => {
        const provider = await buildProvider();

        fetchSpy
            .mockResolvedValueOnce(makeResponse({ error: "bad request" }, 400))
            .mockResolvedValueOnce(makeResponse({ status: "REQUEST_DENIED" }, 200))
            .mockResolvedValueOnce(
                makeResponse({
                    code: "Ok",
                    routes: [
                        {
                            distance: 7400,
                            duration: 840,
                            geometry: "osrm_poly",
                        },
                    ],
                }),
            );

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result).toEqual({
            distanceKm: 7.4,
            durationMinutes: 14,
            encodedPolyline: "osrm_poly",
        });
    });

    it("falls back to calculated haversine route when all external providers fail or return invalid payloads", async () => {
        const provider = await buildProvider();

        fetchSpy
            .mockResolvedValueOnce(makeResponse({ routes: [{ distanceMeters: 5000, duration: "NOT_A_NUMBER" }] }))
            .mockResolvedValueOnce(makeResponse({ status: "ZERO_RESULTS" }))
            .mockRejectedValueOnce(new Error("ECONNREFUSED"));

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.distanceKm).toBeGreaterThanOrEqual(0.5);
        expect(result.durationMinutes).toBeGreaterThanOrEqual(1);
        expect(result.encodedPolyline).toBeUndefined();
    });

    it("falls back cleanly when fetch rejects on network failure", async () => {
        const provider = await buildProvider();

        fetchSpy.mockRejectedValue(new Error("ECONNREFUSED"));

        const result = await provider.getRoute(ORIGIN, DEST);

        expect(result.distanceKm).toBeGreaterThanOrEqual(0.5);
        expect(result.durationMinutes).toBeGreaterThanOrEqual(1);
    });

    // ---- Field mask & header verification ----------------------------------

    it("sends the required X-Goog-FieldMask header and never uses wildcard", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 5000,
                        duration: "600s",
                        polyline: { encodedPolyline: "abc" },
                    },
                ],
            }),
        );

        await provider.getRoute(ORIGIN, DEST);

        const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
        const headers = new Headers(init.headers as HeadersInit);

        const fieldMask = headers.get("X-Goog-FieldMask");
        expect(fieldMask).not.toBeNull();
        expect(fieldMask).not.toContain("*");
        expect(fieldMask).toContain("routes.distanceMeters");
        expect(fieldMask).toContain("routes.duration");
        expect(fieldMask).toContain("routes.polyline.encodedPolyline");
    });

    it("does not include the API key in the request URL for Routes v2", async () => {
        const provider = await buildProvider();

        fetchSpy.mockResolvedValue(
            makeResponse({
                routes: [
                    {
                        distanceMeters: 5000,
                        duration: "600s",
                    },
                ],
            }),
        );

        await provider.getRoute(ORIGIN, DEST);

        const [url] = fetchSpy.mock.calls[0] as [string, RequestInit];

        expect(url).not.toContain(MOCK_API_KEY);
    });
});
