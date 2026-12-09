const test = require("node:test");
const assert = require("node:assert/strict");
const {
  findAppointmentConflict,
  getDoctorAppointmentSlots,
  generateAppointmentSlots,
  getAppointmentDurationMinutes,
  getDoctorAppointmentExtensionOptions,
  isAppointmentWithinAvailability,
  parseRequestedAppointmentDate,
} = require("./appointment_availability");

const mondaySchedule = [
  {
    day: "Monday",
    open: new Date("2026-12-07T09:00:00.000Z"),
    close: new Date("2026-12-07T12:00:00.000Z"),
    slots: [
      new Date("2026-12-07T09:00:00.000Z"),
      new Date("2026-12-07T10:00:00.000Z"),
      new Date("2026-12-07T11:00:00.000Z"),
    ],
  },
];

test("accepts only configured appointment slots on the configured weekday", () => {
  assert.equal(
    isAppointmentWithinAvailability(
      new Date("2026-12-14T10:00:00.000Z"),
      mondaySchedule
    ),
    true
  );
  assert.equal(
    isAppointmentWithinAvailability(
      new Date("2026-12-14T10:30:00.000Z"),
      mondaySchedule
    ),
    false
  );
  assert.equal(
    isAppointmentWithinAvailability(
      new Date("2026-12-15T10:00:00.000Z"),
      mondaySchedule
    ),
    false
  );
  assert.equal(
    isAppointmentWithinAvailability(
      new Date("2026-12-14T12:00:00.000Z"),
      mondaySchedule
    ),
    false
  );
});

test("supports a time range when a legacy schedule has no generated slots", () => {
  const legacySchedule = [{ ...mondaySchedule[0], slots: [] }];
  assert.equal(
    isAppointmentWithinAvailability(
      new Date("2026-12-14T09:30:00.000Z"),
      legacySchedule
    ),
    true
  );
});

test("parses requested 12-hour times on the supplied date", () => {
  assert.equal(
    parseRequestedAppointmentDate("2026-12-07", "2:15 PM").toISOString(),
    "2026-12-07T14:15:00.000Z"
  );
  assert.equal(parseRequestedAppointmentDate("2026-12-07", "25:00"), null);
});

test("generates every complete slot at the configured duration", () => {
  const slots = generateAppointmentSlots(
    "2026-12-07T09:00:00.000Z",
    "2026-12-07T12:00:00.000Z",
    60
  );
  assert.deepEqual(
    slots.map((slot) => slot.toISOString()),
    [
      "2026-12-07T09:00:00.000Z",
      "2026-12-07T10:00:00.000Z",
      "2026-12-07T11:00:00.000Z",
    ]
  );
  assert.deepEqual(
    generateAppointmentSlots(
      "2026-12-07T09:00:00.000Z",
      "2026-12-07T09:30:00.000Z",
      60
    ),
    []
  );
});

test("uses the doctor's configured slot length for appointment chat", () => {
  assert.equal(
    getAppointmentDurationMinutes(
      new Date("2026-12-14T10:00:00.000Z"),
      [{ day: "Monday", slotDurationMinutes: 30, slots: [] }]
    ),
    30
  );
});

test("uses the previous weekday's slot duration after midnight", () => {
  const overnightSchedule = [
    {
      day: "Monday",
      open: new Date("2026-12-07T23:00:00.000Z"),
      close: new Date("2026-12-08T01:00:00.000Z"),
      slotDurationMinutes: 30,
      slots: [new Date("2026-12-08T00:00:00.000Z")],
    },
  ];
  assert.equal(
    getAppointmentDurationMinutes(
      new Date("2026-12-15T00:00:00.000Z"),
      overnightSchedule
    ),
    30
  );
});

test("offers only free extension periods inside doctor availability", async () => {
  const appointment = {
    appointmentID: "current",
    date: new Date("2026-12-14T10:00:00.000Z"),
    durationMinutes: 30,
  };
  const doctor = {
    clodocsID: "doctor",
    daysAndTimeOfConsultation: [
      {
        day: "Monday",
        open: new Date("2026-12-14T09:00:00.000Z"),
        close: new Date("2026-12-14T12:00:00.000Z"),
        slots: [
          new Date("2026-12-14T09:00:00.000Z"),
          new Date("2026-12-14T09:30:00.000Z"),
          new Date("2026-12-14T10:00:00.000Z"),
          new Date("2026-12-14T10:30:00.000Z"),
          new Date("2026-12-14T11:00:00.000Z"),
          new Date("2026-12-14T11:30:00.000Z"),
        ],
        slotDurationMinutes: 30,
      },
    ],
  };
  const AppointmentModel = {
    find: () => ({
      select: async () => [
        {
          appointmentID: "next",
          date: new Date("2026-12-14T11:00:00.000Z"),
          durationMinutes: 30,
        },
      ],
    }),
  };

  assert.deepEqual(
    await getDoctorAppointmentExtensionOptions({
      AppointmentModel,
      doctor,
      appointment,
      now: new Date("2026-12-14T10:30:00.000Z"),
    }),
    [15, 30]
  );
  assert.deepEqual(
    await getDoctorAppointmentExtensionOptions({
      AppointmentModel,
      doctor,
      appointment,
      now: new Date("2026-12-14T10:29:59.999Z"),
    }),
    []
  );
});

test("limits extensions to the schedule boundary and overlapping bookings", async () => {
  const appointment = {
    appointmentID: "current",
    date: new Date("2026-12-14T10:00:00.000Z"),
    durationMinutes: 30,
  };
  const doctor = {
    clodocsID: "doctor",
    daysAndTimeOfConsultation: [
      {
        day: "Monday",
        open: new Date("2026-12-14T09:00:00.000Z"),
        close: new Date("2026-12-14T10:45:00.000Z"),
        slots: [],
      },
    ],
  };
  const AppointmentModel = {
    find: () => ({
      select: async () => [],
    }),
  };

  assert.deepEqual(
    await getDoctorAppointmentExtensionOptions({
      AppointmentModel,
      doctor,
      appointment,
      now: new Date("2026-12-14T10:30:00.000Z"),
    }),
    [15]
  );

  AppointmentModel.find = () => ({
    select: async () => [
      {
        appointmentID: "overlapping",
        date: new Date("2026-12-14T10:15:00.000Z"),
        durationMinutes: 60,
      },
    ],
  });
  assert.deepEqual(
    await getDoctorAppointmentExtensionOptions({
      AppointmentModel,
      doctor: {
        ...doctor,
        daysAndTimeOfConsultation: [
          {
            ...doctor.daysAndTimeOfConsultation[0],
            close: new Date("2026-12-14T12:00:00.000Z"),
          },
        ],
      },
      appointment,
      now: new Date("2026-12-14T10:30:00.000Z"),
    }),
    []
  );
});

test("detects overlapping appointment intervals with different slot lengths", async () => {
  const existingAppointment = {
    appointmentID: "existing",
    date: new Date("2026-12-14T10:00:00.000Z"),
    durationMinutes: 30,
  };
  const AppointmentModel = {
    find: () => ({
      select: async () => [existingAppointment],
    }),
  };

  assert.equal(
    await findAppointmentConflict(AppointmentModel, {
      doctorID: "doctor",
      appointmentDate: new Date("2026-12-14T10:15:00.000Z"),
      durationMinutes: 15,
    }),
    existingAppointment
  );
  assert.equal(
    await findAppointmentConflict(AppointmentModel, {
      doctorID: "doctor",
      appointmentDate: new Date("2026-12-14T10:30:00.000Z"),
      durationMinutes: 15,
    }),
    null
  );
});

test("marks reserved and overlapping doctor slots as taken", () => {
  const slots = getDoctorAppointmentSlots(
    mondaySchedule,
    [
      {
        date: new Date("2026-12-14T10:15:00.000Z"),
        durationMinutes: 30,
      },
    ],
    {
      from: new Date("2026-12-14T08:00:00.000Z"),
      now: new Date("2026-12-14T08:00:00.000Z"),
      days: 1,
    }
  );

  assert.deepEqual(
    slots.map(({ date, taken }) => [date.toISOString(), taken]),
    [
      ["2026-12-14T09:00:00.000Z", false],
      ["2026-12-14T10:00:00.000Z", true],
      ["2026-12-14T11:00:00.000Z", false],
    ]
  );
});
