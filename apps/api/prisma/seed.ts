import { PrismaClient, UserRole } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });

const SEED_LOCATIONS = [
    {
        label: "Current Location · Hyderabad",
        latitude: 17.4483,
        longitude: 78.3915,
    },
    {
        label: "Madhapur",
        latitude: 17.4484,
        longitude: 78.3910,
    },
    {
        label: "Jubilee Hills",
        latitude: 17.4326,
        longitude: 78.4071,
    },
    {
        label: "Hitech City",
        latitude: 17.4435,
        longitude: 78.3772,
    },
];

async function seedLocations() {
    const existing = await prisma.location.findMany({
        where: {
            label: { in: SEED_LOCATIONS.map((loc) => loc.label) },
        },
        select: { label: true },
    });
    const existingLabels = new Set(existing.map((loc) => loc.label));

    const missing = SEED_LOCATIONS.filter((loc) => !existingLabels.has(loc.label));
    if (missing.length > 0) {
        await prisma.location.createMany({ data: missing });
        console.log(`Seeded ${missing.length} location(s).`);
    } else {
        console.log("Seed locations already exist.");
    }
}

async function seedAdmin() {
    const email = (process.env.ADMIN_EMAIL ?? "admin@rideflow.in")
        .trim()
        .toLowerCase();

    const password = process.env.ADMIN_PASSWORD;

    if (!password) {
        throw new Error(
            "ADMIN_PASSWORD environment variable is required",
        );
    }

    const existingAdmin = await prisma.user.findFirst({
        where: {
            email: {
                equals: email,
                mode: "insensitive",
            },
        },
    });

    if (existingAdmin) {
        if (existingAdmin.role !== UserRole.ADMIN) {
            throw new Error(
                `User ${email} already exists but is not an ADMIN`,
            );
        }

        console.log(`Admin already exists: ${existingAdmin.email}`);
        return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const admin = await prisma.user.create({
        data: {
            name: "RideFlow Admin",
            email,
            passwordHash,
            role: UserRole.ADMIN,
        },
    });

    console.log(`Admin created: ${admin.email}`);
}

async function main() {
    await seedLocations();
    await seedAdmin();
}

main()
    .catch((error) => {
        console.error(error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
