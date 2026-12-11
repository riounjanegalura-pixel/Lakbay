import { SEED_HASH, SEED_SALT } from "@/lib/password";
import { kindFor, sampleCover } from "@/lib/photos";
import { derivePaymentStatus, refundTermsOf } from "./rules";
import type {
  Booking,
  DbState,
  Organizer,
  Package,
  PackageContent,
  Payment,
  PaymentPlan,
  TimelineEvent,
  User,
} from "./types";

/** Bump with a step in migrate.ts so saved data is upgraded, not replaced. */
export const DB_VERSION = 6;

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Manila calendar date, N days from `base`. */
function dateIn(base: Date, days: number): string {
  const d = new Date(base.getTime() + days * DAY);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(d);
}

function content(
  base: Date,
  c: {
    name: string;
    destination: string;
    start: number;
    nights: number;
    meetingPoint: string;
    itinerary: [string, string][];
    inclusions: string[];
    exclusions: string[];
    price: number;
    down: number;
    slots: number;
    refund: string;
    refundable?: boolean;
    refundDaysBefore?: number;
    callTime?: string;
    bring?: string[];
    extra?: number;
    min?: number;
  },
): PackageContent {
  return {
    name: c.name,
    destination: c.destination,
    startDate: dateIn(base, c.start),
    endDate: dateIn(base, c.start + c.nights),
    meetingPoint: c.meetingPoint,
    ...(c.callTime ? { callTime: c.callTime } : {}),
    ...(c.bring ? { thingsToBring: c.bring } : {}),
    ...(c.extra !== undefined ? { extraCostPerSeat: c.extra } : {}),
    itinerary: c.itinerary.map(([title, details]) => ({ title, details })),
    inclusions: c.inclusions,
    exclusions: c.exclusions,
    pricePerSeat: c.price,
    totalSlots: c.slots,
    ...(c.min !== undefined ? { minSlots: c.min } : {}),
    downPaymentPerSeat: c.down,
    balanceDueDate: dateIn(base, c.start - 30),
    refundPolicy: c.refund,
    ...(c.refundable === false ? { refundable: false } : {}),
    ...(c.refundDaysBefore !== undefined ? { refundable: true, refundDaysBefore: c.refundDaysBefore } : {}),
    photos: [sampleCover(kindFor(c.destination))],
  };
}

export function createSeed(now: Date = new Date()): DbState {
  const iso = (offsetMs: number) => new Date(now.getTime() + offsetMs).toISOString();

  const users: User[] = [
    { id: "u_ana", name: "Ana Reyes", email: "ana@example.test", phone: "0917 000 0001", role: "traveler", salt: SEED_SALT, passwordHash: SEED_HASH },
    { id: "u_ben", name: "Ben Lim", email: "ben@example.test", phone: "0917 000 0002", role: "traveler", salt: SEED_SALT, passwordHash: SEED_HASH },
    { id: "u_cara", name: "Cara Dizon", email: "cara@example.test", phone: "0917 000 0003", role: "traveler", salt: SEED_SALT, passwordHash: SEED_HASH },
    { id: "u_org1", name: "Marco Villanueva", email: "marco@example.test", phone: "0917 000 0011", role: "organizer", salt: SEED_SALT, passwordHash: SEED_HASH },
    { id: "u_org2", name: "Liza Mendoza", email: "liza@example.test", phone: "0917 000 0012", role: "organizer", salt: SEED_SALT, passwordHash: SEED_HASH },
    { id: "u_org3", name: "Rico Aquino", email: "rico@example.test", phone: "0917 000 0013", role: "organizer", salt: SEED_SALT, passwordHash: SEED_HASH },
    { id: "u_admin", name: "Lakbay Admin", email: "admin@example.test", phone: "0917 000 0099", role: "admin", salt: SEED_SALT, passwordHash: SEED_HASH },
  ];

  const organizers: Organizer[] = [
    {
      userId: "u_org1",
      brand: "Tabing Dagat Trips",
      bio: "Island and beach group trips with small groups and a fixed itinerary.",
      verification: "verified",
      idDocName: "gov-id.jpg",
      permitDocName: "business-permit.pdf",
      gcashNumber: "0917 000 0011",
      bankDetails: "Sample Bank · 0000-1111-22 · Tabing Dagat Trips",
    },
    {
      userId: "u_org2",
      brand: "Bundok at Bayan",
      bio: "Mountain, cultural and northern Luzon trips led by locals.",
      verification: "verified",
      idDocName: "gov-id.jpg",
      permitDocName: "business-permit.pdf",
      gcashNumber: "0917 000 0012",
      bankDetails: "Sample Bank · 0000-3333-44 · Bundok at Bayan",
    },
    {
      userId: "u_org3",
      brand: "Bagong Biyahe",
      bio: "New organizer running small weekend trips.",
      verification: "unverified",
      idDocName: null,
      permitDocName: null,
      gcashNumber: "",
      bankDetails: "",
    },
  ];

  const standardRefund =
    "Full refund of verified payments if you cancel 14 or more days before departure. No refund after that. If the organizer cancels, you get a full refund.";
  const refundStrict =
    "Non-refundable. Once your payment is verified it is not returned if you cancel. If the organizer cancels, you get a full refund.";

  const mk = (
    id: string,
    organizerId: string,
    status: Package["status"],
    c: PackageContent,
    extra: Partial<Package> = {},
  ): Package => ({
    id,
    organizerId,
    status,
    content: c,
    pendingEdit: null,
    createdAt: iso(-20 * DAY),
    ...extra,
  });

  const packages: Package[] = [
    mk(
      "pk_siargao",
      "u_org1",
      "published",
      content(now, {
        name: "Siargao island hop and Cloud 9 sunsets",
        destination: "Siargao, Surigao del Norte",
        start: 54,
        nights: 3,
        meetingPoint: "Sayak Airport arrivals, 9:00 AM",
        callTime: "09:00",
        bring: ["Valid ID", "Swimwear and extra clothes", "Reef-safe sunscreen", "Cash for dinners"],
        extra: 2500,
        min: 5,
        itinerary: [
          ["Arrival and Cloud 9 boardwalk", "Meet at the airport, check in, free time, group dinner in General Luna."],
          ["Three-island hop", "Naked, Daku and Guyam islands by boat with grilled lunch on the sandbar."],
          ["Sugba Lagoon and Magpupungko", "Lagoon swim in the morning, tidal pools at low tide in the afternoon."],
          ["Free morning and departure", "Souvenir stop, transfer to the airport by 1:00 PM."],
        ],
        inclusions: ["3 nights shared fan room", "Airport transfers", "Island-hop boat and lunch", "Environmental and entrance fees", "Local guide"],
        exclusions: ["Airfare", "Dinners except day 1", "Surf lessons"],
        price: 9800,
        down: 3000,
        slots: 12,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_elnido",
      "u_org1",
      "published",
      content(now, {
        name: "El Nido Tour A and C, 4 days",
        destination: "El Nido, Palawan",
        start: 70,
        nights: 3,
        meetingPoint: "El Nido Airport arrivals, 10:30 AM",
        callTime: "10:30",
        bring: ["Valid ID", "Dry bag", "Aqua shoes"],
        extra: 2000,
        min: 6,
        itinerary: [
          ["Arrival and town walk", "Check in, sunset at Corong-Corong."],
          ["Tour A", "Big Lagoon, Small Lagoon, Secret Lagoon, Shimizu Island lunch."],
          ["Tour C", "Hidden Beach, Matinloc Shrine, Helicopter Island."],
          ["Departure", "Breakfast and airport transfer."],
        ],
        inclusions: ["3 nights twin-share aircon room", "Tour A and Tour C with lunch", "Terminal and environmental fees", "Airport transfers"],
        exclusions: ["Airfare", "Dinners", "Kayak rental"],
        price: 12500,
        down: 4000,
        slots: 10,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_batanes",
      "u_org2",
      "published",
      content(now, {
        name: "Batanes north and south loop",
        destination: "Batanes",
        start: 85,
        nights: 3,
        meetingPoint: "Basco Airport arrivals, 11:00 AM",
        callTime: "11:00",
        bring: ["Valid ID", "Windbreaker", "Walking shoes"],
        extra: 1500,
        itinerary: [
          ["Arrival and Basco", "Check in, Chawa View Deck sunset."],
          ["North Batan", "Naidi Hills, Vayang Rolling Hills, Valugan Boulder Beach, Tukon Chapel."],
          ["Sabtang Island", "Boat crossing, Savidug and Chavayan villages, Nakabuang Cave."],
          ["Departure", "Last stop at the lighthouse, airport transfer."],
        ],
        inclusions: ["3 nights homestay", "Tricycle and van tours", "Sabtang boat", "Meals on tour days", "Local guide"],
        exclusions: ["Airfare", "Souvenirs", "Travel insurance"],
        price: 18900,
        down: 6000,
        slots: 8,
        refund: refundStrict,
        refundable: false,
      }),
    ),
    mk(
      "pk_sagada",
      "u_org2",
      "published",
      content(now, {
        name: "Sagada caves and sunrise weekend",
        destination: "Sagada, Mountain Province",
        start: 48,
        nights: 2,
        meetingPoint: "Victory Liner Cubao terminal, 8:30 PM the night before",
        callTime: "20:30",
        bring: ["Valid ID", "Jacket", "Clothes that can get muddy", "Cash for meals and fare"],
        extra: 2200,
        itinerary: [
          ["Arrival and hanging coffins", "Check in, Echo Valley walk, Lumiang burial cave."],
          ["Sumaguing cave and sunrise", "Sunrise at Kiltepan, then cave connection with a local guide."],
          ["Falls and departure", "Bomod-ok or Bokong Falls, lunch, ride back."],
        ],
        inclusions: ["2 nights dorm bed", "Guide fees", "Cave fees", "Breakfast"],
        exclusions: ["Bus fare", "Lunch and dinner", "Cave helmets rental"],
        price: 4200,
        down: 1500,
        slots: 14,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_moalboal",
      "u_org1",
      "published",
      content(now, {
        name: "Moalboal sardine run and Kawasan canyoneering",
        destination: "Moalboal and Badian, Cebu",
        start: 42,
        nights: 2,
        meetingPoint: "Cebu South Bus Terminal, 7:00 AM",
        callTime: "07:00",
        bring: ["Valid ID", "Water shoes", "Extra clothes"],
        extra: 800,
        min: 6,
        itinerary: [
          ["Transfer and Panagsama Beach", "Check in, snorkel the sardine run in the afternoon."],
          ["Kawasan Falls canyoneering", "Guided canyoneering with lunch at the falls."],
          ["Turtles and return", "Morning snorkel, transfer back to Cebu City."],
        ],
        inclusions: ["2 nights shared room", "Canyoneering with guide", "Van transfers", "Lunch on day 2"],
        exclusions: ["Snorkel gear rental", "Dinners"],
        price: 5600,
        down: 2000,
        slots: 10,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_pulag",
      "u_org2",
      "published",
      content(now, {
        name: "Mt. Pulag Akiki trail sunrise climb",
        destination: "Mt. Pulag, Benguet",
        start: 60,
        nights: 1,
        meetingPoint: "Baguio City, Ranger Station briefing, 4:00 PM",
        callTime: "16:00",
        bring: ["Valid ID", "Medical certificate", "Thermal layers", "Headlamp"],
        extra: 1200,
        itinerary: [
          ["Briefing and ascent", "DENR briefing, jump-off, trek to the camp area."],
          ["Summit sunrise and descent", "Sea-of-clouds sunrise, descent, breakfast, transfer to Baguio."],
        ],
        inclusions: ["Guide and porter share", "Registration and permits", "Camp fee", "Meals on the mountain"],
        exclusions: ["Tent rental", "Transport to Baguio"],
        price: 3300,
        down: 1000,
        slots: 12,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_camiguin",
      "u_org2",
      "published",
      content(now, {
        name: "Camiguin white island and springs",
        destination: "Camiguin",
        start: 100,
        nights: 3,
        meetingPoint: "Balingoan Port, 8:00 AM",
        itinerary: [
          ["Ferry and island loop", "Ferry from Balingoan, Sunken Cemetery, Old Church ruins."],
          ["White Island and Mantigue", "Sandbar sunrise, Mantigue Island snorkel."],
          ["Springs and falls", "Ardent Hot Spring, Katibawasan and Tuasan Falls."],
          ["Departure", "Ferry back."],
        ],
        inclusions: ["3 nights twin-share room", "Island and land tours", "Ferry fares", "Breakfast"],
        exclusions: ["Lunch and dinner", "Snorkel rental"],
        price: 8900,
        down: 3000,
        slots: 10,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_coron",
      "u_org1",
      "published",
      content(now, {
        name: "Coron lagoons and wreck snorkel",
        destination: "Coron, Palawan",
        start: 115,
        nights: 3,
        meetingPoint: "Francisco B. Reyes Airport, 10:00 AM",
        itinerary: [
          ["Arrival and Mt. Tapyas", "Check in, sunset at Mt. Tapyas."],
          ["Kayangan and Twin Lagoon", "Island tour with lunch."],
          ["Wreck snorkel and Siete Pecados", "Japanese wrecks, reefs, Maquinit hot spring."],
          ["Departure", "Airport transfer."],
        ],
        inclusions: ["3 nights twin-share room", "Two island tours with lunch", "Entrance fees", "Airport transfers"],
        exclusions: ["Airfare", "Dinners"],
        price: 14200,
        down: 4500,
        slots: 10,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_bohol_review",
      "u_org1",
      "pending_review",
      content(now, {
        name: "Bohol countryside and Chocolate Hills",
        destination: "Bohol",
        start: 90,
        nights: 2,
        meetingPoint: "Tagbilaran Port, 8:00 AM",
        itinerary: [
          ["Loboc and Chocolate Hills", "River lunch cruise, Chocolate Hills, tarsier sanctuary."],
          ["Island hop", "Balicasag and Virgin Island."],
          ["Departure", "Free morning, port transfer."],
        ],
        inclusions: ["2 nights twin-share room", "Countryside tour", "Island hop with lunch", "Port transfers"],
        exclusions: ["Ferry fare", "Dinners"],
        price: 6400,
        down: 2000,
        slots: 12,
        refund: standardRefund,
        refundDaysBefore: 14,
      }),
    ),
    mk(
      "pk_draft",
      "u_org3",
      "draft",
      {
        ...content(now, {
          name: "Taal volcano day trip",
          destination: "Tagaytay, Cavite",
          start: 65,
          nights: 0,
          meetingPoint: "",
          itinerary: [],
          inclusions: [],
          exclusions: [],
          price: 2200,
          down: 800,
          slots: 15,
          refund: "",
        }),
      },
    ),
  ];

  // ── bookings ─────────────────────────────────────────────────────────────

  const bookings: Booking[] = [];
  const payments: Payment[] = [];
  let seq = 100;
  const id = (p: string) => `${p}_${++seq}`;

  const contacts: Record<string, Booking["emergencyContact"]> = {
    u_ana: { name: "Rosa Reyes", phone: "0917 555 0141" },
    u_ben: { name: "Lita Lim", phone: "0917 555 0142" },
    u_cara: { name: "Noel Dizon", phone: "0917 555 0143" },
  };

  const births: Record<string, string> = {
    "Ana Reyes": "1998-03-14",
    "Joy Reyes": "2001-07-02",
    "Mark Reyes": "1996-11-23",
    "Ben Lim": "1995-04-12",
    "Ria Lim": "1997-09-30",
    "Tom Lim": "1993-01-08",
    "Gia Lim": "2000-06-17",
    "Cara Dizon": "1992-02-25",
    "Dan Dizon": "1990-10-05",
    "Eli Dizon": "1999-12-19",
    "Fay Dizon": "2003-05-11",
    "Gus Dizon": "1988-08-28",
    "Hal Cruz": "1994-03-03",
    "Ivy Cruz": "1995-07-21",
  };

  function booking(opts: {
    pkg: string;
    traveler: string;
    names: string[];
    plan: PaymentPlan;
    status: Booking["status"];
    createdAgoH: number;
    holdInH?: number;
    holdReason?: Booking["holdReason"];
    timeline: [TimelineEvent["kind"], TimelineEvent["actor"], number, string?][];
  }): Booking {
    const p = packages.find((x) => x.id === opts.pkg)!;
    const b: Booking = {
      id: id("bk"),
      packageId: p.id,
      travelerId: opts.traveler,
      seats: opts.names.length,
      travelerNames: opts.names,
      travelerBirthdates: opts.names.map((n) => births[n]),
      emergencyContact: contacts[opts.traveler],
      plan: opts.plan,
      status: opts.status,
      paymentStatus: "unpaid",
      pricePerSeat: p.content.pricePerSeat,
      downPaymentPerSeat: p.content.downPaymentPerSeat,
      balanceDueDate: p.content.balanceDueDate,
      refundTerms: refundTermsOf(p.content),
      holdExpiresAt: opts.holdInH !== undefined ? iso(opts.holdInH * HOUR) : null,
      holdReason: opts.holdReason ?? null,
      createdAt: iso(-opts.createdAgoH * HOUR),
      timeline: opts.timeline.map(([kind, actor, agoH, note]) => ({
        at: iso(-agoH * HOUR),
        kind,
        actor,
        note,
      })),
    };
    bookings.push(b);
    return b;
  }

  function pay(
    b: Booking,
    kind: Payment["kind"],
    amount: number,
    status: Payment["status"],
    agoH: number,
    rejectReason?: string,
  ) {
    payments.push({
      id: id("pay"),
      bookingId: b.id,
      kind,
      amount,
      method: "gcash",
      receiptName: "gcash-receipt.jpg",
      receiptData: null,
      status,
      rejectReason,
      submittedAt: iso(-agoH * HOUR),
      decidedAt: status === "submitted" ? undefined : iso(-(agoH - 1) * HOUR),
    });
  }

  // Ana: pending on Sagada (2 seats)
  booking({
    pkg: "pk_sagada",
    traveler: "u_ana",
    names: ["Ana Reyes", "Joy Reyes"],
    plan: "down_plus_balance",
    status: "pending",
    createdAgoH: 3,
    holdInH: 21,
    holdReason: "organizer_reply",
    timeline: [["requested", "traveler", 3]],
  });

  // Ana: approved, awaiting payment on Pulag
  booking({
    pkg: "pk_pulag",
    traveler: "u_ana",
    names: ["Ana Reyes"],
    plan: "full",
    status: "awaiting_payment",
    createdAgoH: 30,
    holdInH: 16,
    holdReason: "receipt_upload",
    timeline: [
      ["requested", "traveler", 30],
      ["approved", "organizer", 8],
    ],
  });

  // Ana: down payment verified → confirmed, balance later, on Siargao (2 seats)
  const confirmed = booking({
    pkg: "pk_siargao",
    traveler: "u_ana",
    names: ["Ana Reyes", "Mark Reyes"],
    plan: "down_plus_balance",
    status: "confirmed",
    createdAgoH: 120,
    timeline: [
      ["requested", "traveler", 120],
      ["approved", "organizer", 100],
      ["receipt_submitted", "traveler", 90],
      ["receipt_verified", "organizer", 80],
    ],
  });
  pay(confirmed, "down", confirmed.downPaymentPerSeat * 2, "verified", 90);

  // Ana: rejected receipt on Batanes, hold restarted
  const rejected = booking({
    pkg: "pk_batanes",
    traveler: "u_ana",
    names: ["Ana Reyes"],
    plan: "down_plus_balance",
    status: "awaiting_payment",
    createdAgoH: 40,
    holdInH: 20,
    holdReason: "receipt_upload",
    timeline: [
      ["requested", "traveler", 40],
      ["approved", "organizer", 30],
      ["receipt_submitted", "traveler", 6],
      ["receipt_rejected", "organizer", 4, "The amount on the receipt does not match the down payment."],
    ],
  });
  pay(rejected, "down", rejected.downPaymentPerSeat, "rejected", 6, "The amount on the receipt does not match the down payment.");

  // Other joiners fill Moalboal (10 of 10) and part-fill other trips.
  const fill = (pkg: string, traveler: string, names: string[]) => {
    const b = booking({
      pkg,
      traveler,
      names,
      plan: "full",
      status: "confirmed",
      createdAgoH: 200,
      timeline: [
        ["requested", "traveler", 200],
        ["approved", "organizer", 190],
        ["receipt_submitted", "traveler", 180],
        ["receipt_verified", "organizer", 170],
      ],
    });
    pay(b, "full", b.pricePerSeat * names.length, "verified", 180);
  };
  fill("pk_moalboal", "u_ben", ["Ben Lim", "Ria Lim", "Tom Lim", "Gia Lim"]);
  fill("pk_moalboal", "u_cara", ["Cara Dizon", "Dan Dizon", "Eli Dizon", "Fay Dizon"]);
  fill("pk_moalboal", "u_ben", ["Hal Cruz", "Ivy Cruz"]);
  fill("pk_siargao", "u_cara", ["Cara Dizon", "Dan Dizon", "Eli Dizon"]);
  fill("pk_sagada", "u_ben", ["Ben Lim", "Ria Lim"]);
  fill("pk_batanes", "u_cara", ["Cara Dizon", "Dan Dizon", "Eli Dizon", "Fay Dizon", "Gus Dizon"]);

  for (const b of bookings) {
    b.paymentStatus = derivePaymentStatus(b, payments.filter((p) => p.bookingId === b.id), []);
  }

  const ana = bookings.filter((b) => b.travelerId === "u_ana");

  return {
    version: DB_VERSION,
    seq: seq + 1000,
    seededAt: now.toISOString(),
    demoOffsetMs: 0,
    sessionUserId: "u_ana",
    users,
    organizers,
    packages,
    bookings,
    payments,
    refunds: [],
    reviews: [],
    questions: [],
    messages: [],
    announcements: [],
    notifications: [
      {
        id: "n_1",
        userId: "u_ana",
        title: "Receipt rejected",
        body: "Batanes north and south loop: The amount on the receipt does not match the down payment.",
        href: `/bookings/${rejected.id}/pay`,
        createdAt: iso(-4 * HOUR),
        read: false,
      },
      {
        id: "n_2",
        userId: "u_ana",
        title: "Request approved",
        body: "Pay and upload your receipt within 24 hours for Mt. Pulag Akiki trail sunrise climb.",
        href: `/bookings/${ana[1].id}/pay`,
        createdAt: iso(-8 * HOUR),
        read: false,
      },
    ],
    reports: [],
  };
}

