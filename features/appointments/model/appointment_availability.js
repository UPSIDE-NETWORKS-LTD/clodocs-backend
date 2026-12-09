const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

const getTimeSinceMidnight = (date) =>
  ((date.getUTCHours() * 60 + date.getUTCMinutes()) * 60 +
    date.getUTCSeconds()) *
    1000 +
  date.getUTCMilliseconds();

const generateAppointmentSlots = (open, close, slotDurationMinutes) => {
  const start = new Date(open);
  const end = new Date(close);
  const durationMinutes = Number(slotDurationMinutes);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end.getTime() <= start.getTime() ||
    ![15, 30, 45, 60].includes(durationMinutes)
  ) {
    return [];
  }

  const durationMs = durationMinutes * 60 * 1000;
  const slots = [];
  for (
    let currentTime = start.getTime();
    currentTime + durationMs <= end.getTime();
    currentTime += durationMs
  ) {
    slots.push(new Date(currentTime));
  }
  return slots;
};

const getDoctorAppointmentSlots = (
  availability,
  reservations,
  { from = new Date(), days = 22, now = new Date() } = {}
) => {
  if (!Array.isArray(availability) || !Array.isArray(reservations)) return [];

  const dayMilliseconds = 24 * 60 * 60 * 1000;
  const firstDay = Date.UTC(
    from.getUTCFullYear(),
    from.getUTCMonth(),
    from.getUTCDate()
  );
  const finalDay = firstDay + days * dayMilliseconds;
  const slots = [];

  for (let offset = 0; offset < days; offset += 1) {
    const dayStart = firstDay + offset * dayMilliseconds;
    const day = new Date(dayStart).getUTCDay();
    const dayName = WEEKDAYS[day];

    for (const entry of availability) {
      if (!entry || !entry.day) continue;
      const normalizedDay = String(entry.day).trim().toLowerCase();
      if (
        normalizedDay !== dayName &&
        normalizedDay !== dayName.slice(0, 3) &&
        normalizedDay !== String(day)
      ) {
        continue;
      }

      const open = new Date(entry.open);
      if (Number.isNaN(open.getTime())) continue;
      const anchorDay = Date.UTC(
        open.getUTCFullYear(),
        open.getUTCMonth(),
        open.getUTCDate()
      );
      const storedSlots = Array.isArray(entry.slots) ? entry.slots : [];
      const baseSlots = storedSlots.length
        ? storedSlots.map((slot) => new Date(slot))
        : generateAppointmentSlots(
            open,
            entry.close,
            Number(entry.slotDurationMinutes) || 60
          );

      for (const baseSlot of baseSlots) {
        if (Number.isNaN(baseSlot.getTime())) continue;
        const slotDayOffset = Math.floor(
          (Date.UTC(
            baseSlot.getUTCFullYear(),
            baseSlot.getUTCMonth(),
            baseSlot.getUTCDate()
          ) -
            anchorDay) /
            dayMilliseconds
        );
        const appointmentDate = new Date(
          dayStart +
            slotDayOffset * dayMilliseconds +
            getTimeSinceMidnight(baseSlot)
        );
        const durationMinutes =
          Number(entry.slotDurationMinutes) ||
          getAppointmentDurationMinutes(appointmentDate, [entry]);
        const start = appointmentDate.getTime();
        const end = start + durationMinutes * 60 * 1000;
        if (
          start <= now.getTime() ||
          start < from.getTime() ||
          start >= finalDay
        ) {
          continue;
        }

        const taken = reservations.some((reservation) => {
          const reservationStart = new Date(reservation.date).getTime();
          const reservationDuration =
            Number(reservation.durationMinutes) || 60;
          const reservationEnd =
            reservationStart + reservationDuration * 60 * 1000;
          return reservationStart < end && reservationEnd > start;
        });
        slots.push({ date: appointmentDate, durationMinutes, taken });
      }
    }
  }

  return slots.sort((left, right) => left.date - right.date);
};

const parseRequestedAppointmentDate = (requestedDate, requestedTime) => {
  const date = new Date(requestedDate);
  if (Number.isNaN(date.getTime())) return null;

  if (!requestedTime) return date;

  const timeMatch = String(requestedTime)
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);

  if (!timeMatch) {
    const dateTime = new Date(requestedTime);
    return Number.isNaN(dateTime.getTime()) ? null : dateTime;
  }

  let hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const meridiem = timeMatch[3] && timeMatch[3].toUpperCase();
  if (
    minutes > 59 ||
    (meridiem ? hours < 1 || hours > 12 : hours > 23)
  ) {
    return null;
  }
  if (meridiem) {
    hours = (hours % 12) + (meridiem === "PM" ? 12 : 0);
  }

  date.setUTCHours(hours, minutes, 0, 0);
  return date;
};

const isAppointmentWithinAvailability = (appointmentDate, availability) => {
  if (
    !(appointmentDate instanceof Date) ||
    Number.isNaN(appointmentDate.getTime()) ||
    !Array.isArray(availability)
  ) {
    return false;
  }

  const appointmentTime = getTimeSinceMidnight(appointmentDate);

  return availability.some((entry) => {
    if (!entry || !entry.day || !entry.open || !entry.close) return false;

    const open = new Date(entry.open);
    const close = new Date(entry.close);
    if (
      Number.isNaN(open.getTime()) ||
      Number.isNaN(close.getTime()) ||
      close.getTime() <= open.getTime()
    ) {
      return false;
    }

    const openTime = getTimeSinceMidnight(open);
    const closeTime = getTimeSinceMidnight(close);
    const isInTimeRange =
      closeTime > openTime
        ? appointmentTime >= openTime && appointmentTime < closeTime
        : appointmentTime >= openTime || appointmentTime < closeTime;

    if (!isInTimeRange) return false;
    const appointmentDay = appointmentDate.getUTCDay();
    const scheduleDay =
      closeTime <= openTime && appointmentTime < closeTime
        ? (appointmentDay + 6) % 7
        : appointmentDay;
    const normalizedDay = String(entry.day).trim().toLowerCase();
    const dayName = WEEKDAYS[scheduleDay];
    if (
      normalizedDay !== dayName &&
      normalizedDay !== dayName.slice(0, 3) &&
      normalizedDay !== String(scheduleDay)
    ) {
      return false;
    }
    if (!Array.isArray(entry.slots) || entry.slots.length === 0) return true;

    return entry.slots.some((slot) => {
      const slotDate = new Date(slot);
      return (
        !Number.isNaN(slotDate.getTime()) &&
        getTimeSinceMidnight(slotDate) === appointmentTime
      );
    });
  });
};

const getAppointmentDurationMinutes = (appointmentDate, availability) => {
  if (
    !(appointmentDate instanceof Date) ||
    Number.isNaN(appointmentDate.getTime()) ||
    !Array.isArray(availability)
  ) {
    return 60;
  }

  const appointmentTime = getTimeSinceMidnight(appointmentDate);
  const dayIndex = appointmentDate.getUTCDay();
  const dayName = WEEKDAYS[dayIndex];
  const isMatchingSlot = (entry) =>
    Array.isArray(entry.slots) &&
    entry.slots.some((slot) => {
      const slotDate = new Date(slot);
      return (
        !Number.isNaN(slotDate.getTime()) &&
        getTimeSinceMidnight(slotDate) === appointmentTime
      );
    });
  const matchingDay =
    availability.find(
      (entry) =>
        entry &&
        isAppointmentWithinAvailability(appointmentDate, [entry]) &&
        isMatchingSlot(entry)
    ) ||
    availability.find(
      (entry) =>
        entry &&
        isAppointmentWithinAvailability(appointmentDate, [entry]) &&
        (!entry.slots || entry.slots.length === 0)
    ) ||
    availability.find((entry) => {
      if (!entry || entry.open || entry.close || !entry.day) return false;
      const day = String(entry.day).trim().toLowerCase();
      return (
        day === dayName ||
        day === dayName.slice(0, 3) ||
        day === String(dayIndex)
      );
    });
  if (!matchingDay) return 60;

  const configuredDuration = Number(matchingDay.slotDurationMinutes);
  if ([15, 30, 45, 60].includes(configuredDuration)) {
    return configuredDuration;
  }

  if (Array.isArray(matchingDay.slots) && matchingDay.slots.length > 1) {
    const times = matchingDay.slots
      .map((slot) => new Date(slot))
      .filter((slot) => !Number.isNaN(slot.getTime()))
      .map(getTimeSinceMidnight)
      .sort((left, right) => left - right);
    const nextSlot = times.find((time) => time > appointmentTime);
    if (nextSlot) {
      const inferredDuration = (nextSlot - appointmentTime) / 60000;
      if ([15, 30, 45, 60].includes(inferredDuration)) {
        return inferredDuration;
      }
    }
    const previousSlots = times.filter((time) => time < appointmentTime);
    if (previousSlots.length > 0) {
      const inferredDuration =
        (appointmentTime - previousSlots[previousSlots.length - 1]) / 60000;
      if ([15, 30, 45, 60].includes(inferredDuration)) {
        return inferredDuration;
      }
    }
  }
  return 60;
};

const getDoctorAppointmentExtensionOptions = async ({
  AppointmentModel,
  doctor,
  appointment,
  now = new Date(),
}) => {
  const durationMinutes = Number(appointment.durationMinutes) || 60;
  const startsAt = new Date(appointment.date);
  const scheduledEnd = new Date(
    startsAt.getTime() + durationMinutes * 60 * 1000
  );
  if (
    !Number.isFinite(scheduledEnd.getTime()) ||
    now.getTime() < scheduledEnd.getTime() ||
    !Array.isArray(doctor.daysAndTimeOfConsultation)
  ) {
    return [];
  }

  const maxRangeEnd = new Date(scheduledEnd.getTime() + 24 * 60 * 60 * 1000);
  const scheduleEntries = doctor.daysAndTimeOfConsultation.filter((entry) => {
    if (!entry || !entry.open || !entry.close) return false;
    const rangeOnlyEntry = { ...entry, slots: [] };
    return (
      isAppointmentWithinAvailability(scheduledEnd, [rangeOnlyEntry]) &&
      isAppointmentWithinAvailability(
        new Date(scheduledEnd.getTime() + 15 * 60 * 1000 - 1),
        [rangeOnlyEntry]
      )
    );
  });
  if (scheduleEntries.length === 0) return [];

  let latestAvailableEnd = scheduledEnd;
  for (let minutes = 15; minutes <= 24 * 60; minutes += 15) {
    const intervalEnd = new Date(
      scheduledEnd.getTime() + minutes * 60 * 1000
    );
    if (
      intervalEnd > maxRangeEnd ||
      !scheduleEntries.some((entry) =>
        isAppointmentWithinAvailability(
          new Date(intervalEnd.getTime() - 1),
          [{ ...entry, slots: [] }]
        )
      )
    ) {
      break;
    }
    latestAvailableEnd = intervalEnd;
  }

  const reservations = await AppointmentModel.find({
    "doctor.clodocsID": doctor.clodocsID,
    appointmentID: { $ne: appointment.appointmentID },
    status: { $in: ["upcoming", "pending_payment"] },
    date: {
      $gte: new Date(scheduledEnd.getTime() - 24 * 60 * 60 * 1000),
      $lt: latestAvailableEnd,
    },
  }).select("appointmentID date durationMinutes");

  const nextReservationStart = reservations.reduce((earliest, reservation) => {
    const reservationStart = new Date(reservation.date).getTime();
    const reservationEnd =
      reservationStart +
      (Number(reservation.durationMinutes) || 60) * 60 * 1000;
    if (reservationEnd <= scheduledEnd.getTime()) return earliest;
    return Math.min(earliest, Math.max(scheduledEnd.getTime(), reservationStart));
  }, latestAvailableEnd.getTime());

  const freeMinutes = Math.floor(
    (nextReservationStart - scheduledEnd.getTime()) / (15 * 60 * 1000)
  ) * 15;
  const options = [];
  for (let minutes = 15; minutes <= freeMinutes; minutes += 15) {
    options.push(minutes);
  }
  return options;
};

const getAppointmentReservationKey = (doctorID, appointmentDate) =>
  `${doctorID}:${appointmentDate.getTime()}`;

const findAppointmentConflict = async (
  AppointmentModel,
  { doctorID, patientID, appointmentDate, durationMinutes, excludeAppointmentID }
) => {
  const start = appointmentDate.getTime();
  const end = start + durationMinutes * 60 * 1000;
  const query = {
    status: { $in: ["upcoming", "pending_payment"] },
    date: {
      $gte: new Date(start - 60 * 60 * 1000),
      $lt: new Date(end),
    },
  };
  if (doctorID) query["doctor.clodocsID"] = doctorID;
  if (patientID) query["patient.clodocsID"] = patientID;
  if (excludeAppointmentID) {
    query.appointmentID = { $ne: excludeAppointmentID };
  }

  const candidates = await AppointmentModel.find(query).select(
    "appointmentID date durationMinutes"
  );
  return (
    candidates.find((candidate) => {
      const candidateStart = new Date(candidate.date).getTime();
      const candidateDuration = Number(candidate.durationMinutes) || 60;
      const candidateEnd =
        candidateStart + candidateDuration * 60 * 1000;
      return candidateStart < end && candidateEnd > start;
    }) || null
  );
};

module.exports = {
  findAppointmentConflict,
  getDoctorAppointmentSlots,
  generateAppointmentSlots,
  getAppointmentDurationMinutes,
  getDoctorAppointmentExtensionOptions,
  getAppointmentReservationKey,
  isAppointmentWithinAvailability,
  parseRequestedAppointmentDate,
};
